import type { MediaHealthStatus, StudioProject } from "../types/studio";

/**
 * Lightweight targeted persistence helpers so single characters, environments,
 * props, drafts, storyboards, covers, project metadata, RAG statuses, and panel updates
 * persist immediately to /api/projects/patch-entity or /api/projects/sync-delta.
 */
export type EntityPatchKind =
  | "character"
  | "environment"
  | "prop"
  | "outfit"
  | "chapter"
  | "panel"
  | "project-meta"
  | "knowledge-work";

export interface PersistEntityPatchInput {
  projectId: string;
  kind: EntityPatchKind;
  entityId?: string;
  chapterId?: string;
  patch: Record<string, unknown>;
  upsert?: boolean;
  action?: "upsert" | "status" | "delete";
  keepalive?: boolean;
}

const OUTBOX_STORAGE_KEY = "sifr_sync_outbox_v1";
const MAX_OUTBOX_ITEMS = 64;

let latestKnownServerRevision = 0;
const revisionListeners = new Set<(rev: number) => void>();

export function notifyServerRevision(rev?: number | null): void {
  if (typeof rev !== "number" || !Number.isFinite(rev) || rev <= 0) return;
  if (rev > latestKnownServerRevision) {
    latestKnownServerRevision = rev;
  }
  for (const listener of revisionListeners) {
    try {
      listener(rev);
    } catch {
      // ignore listener errors
    }
  }
}

export function getLatestKnownRevision(): number {
  return latestKnownServerRevision;
}

export function subscribeServerRevision(listener: (rev: number) => void): () => void {
  revisionListeners.add(listener);
  return () => {
    revisionListeners.delete(listener);
  };
}

export async function patchProjectEntity(
  input: PersistEntityPatchInput,
): Promise<{ ok: boolean; revision?: number }> {
  try {
    const body = JSON.stringify({
      projectId: input.projectId,
      kind: input.kind,
      entityId: input.entityId,
      chapterId: input.chapterId,
      patch: input.patch,
      upsert: Boolean(input.upsert),
      action: input.action,
    });
    const canKeepAlive = Boolean(input.keepalive) && body.length < 58_000;
    const res = await fetch("/api/projects/patch-entity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: canKeepAlive,
    });
    if (!res.ok) {
      enqueueOutboxDelta(input);
      return { ok: false };
    }
    const json = (await res.json()) as { ok?: boolean; revision?: number };
    const rev = typeof json?.revision === "number" ? json.revision : undefined;
    if (rev !== undefined) notifyServerRevision(rev);
    return {
      ok: Boolean(json?.ok),
      revision: rev,
    };
  } catch {
    enqueueOutboxDelta(input);
    return { ok: false };
  }
}

export function readOutboxDeltas(): PersistEntityPatchInput[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOutboxDelta(item: PersistEntityPatchInput): void {
  try {
    if (typeof localStorage === "undefined") return;
    const existing = readOutboxDeltas();
    const key = `${item.projectId}|${item.kind}|${item.chapterId || ""}|${item.entityId || ""}`;
    const filtered = existing.filter(
      (e) => `${e.projectId}|${e.kind}|${e.chapterId || ""}|${e.entityId || ""}` !== key,
    );
    const next = [...filtered, { ...item, keepalive: undefined }].slice(-MAX_OUTBOX_ITEMS);
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota overflow on outbox
  }
}

export function clearOutboxDeltas(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(OUTBOX_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function syncProjectDeltas(
  deltas: PersistEntityPatchInput[],
  keepalive = false,
): Promise<{ ok: boolean; revision?: number; applied: number }> {
  if (deltas.length === 0) return { ok: true, applied: 0 };
  try {
    const body = JSON.stringify({
      deltas: deltas.map((d) => ({
        projectId: d.projectId,
        kind: d.kind,
        entityId: d.entityId,
        chapterId: d.chapterId,
        patch: d.patch,
        upsert: Boolean(d.upsert),
        action: d.action,
      })),
    });
    const res = await fetch("/api/projects/sync-delta", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: keepalive && body.length < 58_000,
    });
    if (!res.ok) return { ok: false, applied: 0 };
    const json = (await res.json()) as { ok?: boolean; revision?: number; applied?: number };
    const rev = typeof json?.revision === "number" ? json.revision : undefined;
    if (rev !== undefined) notifyServerRevision(rev);
    return {
      ok: Boolean(json?.ok),
      revision: rev,
      applied: Number(json?.applied || 0),
    };
  } catch {
    return { ok: false, applied: 0 };
  }
}

export async function drainOutboxDeltas(): Promise<{ flushed: number; ok: boolean }> {
  const pending = readOutboxDeltas();
  if (pending.length === 0) return { flushed: 0, ok: true };
  const result = await syncProjectDeltas(pending, false);
  if (result.ok) {
    clearOutboxDeltas();
    return { flushed: result.applied, ok: true };
  }
  return { flushed: 0, ok: false };
}

export async function checkMediaHealthStatus(
  urls: string[],
): Promise<Record<string, MediaHealthStatus>> {
  const unique = Array.from(new Set(urls.filter((u) => typeof u === "string" && u.startsWith("/api/media/"))));
  if (unique.length === 0) return {};
  try {
    const res = await fetch("/api/media/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urls: unique }),
    });
    if (!res.ok) return {};
    const json = (await res.json()) as { statuses?: Record<string, MediaHealthStatus> };
    return json?.statuses || {};
  } catch {
    return {};
  }
}

/**
 * Strips heavy knowledgeLibrary payloads before persisting projects to localStorage
 * so the browser never silently hits quota errors with 13+ panels and 139 RAG items.
 */
export function stripProjectsForLightLocalCache(projects: StudioProject[]): StudioProject[] {
  return projects.map((p) => ({
    ...p,
    knowledgeLibraryCount: p.knowledgeLibrary?.length ?? p.knowledgeLibraryCount ?? 0,
    knowledgeLibrary: [],
  }));
}

/**
 * Builds compact (<55KB) targeted patch payloads for changes between the last
 * confirmed server snapshot and the current client state, so F5 / pagehide
 * can reliably flush edits using `keepalive: true` despite a 1.3MB+ full store.
 */
export function buildKeepaliveEntityPatches(
  lastSynced: StudioProject[],
  current: StudioProject[],
): PersistEntityPatchInput[] {
  const patches: PersistEntityPatchInput[] = [];
  const prevById = new Map(lastSynced.map((p) => [p.id, p]));

  for (const proj of current) {
    const prev = prevById.get(proj.id);
    if (!prev) continue;

    // 1. Project-level metadata (covers, synopsis, outline, facts, provider choices, arcs)
    const metaPatch: Record<string, unknown> = {};
    if (proj.title !== prev.title) metaPatch.title = proj.title;
    if (proj.seriesCoverUrl !== prev.seriesCoverUrl) {
      metaPatch.seriesCoverUrl = proj.seriesCoverUrl;
      metaPatch.seriesCoverUpdatedAt = proj.seriesCoverUpdatedAt || new Date().toISOString();
    }
    if (JSON.stringify(proj.synopsis) !== JSON.stringify(prev.synopsis)) metaPatch.synopsis = proj.synopsis;
    if (JSON.stringify(proj.discovery) !== JSON.stringify(prev.discovery)) metaPatch.discovery = proj.discovery;
    if (JSON.stringify(proj.outline) !== JSON.stringify(prev.outline)) metaPatch.outline = proj.outline;
    if (JSON.stringify(proj.worldFacts) !== JSON.stringify(prev.worldFacts)) metaPatch.worldFacts = proj.worldFacts;
    if (JSON.stringify(proj.seasonArcs) !== JSON.stringify(prev.seasonArcs)) metaPatch.seasonArcs = proj.seasonArcs;
    if (JSON.stringify(proj.styleProfile) !== JSON.stringify(prev.styleProfile)) metaPatch.styleProfile = proj.styleProfile;
    if (
      proj.selectedTextProviderId !== prev.selectedTextProviderId ||
      proj.selectedTextModel !== prev.selectedTextModel ||
      proj.selectedImageProviderId !== prev.selectedImageProviderId ||
      proj.selectedImageModel !== prev.selectedImageModel
    ) {
      metaPatch.selectedTextProviderId = proj.selectedTextProviderId;
      metaPatch.selectedTextModel = proj.selectedTextModel;
      metaPatch.selectedImageProviderId = proj.selectedImageProviderId;
      metaPatch.selectedImageModel = proj.selectedImageModel;
    }
    if (Object.keys(metaPatch).length > 0) {
      patches.push({
        projectId: proj.id,
        kind: "project-meta",
        patch: metaPatch,
        keepalive: true,
      });
    }

    // 2. Characters
    const prevChars = new Map((prev.characters || []).map((c) => [c.id, c]));
    for (const c of proj.characters || []) {
      const pc = prevChars.get(c.id);
      if (!pc || JSON.stringify(c) !== JSON.stringify(pc)) {
        patches.push({
          projectId: proj.id,
          kind: "character",
          entityId: c.id,
          patch: c as unknown as Record<string, unknown>,
          upsert: !pc,
          keepalive: true,
        });
      }
    }

    // 3. Environments
    const prevEnvs = new Map((prev.environments || []).map((e) => [e.id, e]));
    for (const e of proj.environments || []) {
      const pe = prevEnvs.get(e.id);
      if (!pe || JSON.stringify(e) !== JSON.stringify(pe)) {
        patches.push({
          projectId: proj.id,
          kind: "environment",
          entityId: e.id,
          patch: e as unknown as Record<string, unknown>,
          upsert: !pe,
          keepalive: true,
        });
      }
    }

    // 3b. Props
    const prevProps = new Map((prev.props || []).map((pr) => [pr.id, pr]));
    for (const pr of proj.props || []) {
      const ppr = prevProps.get(pr.id);
      if (!ppr || JSON.stringify(pr) !== JSON.stringify(ppr)) {
        patches.push({
          projectId: proj.id,
          kind: "prop",
          entityId: pr.id,
          patch: pr as unknown as Record<string, unknown>,
          upsert: !ppr,
          keepalive: true,
        });
      }
    }

    // 4. Chapters (plan, cover, activeRevision, changed panels)
    const prevChs = new Map((prev.chapters || []).map((ch) => [ch.id, ch]));
    for (const ch of proj.chapters || []) {
      const pch = prevChs.get(ch.id);
      if (!pch) {
        patches.push({
          projectId: proj.id,
          kind: "chapter",
          chapterId: ch.id,
          patch: ch as unknown as Record<string, unknown>,
          upsert: true,
          keepalive: true,
        });
        continue;
      }
      const chPatch: Record<string, unknown> = {};
      if (ch.coverImageUrl !== pch.coverImageUrl) {
        chPatch.coverImageUrl = ch.coverImageUrl;
        chPatch.coverUpdatedAt = ch.coverUpdatedAt || new Date().toISOString();
      }
      if (JSON.stringify(ch.plan) !== JSON.stringify(pch.plan)) {
        chPatch.plan = ch.plan;
      }
      if (
        ch.activeRevisionId !== pch.activeRevisionId ||
        JSON.stringify(ch.revisions) !== JSON.stringify(pch.revisions)
      ) {
        chPatch.activeRevisionId = ch.activeRevisionId;
        chPatch.revisions = ch.revisions;
        chPatch.status = ch.status;
        chPatch.editedAfterCanon = ch.editedAfterCanon;
      }
      if (Object.keys(chPatch).length > 0) {
        const candidate = {
          projectId: proj.id,
          kind: "chapter" as const,
          chapterId: ch.id,
          patch: chPatch,
          keepalive: true,
        };
        if (JSON.stringify(candidate).length < 55_000) {
          patches.push(candidate);
        } else if (chPatch.plan) {
          patches.push({
            projectId: proj.id,
            kind: "chapter",
            chapterId: ch.id,
            patch: { plan: ch.plan },
            keepalive: true,
          });
        }
      }
      if (JSON.stringify(ch.panels) !== JSON.stringify(pch.panels)) {
        const fullPanelsCandidate = {
          projectId: proj.id,
          kind: "chapter" as const,
          chapterId: ch.id,
          patch: { panels: ch.panels },
          keepalive: true,
        };
        if (JSON.stringify(fullPanelsCandidate).length < 55_000) {
          patches.push(fullPanelsCandidate);
        } else {
          const prevPans = new Map((pch.panels || []).map((p) => [p.id, p]));
          for (const pan of ch.panels || []) {
            const ppan = prevPans.get(pan.id);
            if (!ppan || JSON.stringify(pan) !== JSON.stringify(ppan)) {
              patches.push({
                projectId: proj.id,
                kind: "panel",
                chapterId: ch.id,
                entityId: pan.id,
                patch: pan as unknown as Record<string, unknown>,
                upsert: !ppan,
                keepalive: true,
              });
            }
          }
        }
      }
    }

    // 5. Changed Knowledge Works (RAG approvals, fusions, revocations)
    const prevLibs = new Map((prev.knowledgeLibrary || []).map((k) => [k.id, k]));
    for (const k of proj.knowledgeLibrary || []) {
      const pk = prevLibs.get(k.id);
      if (
        !pk ||
        pk.rightsStatus !== k.rightsStatus ||
        pk.chunksCount !== k.chunksCount ||
        pk.sha256 !== k.sha256
      ) {
        if (k.rightsStatus === "approved" || k.rightsStatus === "rejected" || k.rightsStatus === "revoked" || k.id.startsWith("kw-fusion-")) {
          patches.push({
            projectId: proj.id,
            kind: "knowledge-work",
            entityId: k.id,
            action: "upsert",
            patch: k as unknown as Record<string, unknown>,
            upsert: true,
            keepalive: true,
          });
        }
      }
    }
  }

  // Prioritize panels first so rendered panel artwork is never starved on F5/pagehide,
  // and remove the old hard .slice(0, 12) cap that silently dropped panel #13+.
  const panelPatches = patches.filter((p) => p.kind === "panel");
  const otherPatches = patches.filter((p) => p.kind !== "panel");
  return [...panelPatches, ...otherPatches];
}

/**
 * Computes a fast fingerprint of high-value assets (covers, images, drafts, storyboards,
 * angles, Bible counts, RAG approvals) so App.tsx flushes immediately (0ms debounce)
 * whenever any of them change instead of waiting for a typing debounce.
 */
export function computeCriticalAssetsSignature(
  projects: Array<{
    id: string;
    seriesCoverUrl?: string | null;
    worldFacts?: Array<{ id: string; status?: string }>;
    outfits?: unknown[];
    outline?: unknown[];
    characters?: Array<{ id: string; portraitUrl?: string | null; referenceApproved?: boolean; sheetLayout?: string }>;
    environments?: Array<{
      id: string;
      referenceUrl?: string | null;
      referenceAngles?: { splitAt?: string };
      sheetMode?: string;
    }>;
    chapters?: Array<{
      id: string;
      coverImageUrl?: string | null;
      activeRevisionId?: string | null;
      revisions?: Array<{ id: string; text?: string; approvalStatus?: string }>;
      plan?: { approvalStatus?: string; version?: number; scenes?: unknown[] };
      panels?: Array<{ id: string; imageUrl?: string | null; approvalStatus?: string }>;
    }>;
    knowledgeLibrary?: Array<{
      id: string;
      rightsStatus?: string;
      chunksCount?: number;
      sha256?: string | null;
    }>;
  }>,
): string {
  const parts: string[] = [];
  for (const p of projects) {
    parts.push(
      `P:${p.id}:${p.seriesCoverUrl || ""}:ch${p.characters?.length || 0}:en${p.environments?.length || 0}:ou${p.outfits?.length || 0}:wf${p.worldFacts?.length || 0}:ol${p.outline?.length || 0}`,
    );
    for (const c of p.characters || []) {
      parts.push(`C:${c.id}:${c.portraitUrl || ""}:${c.referenceApproved ? 1 : 0}:${c.sheetLayout || ""}`);
    }
    for (const e of p.environments || []) {
      parts.push(
        `E:${e.id}:${e.referenceUrl || ""}:${e.referenceAngles?.splitAt || ""}:${e.sheetMode || ""}`,
      );
    }
    for (const ch of p.chapters || []) {
      const activeRev = ch.revisions?.find((r) => r.id === ch.activeRevisionId);
      const revLen = activeRev?.text?.length || 0;
      parts.push(
        `H:${ch.id}:${ch.coverImageUrl || ""}:${ch.activeRevisionId || ""}:${ch.revisions?.length || 0}:${revLen}:${activeRev?.approvalStatus || ""}:${ch.plan?.approvalStatus || ""}:v${ch.plan?.version || 0}:s${ch.plan?.scenes?.length || 0}:${ch.panels?.length || 0}`,
      );
      for (const pan of ch.panels || []) {
        if (pan.imageUrl) {
          parts.push(`N:${pan.id}:${pan.imageUrl}:${pan.approvalStatus || ""}`);
        }
      }
    }
    for (const k of p.knowledgeLibrary || []) {
      if (k.rightsStatus === "approved" || k.id.startsWith("kw-fusion-") || k.chunksCount) {
        parts.push(`K:${k.id}:${k.rightsStatus || ""}:${k.chunksCount || 0}:${k.sha256 || ""}`);
      }
    }
  }
  return parts.join("|");
}
