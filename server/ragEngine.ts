import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { KnowledgeWork, RagCollection, StudioProject } from "../src/types/studio";
import { getApprovalBlockers, isEligibleForRag, isValidRealSha256 } from "../src/lib/knowledgeRag";
import {
  RAG_COLLECTIONS,
  RAG_COLLECTION_IDS,
  RAG_EVAL_QUESTIONS,
  bm25ScoreChunks,
  chunkTextByHeadings,
  detectLongVerbatimOverlap,
  detectRequiredCollectionsForScene,
  normalizeForMatching,
  resolveWorkCollection,
  stripGutenbergBoilerplate,
  wrapRagContextForPrompt,
  type RagChunkRecord,
  type RagRetrievedChunk,
} from "../src/lib/ragCollections";
import {
  STARTER_CRAFT_MATERIALS,
  buildPendingKnowledgeWorkFromStarter,
  buildSeriesDocuments,
} from "../src/lib/ragStarterCorpus";
import {
  VERIFIED_MANHWA_GUTENBERG_SPECS,
  buildPendingWorkFromVerifiedGutenbergSpec,
} from "../src/lib/verifiedManhwaCorpus";

export const RAG_ROOT_DIR = path.resolve(process.cwd(), "data", "rag-corpus");
export const RAG_FILES_DIR = path.resolve(RAG_ROOT_DIR, "files");
export const RAG_INDEX_DIR = path.resolve(RAG_ROOT_DIR, "index");
export const CHUNKS_INDEX_PATH = path.resolve(RAG_INDEX_DIR, "chunks.json");
export const EMBEDDINGS_INDEX_PATH = path.resolve(RAG_INDEX_DIR, "embeddings.json");

const MIN_FREE_RAM_BYTES_FOR_BGE_M3 = 1.4 * 1024 * 1024 * 1024; // 1.4 GiB safety guard

export type EmbeddingEngineId = "bge-m3-local" | "bm25-lexical";

export interface EmbeddingEngineState {
  activeEngine: EmbeddingEngineId;
  modelName: string;
  loaded: boolean;
  loading: boolean;
  lastError: string | null;
  lastAttemptAt: string | null;
  freeRamMb: number;
  totalRamMb: number;
}

interface StoredEmbeddingsFile {
  model: string;
  vectors: Record<string, number[]>; // chunkId -> normalized float vector
}

interface CachedPipeline {
  (input: string, opts?: { pooling?: string; normalize?: boolean }): Promise<{ data: Float32Array | number[] }>;
}

let bgePipeline: CachedPipeline | null = null;
let bgeLoading = false;
let bgeLastError: string | null = null;
let bgeLastAttemptAt: string | null = null;

function ensureDirs(): void {
  fs.mkdirSync(RAG_FILES_DIR, { recursive: true });
  fs.mkdirSync(RAG_INDEX_DIR, { recursive: true });
  for (const col of RAG_COLLECTION_IDS) {
    fs.mkdirSync(path.resolve(RAG_FILES_DIR, col), { recursive: true });
  }
}

export function getEmbeddingEngineState(): EmbeddingEngineState {
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  return {
    activeEngine: bgePipeline ? "bge-m3-local" : "bm25-lexical",
    modelName: bgePipeline ? "Xenova/bge-m3 (ONNX q8)" : "bm25-lexical (احتياطي — bge-m3 غير محمّل)",
    loaded: Boolean(bgePipeline),
    loading: bgeLoading,
    lastError: bgeLastError,
    lastAttemptAt: bgeLastAttemptAt,
    freeRamMb,
    totalRamMb,
  };
}

/**
 * Attempts to lazily load quantized `Xenova/bge-m3` ONNX inside Node.
 * Never crashes the server and never claims success unless the pipeline actually embeds a probe string.
 */
export async function tryLoadBgeM3Local(): Promise<EmbeddingEngineState> {
  if (bgePipeline) return getEmbeddingEngineState();
  if (bgeLoading) return getEmbeddingEngineState();

  bgeLastAttemptAt = new Date().toISOString();
  const freeBytes = os.freemem();
  if (freeBytes < MIN_FREE_RAM_BYTES_FOR_BGE_M3) {
    bgeLastError = `الذاكرة الفارغة الحالية (${Math.round(freeBytes / (1024 * 1024))} MB) أقل من الحد الآمن لتحميل bge-m3 ONNX (1400 MB) دون خطر نفاد الذاكرة (OOM). تم الإبقاء على محرك BM25 الاحتياطي.`;
    return getEmbeddingEngineState();
  }

  bgeLoading = true;
  bgeLastError = null;
  try {
    const mod = await import("@huggingface/transformers");
    const envObj = (mod as { env?: { allowLocalModels?: boolean; cacheDir?: string } }).env;
    if (envObj) {
      envObj.cacheDir = path.resolve(RAG_ROOT_DIR, "hf-cache");
    }
    const pipelineFn = (mod as unknown as {
      pipeline: (task: string, model: string, options?: Record<string, unknown>) => Promise<CachedPipeline>;
    }).pipeline;
    const pipe = await pipelineFn("feature-extraction", "Xenova/bge-m3", {
      dtype: "q8",
    });
    // Probe embedding to verify runtime works
    const probe = await pipe("test probe", { pooling: "cls", normalize: true });
    if (!probe?.data || probe.data.length === 0) {
      throw new Error("EMPTY_PROBE_VECTOR");
    }
    bgePipeline = pipe;
    bgeLastError = null;
  } catch (err) {
    bgePipeline = null;
    bgeLastError = `تعذّر تحميل bge-m3 محليًا: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    bgeLoading = false;
  }
  return getEmbeddingEngineState();
}

export async function embedTextIfBgeLoaded(text: string): Promise<number[] | null> {
  if (!bgePipeline) return null;
  try {
    const out = await bgePipeline(text.slice(0, 2000), { pooling: "cls", normalize: true });
    return Array.from(out.data);
  } catch (err) {
    console.error("bge-m3 embed failed:", err);
    return null;
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const den = Math.sqrt(na) * Math.sqrt(nb);
  return den === 0 ? 0 : dot / den;
}

export function loadChunksIndex(): RagChunkRecord[] {
  ensureDirs();
  try {
    if (!fs.existsSync(CHUNKS_INDEX_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(CHUNKS_INDEX_PATH, "utf-8"));
    return Array.isArray(parsed?.chunks) ? (parsed.chunks as RagChunkRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveChunksIndex(chunks: RagChunkRecord[]): void {
  ensureDirs();
  const payload = {
    updatedAt: new Date().toISOString(),
    count: chunks.length,
    chunks,
  };
  fs.writeFileSync(CHUNKS_INDEX_PATH, JSON.stringify(payload, null, 2), "utf-8");
}

function loadEmbeddingsIndex(): StoredEmbeddingsFile {
  ensureDirs();
  try {
    if (!fs.existsSync(EMBEDDINGS_INDEX_PATH)) {
      return { model: "bge-m3-local", vectors: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(EMBEDDINGS_INDEX_PATH, "utf-8"));
    return {
      model: String(parsed?.model || "bge-m3-local"),
      vectors: parsed?.vectors && typeof parsed.vectors === "object" ? parsed.vectors : {},
    };
  } catch {
    return { model: "bge-m3-local", vectors: {} };
  }
}

function saveEmbeddingsIndex(store: StoredEmbeddingsFile): void {
  ensureDirs();
  fs.writeFileSync(EMBEDDINGS_INDEX_PATH, JSON.stringify(store), "utf-8");
}

export function resolveSafeCorpusFilePath(relPath: string | undefined | null): string | null {
  if (!relPath || typeof relPath !== "string") return null;
  const resolved = path.resolve(process.cwd(), relPath);
  if (!resolved.startsWith(RAG_ROOT_DIR + path.sep)) return null;
  return resolved;
}

export function sha256OfBuffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Deletes ALL old chunks and old embeddings belonging to a workId.
 * Returns the exact list of purged chunk IDs (useful for tests & audit trail).
 */
export function purgeWorkChunksAndEmbeddings(workId: string): string[] {
  const existing = loadChunksIndex();
  const kept: RagChunkRecord[] = [];
  const purged: string[] = [];
  for (const ch of existing) {
    if (ch.workId === workId) {
      purged.push(ch.chunkId);
    } else {
      kept.push(ch);
    }
  }
  saveChunksIndex(kept);

  if (purged.length > 0) {
    const emb = loadEmbeddingsIndex();
    let changed = false;
    for (const cid of purged) {
      if (cid in emb.vectors) {
        delete emb.vectors[cid];
        changed = true;
      }
    }
    if (changed) saveEmbeddingsIndex(emb);
  }
  return purged;
}

/**
 * Deletes local file(s) and index entries for a deleted work.
 */
export function deleteWorkCorpusArtifacts(workId: string, filePath?: string | null): { purgedChunks: number; fileDeleted: boolean } {
  const purged = purgeWorkChunksAndEmbeddings(workId);
  let fileDeleted = false;
  const abs = resolveSafeCorpusFilePath(filePath);
  if (abs && fs.existsSync(abs)) {
    try {
      fs.unlinkSync(abs);
      fileDeleted = true;
    } catch {
      fileDeleted = false;
    }
  }
  return { purgedChunks: purged.length, fileDeleted };
}

/**
 * Writes exact raw bytes into `data/rag-corpus/files/<collection>/`, computes real
 * SHA-256 from bytes, purges any old chunks/embeddings for `workId`, chunks into
 * 300–500 word sections with overlap, and embeds with `bge-m3` if currently loaded.
 */
export async function storeAndIndexTextWork(params: {
  workId: string;
  collection: RagCollection;
  sourceTitle: string;
  textContent: string;
  previousFilePath?: string | null;
  ext?: ".txt" | ".md";
}): Promise<{
  filePath: string;
  sha256: string;
  byteSize: number;
  chunks: RagChunkRecord[];
  purgedChunkIds: string[];
  indexedModel: string;
  indexedAt: string;
}> {
  ensureDirs();
  const safeId = params.workId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "work";
  const ext = params.ext || ".txt";
  const buffer = Buffer.from(params.textContent, "utf-8");
  const sha256 = sha256OfBuffer(buffer);
  const fileName = `${safeId}-${sha256.slice(0, 12)}${ext}`;
  const targetAbs = path.resolve(RAG_FILES_DIR, params.collection, fileName);
  if (!targetAbs.startsWith(RAG_FILES_DIR + path.sep)) {
    throw new Error("INVALID_CORPUS_PATH");
  }

  // Delete superseded old file if path changed
  if (params.previousFilePath) {
    const prevAbs = resolveSafeCorpusFilePath(params.previousFilePath);
    if (prevAbs && prevAbs !== targetAbs && fs.existsSync(prevAbs)) {
      try {
        fs.unlinkSync(prevAbs);
      } catch {
        // non-fatal
      }
    }
  }

  fs.writeFileSync(targetAbs, buffer);
  const relFilePath = path.relative(process.cwd(), targetAbs).replace(/\\/g, "/");

  // Always purge OLD chunks & embeddings for this workId before writing new ones
  const purgedChunkIds = purgeWorkChunksAndEmbeddings(params.workId);

  const engine = getEmbeddingEngineState();
  const indexedModel = engine.activeEngine === "bge-m3-local" ? "bge-m3-local" : "bm25-lexical";
  const chunks = chunkTextByHeadings(params.textContent, {
    workId: params.workId,
    collection: params.collection,
    sourceTitle: params.sourceTitle,
    sha256,
    indexedModel,
    targetMinWords: 300,
    targetMaxWords: 500,
    overlapWords: 50,
  });

  const allChunks = loadChunksIndex();
  allChunks.push(...chunks);
  saveChunksIndex(allChunks);

  // If bge-m3 ONNX is loaded, compute & persist dense vectors for every new chunk
  if (bgePipeline && chunks.length > 0) {
    const embStore = loadEmbeddingsIndex();
    for (const ch of chunks) {
      const vec = await embedTextIfBgeLoaded(`${ch.sourceTitle}\n${ch.chapterOrSection}\n${ch.text}`);
      if (vec) {
        embStore.vectors[ch.chunkId] = vec;
      }
    }
    embStore.model = "Xenova/bge-m3";
    saveEmbeddingsIndex(embStore);
  }

  return {
    filePath: relFilePath,
    sha256,
    byteSize: buffer.byteLength,
    chunks,
    purgedChunkIds,
    indexedModel,
    indexedAt: new Date().toISOString(),
  };
}

/**
 * Extracts text from a PDF buffer using `unpdf`. If extracted words per page are
 * very low (< 30 avg), assumes scanned/image art book and flags `ocrNeedsReview: true`
 * so the file is quarantined until a human reviews OCR output.
 */
export async function extractPdfTextWithOcrGate(pdfBuffer: Buffer): Promise<{
  text: string;
  pageCount: number;
  wordsPerPage: number;
  ocrNeedsReview: boolean;
  extractionMethod: "pdf_text" | "pdf_ocr_pending";
}> {
  const { extractText } = await import("unpdf");
  const res = await extractText(new Uint8Array(pdfBuffer), { mergePages: true });
  const rawText: unknown = res.text;
  const text = typeof rawText === "string"
    ? rawText.trim()
    : Array.isArray(rawText)
      ? rawText.map((p) => String(p)).join("\n\n").trim()
      : "";
  const pageCount = Math.max(1, Number(res.totalPages || 1));
  const totalWords = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const wordsPerPage = Math.round((totalWords / pageCount) * 10) / 10;
  const ocrNeedsReview = wordsPerPage < 30;
  return {
    text,
    pageCount,
    wordsPerPage,
    ocrNeedsReview,
    extractionMethod: ocrNeedsReview ? "pdf_ocr_pending" : "pdf_text",
  };
}

/**
 * Re-embeds all currently stored chunks using `Xenova/bge-m3` (if loaded).
 */
export async function reembedAllChunksWithBgeM3(): Promise<{
  embeddedCount: number;
  totalChunks: number;
  engineState: EmbeddingEngineState;
}> {
  const state = await tryLoadBgeM3Local();
  const chunks = loadChunksIndex();
  if (!bgePipeline) {
    return { embeddedCount: 0, totalChunks: chunks.length, engineState: state };
  }
  const embStore: StoredEmbeddingsFile = { model: "Xenova/bge-m3", vectors: {} };
  let embeddedCount = 0;
  for (const ch of chunks) {
    const vec = await embedTextIfBgeLoaded(`${ch.sourceTitle}\n${ch.chapterOrSection}\n${ch.text}`);
    if (vec) {
      embStore.vectors[ch.chunkId] = vec;
      ch.indexedModel = "bge-m3-local";
      embeddedCount += 1;
    }
  }
  saveEmbeddingsIndex(embStore);
  saveChunksIndex(chunks);
  return { embeddedCount, totalChunks: chunks.length, engineState: getEmbeddingEngineState() };
}

/**
 * If a client tab still holds a superseded `filePath` for a starter craft work
 * whose text was updated on disk, resolves the live starter file & chunk count
 * from `data/rag-corpus/` without ever auto-approving it.
 */
export function reconcileStaleStarterWork(work: KnowledgeWork): KnowledgeWork | null {
  const spec = STARTER_CRAFT_MATERIALS.find((s) => s.id === work.id);
  if (!spec) return null;
  const safeId = spec.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "work";
  const expectedBuf = Buffer.from(spec.fullText, "utf-8");
  const expectedSha = sha256OfBuffer(expectedBuf);
  const expectedRelPath = path
    .relative(process.cwd(), path.resolve(RAG_FILES_DIR, spec.collection, `${safeId}-${expectedSha.slice(0, 12)}.txt`))
    .replace(/\\/g, "/");
  const expectedAbs = resolveSafeCorpusFilePath(expectedRelPath);
  if (!expectedAbs || !fs.existsSync(expectedAbs)) return null;

  const currentAbs = resolveSafeCorpusFilePath(work.filePath);
  const currentExists = Boolean(currentAbs && fs.existsSync(currentAbs));
  const needsSync =
    !currentExists ||
    work.filePath !== expectedRelPath ||
    (work.sha256 || "").toLowerCase() !== expectedSha;

  if (!needsSync) return null;

  const liveChunks = loadChunksIndex().filter((c) => c.workId === spec.id);
  const fresh = buildPendingKnowledgeWorkFromStarter(spec, {
    filePath: expectedRelPath,
    sha256: expectedSha,
    byteSize: expectedBuf.byteLength,
    chunksCount: liveChunks.length,
    indexedModel: liveChunks[0]?.indexedModel || "bm25-lexical",
    indexedAt: liveChunks[0]?.indexedAt || new Date().toISOString(),
  });

  if (work.rightsStatus === "revoked" || work.revokedAt) {
    return {
      ...fresh,
      rightsStatus: "revoked",
      revokedAt: work.revokedAt,
      permissions: { ...fresh.permissions, storeFull: false, analyze: false, retrieveInGeneration: false },
    };
  }
  if (work.rightsStatus === "rejected") {
    return {
      ...fresh,
      rightsStatus: "rejected",
      permissions: { ...fresh.permissions, storeFull: false, analyze: false, retrieveInGeneration: false },
    };
  }
  return fresh;
}

/**
 * Reads the full local text file for manual user review before approval.
 * Verifies live SHA-256 against the stored hash, and reconciles stale starter paths.
 */
export function readWorkFullTextForReview(work: KnowledgeWork): {
  text: string;
  sha256Live: string;
  hashMatches: boolean;
  byteSize: number;
  chunks: RagChunkRecord[];
  updatedWork?: KnowledgeWork;
} | null {
  let effectiveWork = work;
  let updatedWork: KnowledgeWork | undefined;
  let abs = resolveSafeCorpusFilePath(effectiveWork.filePath);
  if (!abs || !fs.existsSync(abs)) {
    const reconciled = reconcileStaleStarterWork(work);
    if (!reconciled) return null;
    effectiveWork = reconciled;
    updatedWork = reconciled;
    abs = resolveSafeCorpusFilePath(effectiveWork.filePath);
    if (!abs || !fs.existsSync(abs)) return null;
  }
  const buf = fs.readFileSync(abs);
  const sha256Live = sha256OfBuffer(buf);
  const chunks = loadChunksIndex().filter((c) => c.workId === effectiveWork.id);
  return {
    text: buf.toString("utf-8"),
    sha256Live,
    hashMatches: Boolean(effectiveWork.sha256) && sha256Live === effectiveWork.sha256.toLowerCase(),
    byteSize: buf.byteLength,
    chunks,
    updatedWork,
  };
}

/**
 * Initializes the 8 internal craft starter materials (`drawing`, `color_light`,
 * `action`, `story` × 2) + 2 dynamic `series` materials for `project`.
 * ALL materials are created strictly as `pending` (NEVER auto-approved).
 * `literature` intentionally awaits user genre choice!
 */
export async function initStarterRagMaterialsForProject(
  project: StudioProject,
): Promise<{
  starterWorks: KnowledgeWork[];
  seriesResult: SeriesSyncResult;
}> {
  const existingById = new Map<string, KnowledgeWork>();
  for (const w of project.knowledgeLibrary || []) existingById.set(w.id, w);

  const starterWorks: KnowledgeWork[] = [];
  for (const spec of STARTER_CRAFT_MATERIALS) {
    const prev = existingById.get(spec.id);
    const indexed = await storeAndIndexTextWork({
      workId: spec.id,
      collection: spec.collection,
      sourceTitle: spec.title,
      textContent: spec.fullText,
      previousFilePath: prev?.filePath,
    });
    const built = buildPendingKnowledgeWorkFromStarter(spec, {
      filePath: indexed.filePath,
      sha256: indexed.sha256,
      byteSize: indexed.byteSize,
      chunksCount: indexed.chunks.length,
      indexedModel: indexed.indexedModel,
      indexedAt: indexed.indexedAt,
    });
    // Preserve explicit manual rejection/revocation or manual approval ONLY if hash still matches
    if (prev?.rightsStatus === "revoked" || prev?.revokedAt) {
      starterWorks.push({
        ...built,
        rightsStatus: "revoked",
        revokedAt: prev.revokedAt,
        permissions: { ...built.permissions, retrieveInGeneration: false },
      });
    } else if (prev?.rightsStatus === "rejected") {
      starterWorks.push({
        ...built,
        rightsStatus: "rejected",
        permissions: { ...built.permissions, retrieveInGeneration: false },
      });
    } else if (
      prev?.rightsStatus === "approved" &&
      prev.permissions?.retrieveInGeneration === true &&
      prev.sha256 === indexed.sha256 &&
      Boolean(prev.reviewedAt)
    ) {
      starterWorks.push({
        ...built,
        rightsStatus: "approved",
        permissions: prev.permissions,
        reviewedAt: prev.reviewedAt,
        reviewerName: prev.reviewerName,
        verificationIssues: [],
      });
    } else {
      starterWorks.push(built);
    }
  }

  const seriesResult = await syncSeriesCollectionForProject(project, project.knowledgeLibrary || []);
  return { starterWorks, seriesResult };
}

export interface VerifiedPdFetchEntryReport {
  id: string;
  gutenbergId: number;
  collection: RagCollection;
  title: string;
  status: "downloaded_and_indexed" | "already_indexed" | "rejected_copyrighted" | "failed";
  sha256: string;
  byteSize: number;
  chunksCount: number;
  error?: string;
}

/**
 * Downloads the exact UTF-8 `.txt` bytes for each of the 10 verified Manhwa
 * Project Gutenberg books (2 per craft/literature collection), checks for any
 * copyrighted header, stores exact bytes locally, computes real SHA-256,
 * indexes chunks into `chunks.json`, and keeps every item strictly `pending`.
 */
export async function fetchAndIndexVerifiedManhwaPdLibrary(
  existingLibrary: KnowledgeWork[],
): Promise<{
  works: KnowledgeWork[];
  reports: VerifiedPdFetchEntryReport[];
}> {
  const existingById = new Map<string, KnowledgeWork>();
  for (const w of existingLibrary || []) existingById.set(w.id, w);

  const works: KnowledgeWork[] = [];
  const reports: VerifiedPdFetchEntryReport[] = [];

  for (const spec of VERIFIED_MANHWA_GUTENBERG_SPECS) {
    const prev = existingById.get(spec.id);
    const prevAbs = prev?.filePath ? resolveSafeCorpusFilePath(prev.filePath) : null;
    const prevChunks = loadChunksIndex().filter((c) => c.workId === spec.id);

    if (
      prev &&
      prev.hasFullText &&
      isValidRealSha256(prev.sha256) &&
      prevAbs &&
      fs.existsSync(prevAbs) &&
      prevChunks.length > 0 &&
      sha256OfBuffer(fs.readFileSync(prevAbs)) === prev.sha256.toLowerCase()
    ) {
      const syncedPrev: KnowledgeWork = { ...prev, chunksCount: prevChunks.length };
      works.push(syncedPrev);
      reports.push({
        id: spec.id,
        gutenbergId: spec.gutenbergId,
        collection: spec.collection,
        title: spec.title,
        status: "already_indexed",
        sha256: syncedPrev.sha256,
        byteSize: syncedPrev.byteSize || fs.statSync(prevAbs).size,
        chunksCount: prevChunks.length,
      });
      continue;
    }

    try {
      const resp = await fetch(spec.sourceUrl, { signal: AbortSignal.timeout(15000) });
      if (!resp.ok) {
        reports.push({
          id: spec.id,
          gutenbergId: spec.gutenbergId,
          collection: spec.collection,
          title: spec.title,
          status: "failed",
          sha256: "",
          byteSize: 0,
          chunksCount: 0,
          error: `HTTP ${resp.status}`,
        });
        continue;
      }
      const rawBuffer = Buffer.from(await resp.arrayBuffer());
      const rawText = rawBuffer.toString("utf-8");
      const headerSlice = rawText.slice(0, 4000);
      if (/COPYRIGHTED\s+Project Gutenberg/i.test(headerSlice)) {
        reports.push({
          id: spec.id,
          gutenbergId: spec.gutenbergId,
          collection: spec.collection,
          title: spec.title,
          status: "rejected_copyrighted",
          sha256: sha256OfBuffer(rawBuffer),
          byteSize: rawBuffer.byteLength,
          chunksCount: 0,
          error: "COPYRIGHTED_HEADER_DETECTED",
        });
        continue;
      }

      const indexed = await storeAndIndexTextWork({
        workId: spec.id,
        collection: spec.collection,
        sourceTitle: spec.title,
        textContent: rawText,
        previousFilePath: prev?.filePath,
      });

      const cleanExcerpt =
        stripGutenbergBoilerplate(rawText).replace(/\s+/g, " ").slice(0, 260) + "...";

      const built = buildPendingWorkFromVerifiedGutenbergSpec(spec, {
        filePath: indexed.filePath,
        sha256: indexed.sha256,
        byteSize: indexed.byteSize,
        chunksCount: indexed.chunks.length,
        indexedModel: indexed.indexedModel,
        indexedAt: indexed.indexedAt,
        excerpt: cleanExcerpt,
      });

      if (prev?.rightsStatus === "revoked" || prev?.revokedAt) {
        works.push({
          ...built,
          rightsStatus: "revoked",
          revokedAt: prev.revokedAt,
          permissions: { ...built.permissions, retrieveInGeneration: false },
        });
      } else if (prev?.rightsStatus === "rejected") {
        works.push({
          ...built,
          rightsStatus: "rejected",
          permissions: { ...built.permissions, retrieveInGeneration: false },
        });
      } else {
        works.push(built);
      }

      reports.push({
        id: spec.id,
        gutenbergId: spec.gutenbergId,
        collection: spec.collection,
        title: spec.title,
        status: "downloaded_and_indexed",
        sha256: indexed.sha256,
        byteSize: indexed.byteSize,
        chunksCount: indexed.chunks.length,
      });
    } catch (err) {
      reports.push({
        id: spec.id,
        gutenbergId: spec.gutenbergId,
        collection: spec.collection,
        title: spec.title,
        status: "failed",
        sha256: "",
        byteSize: 0,
        chunksCount: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { works, reports };
}

export interface SeriesSyncResult {
  seriesWorks: KnowledgeWork[];
  changedWorkIds: string[];
  purgedChunkIds: string[];
  newChunkIds: string[];
}

/**
 * Syncs the 2 `series` collection documents from the live project state.
 * Whenever content changes (Amendment #1):
 * - Deletes the superseded file
 * - Recomputes SHA-256 from exact bytes
 * - PURGES all old chunks and old embeddings for that workId
 * - Re-chunks & re-embeds cleanly
 * - Never auto-approves; resets changed works to `pending` so user reviews the diff.
 */
export async function syncSeriesCollectionForProject(
  project: StudioProject,
  existingLibrary: KnowledgeWork[],
): Promise<SeriesSyncResult> {
  const docs = buildSeriesDocuments(project);
  const existingById = new Map<string, KnowledgeWork>();
  for (const w of existingLibrary) existingById.set(w.id, w);

  const seriesWorks: KnowledgeWork[] = [];
  const changedWorkIds: string[] = [];
  const purgedChunkIds: string[] = [];
  const newChunkIds: string[] = [];

  for (const doc of docs) {
    const prev = existingById.get(doc.id);
    const nextContentHash = sha256OfBuffer(Buffer.from(doc.fullText, "utf-8"));
    const prevFileExists = Boolean(prev?.filePath && resolveSafeCorpusFilePath(prev.filePath) && fs.existsSync(resolveSafeCorpusFilePath(prev.filePath)!));
    const existingChunks = loadChunksIndex().filter((c) => c.workId === doc.id);

    const unchanged =
      prev &&
      prev.seriesContentHash === nextContentHash &&
      prev.sha256 === nextContentHash &&
      prevFileExists &&
      existingChunks.length > 0;

    if (unchanged && prev) {
      seriesWorks.push({
        ...prev,
        collection: "series",
        originType: "series_bible",
        chunksCount: existingChunks.length,
      });
      continue;
    }

    changedWorkIds.push(doc.id);
    const indexed = await storeAndIndexTextWork({
      workId: doc.id,
      collection: "series",
      sourceTitle: doc.title,
      textContent: doc.fullText,
      previousFilePath: prev?.filePath,
    });
    purgedChunkIds.push(...indexed.purgedChunkIds);
    newChunkIds.push(...indexed.chunks.map((c) => c.chunkId));

    const updatedWork: KnowledgeWork = {
      id: doc.id,
      title: doc.title,
      creator: `موسوعة العمل الحية — ${project.title}`,
      yearAndOrigin: "مُحدَّث ديناميكيًا من بيانات المشروع",
      language: project.language || "ar",
      sourceUrl: "",
      licenseName: "محتوى داخلي خاص بمشروع المستخدم",
      licenseUrl: "",
      assetType: "text",
      domain: "craft",
      collection: "series",
      originType: "series_bible",
      // Strict Amendment #1 & #2: changed content requires fresh review (never silently auto-approved)
      rightsStatus: prev?.rightsStatus === "revoked" || prev?.revokedAt ? "revoked" : "pending",
      permissions: {
        storeFull: true,
        analyze: true,
        retrieveInGeneration: false,
        derivatives: true,
        republish: false,
      },
      attributionNotice: "مادة مولَّدة تلقائيًا من بيانات المشروع — أُعيد حساب SHA-256 والتقطيع وحُذفت الأجزاء القديمة.",
      sha256: indexed.sha256,
      seriesContentHash: nextContentHash,
      hasFullText: true,
      filePath: indexed.filePath,
      byteSize: indexed.byteSize,
      ocrNeedsReview: false,
      ocrReviewedAt: null,
      extractionMethod: "series_generated",
      chunksCount: indexed.chunks.length,
      indexedModel: indexed.indexedModel,
      indexedAt: indexed.indexedAt,
      originalRightsNote: "حقوق العمل خاصة بصاحب المشروع.",
      translationRightsNote: "لا توجد ترجمة خارجية.",
      illustrationRightsNote: "نص وصفي فقط بدون صور خارجية.",
      usPublicDomainStatus: "n_a",
      jordanPublicDomainStatus: "n_a",
      verificationStatus: "verified",
      verificationIssues: [
        prev
          ? "تم تعديل محتوى العمل: حُذفت الأجزاء القديمة وأُعيد التقطيع وحساب SHA-256 — راجع النص قبل الاعتماد."
          : "بانتظار مراجعة النص الكامل والاعتماد اليدوي من المستخدم.",
      ],
      verifiedAt: indexed.indexedAt.slice(0, 10),
      sourceKind: "manual",
      tags: doc.tags,
      autoDiscovered: false,
      excerptOrNotes: doc.fullText.replace(/\s+/g, " ").slice(0, 260) + "...",
      reviewedAt: "",
      reviewerName: "",
      revokedAt: prev?.revokedAt || null,
    };
    seriesWorks.push(updatedWork);
  }

  return { seriesWorks, changedWorkIds, purgedChunkIds, newChunkIds };
}

/**
 * Re-validates a chunk's parent work right at retrieval time so pending,
 * rejected, revoked, OCR-pending, or deleted works can NEVER leak.
 */
function isParentWorkEligibleForRetrieval(work: KnowledgeWork | undefined): work is KnowledgeWork {
  if (!work) return false;
  if (!isEligibleForRag(work)) return false;
  if (work.ocrNeedsReview) return false;
  if (!isValidRealSha256(work.sha256)) return false;
  if (work.filePath) {
    const abs = resolveSafeCorpusFilePath(work.filePath);
    if (!abs || !fs.existsSync(abs)) return false;
  }
  return getApprovalBlockers(work).length === 0;
}

export interface SearchRagOptions {
  query: string;
  collections?: RagCollection[];
  autoDetectForScene?: {
    sceneText?: string;
    action?: string;
    lighting?: string;
    shotType?: string;
    genre?: string;
  };
  topKPerCollection?: number;
  /** Internal eval-only flag to preview candidate recall across pending local files while reporting approval status honestly */
  includePendingForDiagnosticPreview?: boolean;
}

export interface SearchRagResult {
  collectionsQueried: RagCollection[];
  engineState: EmbeddingEngineState;
  byCollection: Record<string, RagRetrievedChunk[]>;
  flatResults: RagRetrievedChunk[];
  wrappedContext: string;
  blockedPendingCount: number;
}

export async function searchRagCollections(
  library: KnowledgeWork[],
  options: SearchRagOptions,
): Promise<SearchRagResult> {
  const topK = Math.max(1, Math.min(5, options.topKPerCollection ?? 3));
  const collectionsQueried =
    options.collections && options.collections.length > 0
      ? options.collections.filter((c) => RAG_COLLECTION_IDS.includes(c))
      : options.autoDetectForScene
        ? detectRequiredCollectionsForScene(options.autoDetectForScene)
        : RAG_COLLECTION_IDS;

  const workById = new Map<string, KnowledgeWork>();
  for (const w of library || []) workById.set(w.id, w);

  const allChunks = loadChunksIndex();
  const engineState = getEmbeddingEngineState();
  const queryVec = await embedTextIfBgeLoaded(options.query);
  const embStore = queryVec ? loadEmbeddingsIndex() : null;

  const byCollection: Record<string, RagRetrievedChunk[]> = {};
  const flatResults: RagRetrievedChunk[] = [];
  let blockedPendingCount = 0;

  for (const col of collectionsQueried) {
    const candidatesInCol: RagChunkRecord[] = [];
    for (const chunk of allChunks) {
      if (chunk.collection !== col) continue;
      const parent = workById.get(chunk.workId);
      if (!parent) {
        // Parent deleted/removed -> NEVER retrieve!
        continue;
      }
      if (parent.rightsStatus === "revoked" || parent.revokedAt || parent.rightsStatus === "rejected" || parent.rightsStatus === "restricted") {
        // Revoked / rejected / restricted -> NEVER retrieve even in diagnostic preview!
        continue;
      }
      if (parent.ocrNeedsReview) {
        blockedPendingCount += 1;
        continue;
      }
      if (isParentWorkEligibleForRetrieval(parent)) {
        candidatesInCol.push(chunk);
      } else {
        const pendingCandidate = workById.get(chunk.workId);
        if (
          options.includePendingForDiagnosticPreview &&
          pendingCandidate &&
          pendingCandidate.rightsStatus === "pending" &&
          isValidRealSha256(pendingCandidate.sha256)
        ) {
          candidatesInCol.push(chunk);
        } else {
          blockedPendingCount += 1;
        }
      }
    }

    if (candidatesInCol.length === 0) {
      byCollection[col] = [];
      continue;
    }

    const bm25Hits = bm25ScoreChunks(options.query, candidatesInCol, candidatesInCol.length);
    const bm25Map = new Map<string, number>();
    const maxBm25 = bm25Hits.reduce((m, h) => Math.max(m, h.score), 0.0001);
    for (const h of bm25Hits) bm25Map.set(h.chunk.chunkId, h.score / maxBm25);

    const scored: RagRetrievedChunk[] = [];
    for (const ch of candidatesInCol) {
      const parent = workById.get(ch.workId)!;
      const lexScore = bm25Map.get(ch.chunkId) || 0;
      const vec = embStore?.vectors?.[ch.chunkId];
      const denseScore = queryVec && vec ? Math.max(0, cosineSimilarity(queryVec, vec)) : null;

      let finalScore = lexScore;
      let engineUsed = "bm25-lexical";
      if (denseScore !== null) {
        finalScore = 0.72 * denseScore + 0.28 * lexScore;
        engineUsed = "bge-m3-local+bm25";
      }

      if (finalScore > 0) {
        scored.push({
          ...ch,
          score: Math.round(finalScore * 1000) / 1000,
          engineUsed,
          licenseName: parent.licenseName,
          originType: parent.originType,
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, topK);
    byCollection[col] = top;
    flatResults.push(...top);
  }

  return {
    collectionsQueried,
    engineState,
    byCollection,
    flatResults,
    wrappedContext: wrapRagContextForPrompt(flatResults),
    blockedPendingCount,
  };
}

export interface EvalQuestionResult {
  id: string;
  collection: RagCollection;
  question: string;
  passed: boolean;
  topScore: number;
  topSource: string | null;
  matchedKeywords: string[];
  reason: string;
  retrievedCount: number;
  usedDiagnosticPending: boolean;
}

export interface EvalCollectionSummary {
  collection: RagCollection;
  labelAr: string;
  passed: number;
  total: number;
  approvedChunksCount: number;
  pendingChunksCount: number;
}

export interface RagEvalReport {
  ranAt: string;
  mode: "strict_approved_only" | "diagnostic_preview_including_pending";
  engineState: EmbeddingEngineState;
  totalPassed: number;
  totalQuestions: number;
  byCollection: EvalCollectionSummary[];
  results: EvalQuestionResult[];
}

export async function runRagEvalBenchmark(
  library: KnowledgeWork[],
  includePendingForDiagnosticPreview = false,
): Promise<RagEvalReport> {
  const allChunks = loadChunksIndex();
  const workById = new Map<string, KnowledgeWork>();
  for (const w of library || []) workById.set(w.id, w);

  const results: EvalQuestionResult[] = [];
  for (const q of RAG_EVAL_QUESTIONS) {
    const search = await searchRagCollections(library, {
      query: q.question,
      collections: [q.collection],
      topKPerCollection: 3,
      includePendingForDiagnosticPreview,
    });
    const hits = search.byCollection[q.collection] || [];
    const combinedText = normalizeForMatching(
      hits.map((h) => `${h.sourceTitle} ${h.chapterOrSection} ${h.text}`).join(" "),
    );
    const matchedKeywords = q.expectedKeywords.filter((kw) =>
      combinedText.includes(normalizeForMatching(kw)),
    );

    const hasHits = hits.length > 0;
    const passed = hasHits && matchedKeywords.length >= 2;
    let reason = "";
    if (!hasHits) {
      const colChunks = allChunks.filter((c) => c.collection === q.collection);
      if (colChunks.length === 0) {
        reason =
          q.collection === "literature"
            ? "المجموعة فارغة عمدًا بانتظار اختيارك لنوع القصة قبل تنزيل كتابي الملك العام."
            : "لا توجد مقاطع مفهرسة في هذه المجموعة بعد.";
      } else if (search.blockedPendingCount > 0 && !includePendingForDiagnosticPreview) {
        reason = `توجد ${search.blockedPendingCount} أجزاء في المجموعة لكنها معلّقة بانتظار مراجعتك النصية والاعتماد اليدوي (محجوبة في وضع البحث الصارم).`;
      } else {
        reason = "لم يطابق أي مقطع كلمات السؤال داخل المجموعة.";
      }
    } else if (!passed) {
      reason = `تم استرجاع ${hits.length} مقطع لكن طابق كلمة مفتاحية واحدة فقط (${matchedKeywords.join("، ") || "لا يوجد"}) بدل كلمتين على الأقل.`;
    } else {
      reason = `نجح: استرجع «${hits[0].sourceTitle}» بدرجة ${hits[0].score} وطابق (${matchedKeywords.slice(0, 4).join("، ")}).`;
    }

    results.push({
      id: q.id,
      collection: q.collection,
      question: q.question,
      passed,
      topScore: hits[0]?.score || 0,
      topSource: hits[0]?.sourceTitle || null,
      matchedKeywords,
      reason,
      retrievedCount: hits.length,
      usedDiagnosticPending: includePendingForDiagnosticPreview && hits.some((h) => {
        const pw = workById.get(h.workId);
        return pw && pw.rightsStatus === "pending";
      }),
    });
  }

  const byCollection: EvalCollectionSummary[] = RAG_COLLECTIONS.map((meta) => {
    const qRes = results.filter((r) => r.collection === meta.id);
    const colChunks = allChunks.filter((c) => c.collection === meta.id);
    const approvedChunksCount = colChunks.filter((c) => isParentWorkEligibleForRetrieval(workById.get(c.workId))).length;
    const pendingChunksCount = colChunks.filter((c) => {
      const pw = workById.get(c.workId);
      return pw && pw.rightsStatus === "pending";
    }).length;
    return {
      collection: meta.id,
      labelAr: meta.labelAr,
      passed: qRes.filter((r) => r.passed).length,
      total: qRes.length,
      approvedChunksCount,
      pendingChunksCount,
    };
  });

  return {
    ranAt: new Date().toISOString(),
    mode: includePendingForDiagnosticPreview ? "diagnostic_preview_including_pending" : "strict_approved_only",
    engineState: getEmbeddingEngineState(),
    totalPassed: results.filter((r) => r.passed).length,
    totalQuestions: results.length,
    byCollection,
    results,
  };
}

export interface ApproveWorkResult {
  ok: boolean;
  work?: KnowledgeWork;
  error?: string;
  blockers?: string[];
  createdChunksCount?: number;
  totalChunksCount?: number;
}

/**
 * Validates all legal/integrity gates, verifies the local file's live SHA-256,
 * ensures real chunks exist in `data/rag-corpus/index/chunks.json` (creating/re-indexing
 * them if missing or outdated), and returns the approved `KnowledgeWork` record with an
 * accurate `chunksCount`. Never bypasses `getApprovalBlockers`.
 */
export async function approveAndIndexWork(
  work: KnowledgeWork,
  options?: { reviewerName?: string },
): Promise<ApproveWorkResult> {
  if (!work || !work.id) {
    return { ok: false, error: "بيانات المادة غير صالحة." };
  }

  const candidate: KnowledgeWork = { ...work, rightsStatus: "approved" };
  const blockers = getApprovalBlockers(candidate);
  if (blockers.length > 0) {
    return {
      ok: false,
      error: `لا يمكن اعتماد المادة: ${blockers.join(" • ")}`,
      blockers,
    };
  }

  const collection = resolveWorkCollection(work);
  let totalChunksCount = 0;
  let createdChunksCount = 0;
  let indexedModel = work.indexedModel || "bm25-lexical";
  let indexedAt = work.indexedAt || new Date().toISOString();
  let sha256 = (work.sha256 || "").trim().toLowerCase();
  let byteSize = work.byteSize;

  if (work.filePath) {
    const abs = resolveSafeCorpusFilePath(work.filePath);
    if (!abs || !fs.existsSync(abs)) {
      return { ok: false, error: "الملف النصي المحلي غير موجود على القرص لهذه المادة." };
    }
    const buf = fs.readFileSync(abs);
    const liveSha = sha256OfBuffer(buf);
    if (!sha256 || liveSha !== sha256) {
      return {
        ok: false,
        error: "بصمة SHA-256 للملف المحلي لا تطابق السجل المحفوظ — أعد فحص الملف قبل الاعتماد.",
      };
    }
    byteSize = buf.byteLength;

    const existingChunks = loadChunksIndex().filter(
      (c) => c.workId === work.id && c.collection === collection && c.sha256 === liveSha,
    );
    if (existingChunks.length === 0) {
      const textContent = buf.toString("utf-8");
      const reindexed = await storeAndIndexTextWork({
        workId: work.id,
        collection,
        sourceTitle: work.title,
        textContent,
        previousFilePath: work.filePath,
        ext: work.filePath.toLowerCase().endsWith(".md") ? ".md" : ".txt",
      });
      createdChunksCount = reindexed.chunks.length;
      totalChunksCount = reindexed.chunks.length;
      indexedModel = reindexed.indexedModel;
      indexedAt = reindexed.indexedAt;
      sha256 = reindexed.sha256;
      byteSize = reindexed.byteSize;
    } else {
      totalChunksCount = existingChunks.length;
      indexedModel = existingChunks[0].indexedModel || indexedModel;
      indexedAt = existingChunks[0].indexedAt || indexedAt;
    }
  } else if (work.hasFullText) {
    return { ok: false, error: "لا يوجد مسار ملف محلي لتوليد المقاطع والتحقق منه." };
  }

  const today = new Date().toISOString().slice(0, 10);
  const approvedWork: KnowledgeWork = {
    ...work,
    collection,
    sha256,
    byteSize,
    rightsStatus: "approved",
    permissions: {
      ...work.permissions,
      storeFull: true,
      analyze: true,
      retrieveInGeneration: true,
    },
    chunksCount: totalChunksCount,
    indexedModel,
    indexedAt,
    reviewedAt: today,
    reviewerName: options?.reviewerName || "مراجعة يدوية للنص الكامل",
    revokedAt: null,
    verificationIssues: [],
  };

  return {
    ok: true,
    work: approvedWork,
    createdChunksCount,
    totalChunksCount,
  };
}

export function getRagOverviewStats(library: KnowledgeWork[]) {
  const chunks = loadChunksIndex();
  const syncedWorksById: Record<string, KnowledgeWork> = {};
  const effectiveLibrary = (library || []).map((w) => {
    const reconciled = reconcileStaleStarterWork(w);
    if (reconciled) {
      syncedWorksById[reconciled.id] = reconciled;
      return reconciled;
    }
    return w;
  });

  const workById = new Map<string, KnowledgeWork>();
  for (const w of effectiveLibrary) workById.set(w.id, w);

  const chunksCountByWorkId: Record<string, number> = {};
  for (const c of chunks) {
    if (!workById.has(c.workId)) continue;
    chunksCountByWorkId[c.workId] = (chunksCountByWorkId[c.workId] || 0) + 1;
  }

  const scopedChunks = chunks.filter((c) => workById.has(c.workId));

  const collections = RAG_COLLECTIONS.map((meta) => {
    const works = effectiveLibrary.filter((w) => resolveWorkCollection(w) === meta.id);
    const colChunks = scopedChunks.filter((c) => c.collection === meta.id);
    return {
      ...meta,
      worksCount: works.length,
      approvedWorksCount: works.filter((w) => isParentWorkEligibleForRetrieval(w)).length,
      pendingWorksCount: works.filter((w) => w.rightsStatus === "pending").length,
      rejectedOrRevokedCount: works.filter((w) => w.rightsStatus === "rejected" || w.rightsStatus === "revoked" || Boolean(w.revokedAt)).length,
      chunksCount: colChunks.length,
      approvedChunksCount: colChunks.filter((c) => isParentWorkEligibleForRetrieval(workById.get(c.workId))).length,
    };
  });

  return {
    engineState: getEmbeddingEngineState(),
    totalChunks: scopedChunks.length,
    chunksCountByWorkId,
    syncedWorksById,
    collections,
  };
}

export { detectLongVerbatimOverlap };
