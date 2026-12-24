import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  FileText,
  FlaskConical,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type { KnowledgeWork, RagCollection, StudioProject } from "../types/studio";
import { getApprovalBlockers, isEligibleForRag } from "../lib/knowledgeRag";
import {
  RAG_COLLECTIONS,
  resolveWorkCollection,
  type RagChunkRecord,
  type RagRetrievedChunk,
  type VerbatimOverlapHit,
} from "../lib/ragCollections";
import { notifyServerRevision, patchProjectEntity } from "../lib/storeSync";

interface RagInspectorPanelProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  initialCollection?: RagCollection;
}

interface EngineState {
  activeEngine: "bge-m3-local" | "bm25-lexical";
  modelName: string;
  loaded: boolean;
  loading: boolean;
  lastError: string | null;
  lastAttemptAt: string | null;
  freeRamMb: number;
  totalRamMb: number;
}

interface OverviewResponse {
  engineState: EngineState;
  totalChunks: number;
  chunksCountByWorkId?: Record<string, number>;
  syncedWorksById?: Record<string, KnowledgeWork>;
  collections: {
    id: RagCollection;
    labelAr: string;
    shortAr: string;
    descriptionAr: string;
    worksCount: number;
    approvedWorksCount: number;
    pendingWorksCount: number;
    rejectedOrRevokedCount: number;
    chunksCount: number;
    approvedChunksCount: number;
  }[];
}

interface EvalReport {
  ranAt: string;
  mode: "strict_approved_only" | "diagnostic_preview_including_pending";
  engineState: EngineState;
  totalPassed: number;
  totalQuestions: number;
  byCollection: {
    collection: RagCollection;
    labelAr: string;
    passed: number;
    total: number;
    approvedChunksCount: number;
    pendingChunksCount: number;
  }[];
  results: {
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
  }[];
}

interface FullTextModalData {
  work: KnowledgeWork;
  text: string;
  sha256Live: string;
  hashMatches: boolean;
  byteSize: number;
  chunks: RagChunkRecord[];
}

export function RagInspectorPanel({
  project,
  onUpdateProject,
  onNotify,
  initialCollection,
}: RagInspectorPanelProps) {
  const [selectedCollection, setSelectedCollection] = useState<RagCollection>(initialCollection || "drawing");
  useEffect(() => {
    if (initialCollection) {
      setSelectedCollection(initialCollection);
    }
  }, [initialCollection]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [initBusy, setInitBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [bgeBusy, setBgeBusy] = useState(false);
  const [pdFetchBusy, setPdFetchBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Full text manual review modal (Amendment #2)
  const [reviewModal, setReviewModal] = useState<FullTextModalData | null>(null);
  const [loadingFullTextId, setLoadingFullTextId] = useState<string | null>(null);
  const [approveBusy, setApproveBusy] = useState(false);
  const latestLibraryRef = useRef(project.knowledgeLibrary);
  latestLibraryRef.current = project.knowledgeLibrary;
  const onUpdateProjectRef = useRef(onUpdateProject);
  onUpdateProjectRef.current = onUpdateProject;

  // Live scene/query inspector
  const [queryText, setQueryText] = useState("مشهد تحقيق ليلي بإضاءة حافية وتمييز ملابس وأجناس الشخصيات");
  const [queryMode, setQueryMode] = useState<"auto" | "selected">("auto");
  const [searchDiagnostic, setSearchDiagnostic] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    collectionsQueried: RagCollection[];
    engineState: EngineState;
    byCollection: Record<string, RagRetrievedChunk[]>;
    flatResults: RagRetrievedChunk[];
    wrappedContext: string;
    blockedPendingCount: number;
  } | null>(null);

  // 18-question eval benchmark
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalDiagnostic, setEvalDiagnostic] = useState(false);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);

  // Long verbatim copy detector (Amendment #4)
  const [copyInput, setCopyInput] = useState("");
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyReport, setCopyReport] = useState<{
    flagged: boolean;
    maxOverlapWords: number;
    checkedChunksCount: number;
    minWords: number;
    hits: VerbatimOverlapHit[];
  } | null>(null);

  const fetchOverview = useCallback(async (libraryOverride?: KnowledgeWork[]) => {
    setLoadingOverview(true);
    try {
      const libraryToSend = libraryOverride ?? latestLibraryRef.current;
      const resp = await fetch("/api/rag/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ library: libraryToSend }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as OverviewResponse;
        setOverview(data);
        if (data.syncedWorksById && Object.keys(data.syncedWorksById).length > 0) {
          const syncedMap = data.syncedWorksById;
          onUpdateProjectRef.current((prev) => {
            let changed = false;
            const nextLib = prev.knowledgeLibrary.map((w) => {
              const sw = syncedMap[w.id];
              if (!sw) return w;
              if (
                sw.rightsStatus === w.rightsStatus &&
                sw.chunksCount === w.chunksCount &&
                sw.sha256 === w.sha256 &&
                sw.hasFullText === w.hasFullText &&
                sw.filePath === w.filePath
              ) {
                return w;
              }
              changed = true;
              return sw;
            });
            return changed ? { ...prev, knowledgeLibrary: nextLib } : prev;
          });
        }
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview(project.knowledgeLibrary);
  }, [fetchOverview, project.knowledgeLibrary]);

  const collectionWorks = project.knowledgeLibrary.filter(
    (w) => resolveWorkCollection(w) === selectedCollection,
  );

  const handleInitStarters = async () => {
    setInitBusy(true);
    try {
      const resp = await fetch("/api/rag/init-starters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "تعذّر تهيئة المواد الأولية.", true);
        return;
      }
      const incoming: KnowledgeWork[] = [
        ...(json.starterWorks || []),
        ...(json.seriesWorks || []),
      ];
      const byId = new Map(incoming.map((w) => [w.id, w]));
      const nextLibrary = [
        ...incoming,
        ...latestLibraryRef.current.filter((w) => !byId.has(w.id)),
      ];
      onUpdateProject((prev) => {
        const kept = prev.knowledgeLibrary.filter((w) => !byId.has(w.id));
        return { ...prev, knowledgeLibrary: [...incoming, ...kept] };
      });
      onNotify(
        `تم إنشاء وتقطيع ${incoming.length} مواد محلية (مادتان لكل مجموعة ما عدا literature بانتظار نوع القصة) بحالة pending للمراجعة اليدوية.`,
      );
      void fetchOverview(nextLibrary);
    } catch {
      onNotify("تعذّر الاتصال بخادم RAG لتهيئة المواد الأولية.", true);
    } finally {
      setInitBusy(false);
    }
  };

  const handleSyncSeries = async () => {
    setSyncBusy(true);
    try {
      const resp = await fetch("/api/rag/sync-series", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "تعذّرت مزامنة مجموعة series.", true);
        return;
      }
      const updated: KnowledgeWork[] = json.seriesWorks || [];
      const byId = new Map(updated.map((w) => [w.id, w]));
      const nextLibrary = [
        ...updated,
        ...latestLibraryRef.current.filter((w) => !byId.has(w.id)),
      ];
      onUpdateProject((prev) => {
        const kept = prev.knowledgeLibrary.filter((w) => !byId.has(w.id));
        return { ...prev, knowledgeLibrary: [...updated, ...kept] };
      });
      const changed = (json.changedWorkIds || []).length;
      const purged = (json.purgedChunkIds || []).length;
      onNotify(
        changed > 0
          ? `تم تحديث ${changed} من ملفات series، وحُذف ${purged} مقطعًا قديمًا وأُعيد حساب SHA-256 والتقطيع (بانتظار المراجعة).`
          : "مجموعة series متطابقة مع بيانات المشروع الحالية (لا حاجة لإعادة التقطيع).",
      );
      void fetchOverview(nextLibrary);
    } catch {
      onNotify("تعذّر الاتصال بالخادم لمزامنة series.", true);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleFetchManhwaPd = async () => {
    setPdFetchBusy(true);
    try {
      const resp = await fetch("/api/rag/fetch-manhwa-pd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ library: latestLibraryRef.current }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "تعذّر تنزيل كتب الملك العام للمانهوا.", true);
        return;
      }
      const works: KnowledgeWork[] = Array.isArray(json.works) ? json.works : [];
      const byId = new Map(works.map((w) => [w.id, w]));
      const nextLibrary = [
        ...works,
        ...latestLibraryRef.current.filter((w) => !byId.has(w.id)),
      ];
      onUpdateProject((prev) => {
        const kept = prev.knowledgeLibrary.filter((w) => !byId.has(w.id));
        return { ...prev, knowledgeLibrary: [...works, ...kept] };
      });
      onNotify(
        `تم تنزيل وتوثيق ${works.length} كتب ملك عام للمانهوا ببصمات SHA-256 حقيقية وتقطيعها (بحالة pending للمراجعة اليدوية).`,
      );
      void fetchOverview(nextLibrary);
    } catch {
      onNotify("تعذّر الاتصال بخادم RAG لتنزيل كتب الملك العام.", true);
    } finally {
      setPdFetchBusy(false);
    }
  };

  const handleTryLoadBgeM3 = async () => {
    setBgeBusy(true);
    try {
      const resp = await fetch("/api/rag/load-bge-m3", { method: "POST" });
      const json = await resp.json();
      if (json.engineState?.loaded) {
        onNotify(`تم تحميل bge-m3 محليًا وتضمين ${json.embeddedCount}/${json.totalChunks} جزء بنجاح.`);
      } else {
        onNotify(json.engineState?.lastError || "تعذّر تحميل bge-m3 — استمرار BM25 الاحتياطي.", true);
      }
      void fetchOverview();
    } catch {
      onNotify("تعذّر الاتصال بالخادم لتحميل bge-m3.", true);
    } finally {
      setBgeBusy(false);
    }
  };

  const handleOpenFullText = async (work: KnowledgeWork) => {
    setLoadingFullTextId(work.id);
    try {
      const resp = await fetch("/api/rag/full-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ work }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "الملف النصي الكامل غير متوفر محليًا بعد.", true);
        return;
      }
      const effectiveWork: KnowledgeWork = json.updatedWork || work;
      if (json.updatedWork) {
        const synced: KnowledgeWork = json.updatedWork;
        onUpdateProject((prev) => ({
          ...prev,
          knowledgeLibrary: prev.knowledgeLibrary.map((w) => (w.id === synced.id ? synced : w)),
        }));
      }
      setReviewModal({
        work: effectiveWork,
        text: json.text,
        sha256Live: json.sha256Live,
        hashMatches: json.hashMatches,
        byteSize: json.byteSize,
        chunks: json.chunks || [],
      });
    } catch {
      onNotify("تعذّر قراءة النص الكامل من الخادم.", true);
    } finally {
      setLoadingFullTextId(null);
    }
  };

  const handleManualDecision = async (work: KnowledgeWork, decision: "approved" | "rejected") => {
    if (decision === "approved") {
      const blockers = getApprovalBlockers({ ...work, rightsStatus: "approved" });
      if (blockers.length > 0) {
        onNotify(`لا يمكن اعتماد المادة: ${blockers.join(" • ")}`, true);
        return;
      }
      setApproveBusy(true);
      try {
        const resp = await fetch("/api/rag/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            work,
            projectId: project.id,
            library: latestLibraryRef.current,
            reviewerName: "مراجعة يدوية للنص الكامل",
          }),
        });
        const json = await resp.json();
        if (!resp.ok || !json.work) {
          onNotify(json.error || "تعذّر اعتماد المادة وفهرسة مقاطعها.", true);
          return;
        }
        notifyServerRevision(json.storeRevision);
        const approvedWork = json.work as KnowledgeWork;
        onUpdateProject((prev) => ({
          ...prev,
          knowledgeLibrary: prev.knowledgeLibrary.map((w) =>
            w.id === approvedWork.id ? approvedWork : w,
          ),
        }));
        if (json.overview) {
          setOverview(json.overview as OverviewResponse);
        }
        setReviewModal(null);
        const createdNote =
          Number(json.createdChunksCount || 0) > 0
            ? ` (أُنشئ ${json.createdChunksCount} مقطعًا جديدًا)`
            : ` (${approvedWork.chunksCount ?? 0} مقطعًا مفهرسًا)`;
        onNotify(`تم اعتماد «${approvedWork.title}» يدويًا وتحديث العداد${createdNote}.`);
      } catch {
        onNotify("تعذّر الاتصال بالخادم لاعتماد المادة.", true);
      } finally {
        setApproveBusy(false);
      }
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const rejectedWork: KnowledgeWork = {
      ...work,
      rightsStatus: "rejected",
      permissions: {
        storeFull: false,
        analyze: false,
        retrieveInGeneration: false,
        derivatives: false,
        republish: false,
      },
      reviewedAt: today,
      reviewerName: "مراجعة يدوية للنص الكامل",
      verificationIssues: ["مرفوض يدويًا بعد مراجعة النص"],
    };
    const nextLibrary = latestLibraryRef.current.map((w) =>
      w.id === work.id ? rejectedWork : w,
    );
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.map((w) =>
        w.id === work.id ? rejectedWork : w,
      ),
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "knowledge-work",
      entityId: rejectedWork.id,
      action: "upsert",
      upsert: true,
      patch: rejectedWork as unknown as Record<string, unknown>,
      keepalive: true,
    });
    setReviewModal(null);
    onNotify(`تم رفض «${work.title}» وحجبه من الاسترجاع.`);
    void fetchOverview(nextLibrary);
  };

  const handleDeleteWork = async (work: KnowledgeWork) => {
    try {
      await fetch(`/api/rag/work/${encodeURIComponent(work.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: work.filePath }),
      });
    } catch {
      // still remove from project state
    }
    const nextLibrary = latestLibraryRef.current.filter((w) => w.id !== work.id);
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.filter((w) => w.id !== work.id),
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "knowledge-work",
      entityId: work.id,
      action: "delete",
      patch: {},
      keepalive: true,
    });
    onNotify(`تم حذف «${work.title}» ومقاطعه المفهرسة نهائيًا.`);
    void fetchOverview(nextLibrary);
  };

  const handleUploadPdf = async (file: File) => {
    setPdfBusy(true);
    try {
      const reader = new FileReader();
      const b64: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("READ_FAIL"));
        reader.readAsDataURL(file);
      });
      const workId = `pdf-${Date.now()}`;
      const resp = await fetch("/api/rag/index-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workId,
          collection: selectedCollection,
          sourceTitle: file.name.replace(/\.pdf$/i, ""),
          pdfBase64: b64,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "فشل استخراج نص PDF.", true);
        return;
      }
      const newWork: KnowledgeWork = {
        id: workId,
        title: file.name.replace(/\.pdf$/i, ""),
        creator: "ملف مرفوع يدويًا",
        yearAndOrigin: "PDF محلي",
        language: "ar/en",
        sourceUrl: "",
        licenseName: "محتوى داخلي / مرجع شخصي للمراجعة",
        licenseUrl: "",
        assetType: "text",
        collection: selectedCollection,
        originType: "internal_authored",
        rightsStatus: "pending",
        permissions: { storeFull: true, analyze: false, retrieveInGeneration: false, derivatives: false, republish: false },
        attributionNotice: json.message || "يتطلب مراجعة النص والحقوق قبل الاعتماد اليدوي.",
        sha256: json.sha256 || "",
        hasFullText: !json.ocrNeedsReview,
        filePath: json.filePath,
        byteSize: json.byteSize,
        ocrNeedsReview: Boolean(json.ocrNeedsReview),
        extractionMethod: json.extractionMethod,
        chunksCount: json.chunksCount || 0,
        indexedModel: json.indexedModel,
        indexedAt: json.indexedAt,
        verificationStatus: json.ocrNeedsReview ? "unverified" : "verified",
        verificationIssues: json.ocrNeedsReview
          ? [json.message || "يحتاج مراجعة OCR يدوية"]
          : ["بانتظار مراجعة النص الكامل والاعتماد اليدوي"],
        excerptOrNotes: (json.extractedPreview || file.name).slice(0, 260),
        reviewedAt: "",
        reviewerName: "",
        revokedAt: null,
      };
      const nextLibrary = [newWork, ...latestLibraryRef.current];
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [newWork, ...prev.knowledgeLibrary],
      }));
      void patchProjectEntity({
        projectId: project.id,
        kind: "knowledge-work",
        entityId: newWork.id,
        action: "upsert",
        upsert: true,
        patch: newWork as unknown as Record<string, unknown>,
        keepalive: true,
      });
      onNotify(
        json.ocrNeedsReview
          ? `تنبيه: «${file.name}» يبدو كتابًا مصوّرًا (${json.wordsPerPage} كلمة/صفحة) — تم حجبه للمراجعة اليدوية لـOCR.`
          : `تم استخراج وتقطيع «${file.name}» (${json.chunksCount} مقاطع) بحالة pending للمراجعة.`,
        Boolean(json.ocrNeedsReview),
      );
      void fetchOverview(nextLibrary);
    } catch {
      onNotify("تعذّر رفع ومعالجة ملف PDF.", true);
    } finally {
      setPdfBusy(false);
    }
  };

  const handleRunSearch = async () => {
    if (!queryText.trim()) return;
    setSearchBusy(true);
    try {
      const resp = await fetch("/api/rag/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          library: project.knowledgeLibrary,
          query: queryText,
          collections: queryMode === "selected" ? [selectedCollection] : undefined,
          autoDetectForScene: queryMode === "auto" ? { sceneText: queryText } : undefined,
          topKPerCollection: 3,
          includePendingForDiagnosticPreview: searchDiagnostic,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "تعذّر تنفيذ البحث.", true);
        return;
      }
      setSearchResult(json);
    } catch {
      onNotify("تعذّر الاتصال بخادم البحث.", true);
    } finally {
      setSearchBusy(false);
    }
  };

  const handleRunEval = async () => {
    setEvalBusy(true);
    try {
      const resp = await fetch("/api/rag/eval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          library: project.knowledgeLibrary,
          includePendingForDiagnosticPreview: evalDiagnostic,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "تعذّر تشغيل اختبار الـ18 سؤالًا.", true);
        return;
      }
      setEvalReport(json as EvalReport);
    } catch {
      onNotify("تعذّر الاتصال بخادم الاختبار.", true);
    } finally {
      setEvalBusy(false);
    }
  };

  const handleCheckCopy = async () => {
    if (!copyInput.trim()) return;
    setCopyBusy(true);
    try {
      const resp = await fetch("/api/rag/check-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generatedText: copyInput, minWords: 8 }),
      });
      const json = await resp.json();
      if (resp.ok) setCopyReport(json);
    } catch {
      onNotify("تعذّر فحص النسخ الحرفي.", true);
    } finally {
      setCopyBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Engine Status & Action Bar */}
      <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <Database className="w-5 h-5 text-accent" />
              <span>محرّك RAG الهرمي (6 مجموعات مستقلة)</span>
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              تقطيع 300–500 كلمة حسب العناوين والفقرات مع تداخل 50 كلمة، بصمة SHA-256 حقيقية من بايتات الملف المحلي، لا اعتماد تلقائي، وتغليف معزول بوسم <code className="font-mono-tabular text-ink">&lt;rag_reference_data&gt;</code> مع هروب الوسوم لمنع حقن التعليمات.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={initBusy}
              onClick={() => void handleInitStarters()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer disabled:opacity-50"
            >
              {initBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              <span>تهيئة المواد العشر الأولية (pending)</span>
            </button>
            <button
              type="button"
              disabled={pdFetchBusy}
              onClick={() => void handleFetchManhwaPd()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-accent/50 text-accent bg-paper rounded-md hover:bg-accent/10 cursor-pointer disabled:opacity-50"
            >
              {pdFetchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
              <span>جلب 10 كتب ملك عام للمانهوا (pending)</span>
            </button>
            <button
              type="button"
              disabled={syncBusy}
              onClick={() => void handleSyncSeries()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink bg-paper rounded-md hover:bg-subtle cursor-pointer disabled:opacity-50"
            >
              {syncBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>مزامنة series وحذف القديم</span>
            </button>
            <button
              type="button"
              disabled={bgeBusy}
              onClick={() => void handleTryLoadBgeM3()}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line text-ink bg-paper rounded-md hover:bg-subtle cursor-pointer disabled:opacity-50"
            >
              {bgeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
              <span>محاولة تحميل bge-m3 محليًا</span>
            </button>
          </div>
        </div>

        {/* Honest Runtime Engine Banner */}
        <div className="flex flex-wrap items-center gap-4 text-xs bg-paper border border-line rounded-lg px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-muted">المحرك النشط:</span>
            <strong className={overview?.engineState.loaded ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}>
              {overview?.engineState.modelName || (loadingOverview ? "جاري الفحص..." : "bm25-lexical")}
            </strong>
          </div>
          <div className="text-muted tabular-nums">
            إجمالي المقاطع المفهرسة: <strong className="text-ink">{overview?.totalChunks ?? 0}</strong>
          </div>
          {overview?.engineState && (
            <div className="text-muted tabular-nums">
              الذاكرة المتاحة: <strong className="text-ink">{overview.engineState.freeRamMb} MB</strong> / {overview.engineState.totalRamMb} MB
            </div>
          )}
          {overview?.engineState.lastError && (
            <p className="w-full text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{overview.engineState.lastError}</span>
            </p>
          )}
        </div>
      </div>

      {/* 6 Independent Collection Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {RAG_COLLECTIONS.map((col) => {
          const stat = overview?.collections.find((c) => c.id === col.id);
          const isSelected = selectedCollection === col.id;
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => setSelectedCollection(col.id)}
              className={`text-right p-3 rounded-xl border transition-colors cursor-pointer ${
                isSelected
                  ? "border-accent bg-accent/10 text-ink"
                  : "border-line bg-sheet text-muted hover:text-ink hover:border-line-strong"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-xs text-ink">{col.labelAr}</span>
                <span className="font-mono-tabular text-[10px] text-muted">{col.id}</span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">معتمد: {stat?.approvedWorksCount ?? 0}</span>
                <span className="text-amber-700 dark:text-amber-400">معلّق: {stat?.pendingWorksCount ?? 0}</span>
              </div>
              <div className="text-[10px] text-muted mt-0.5 tabular-nums">
                أجزاء: {stat?.chunksCount ?? 0} (نشط: {stat?.approvedChunksCount ?? 0})
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Collection Materials Table + PDF Upload */}
      <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">
              مجموعة: {RAG_COLLECTIONS.find((c) => c.id === selectedCollection)?.labelAr} ({selectedCollection})
            </h3>
            <p className="text-xs text-muted mt-0.5">
              {RAG_COLLECTIONS.find((c) => c.id === selectedCollection)?.descriptionAr}
            </p>
          </div>
          <label className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong rounded-md bg-paper text-ink hover:bg-subtle cursor-pointer">
            {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>رفع كتاب PDF (فحص OCR)</span>
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadPdf(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {selectedCollection === "literature" && collectionWorks.filter((w) => w.hasFullText).length === 0 && (
          <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-400/40 rounded-lg px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2">
            <BookOpen className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>لا توجد كتب أدب محمّلة بعد:</strong> اضغط «جلب 10 كتب ملك عام للمانهوا (pending)» لتنزيل روايتي الملك العام المتحقَّق منهما وتقطيعهما للمراجعة اليدوية.
            </span>
          </div>
        )}

        {collectionWorks.length === 0 ? (
          <p className="text-xs text-muted py-4 text-center">
            لا توجد مواد في هذه المجموعة بعد — اضغط «تهيئة المواد العشر الأولية» أو ارفع ملفًا.
          </p>
        ) : (
          <div className="space-y-2.5">
            {collectionWorks.map((w) => {
              const eligible = isEligibleForRag(w);
              const blockers = getApprovalBlockers(w);
              return (
                <div key={w.id} className="bg-paper border border-line rounded-lg p-3.5 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{w.title}</span>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                          eligible
                            ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
                            : w.rightsStatus === "rejected" || w.rightsStatus === "revoked"
                              ? "border-red-500/40 text-red-700 dark:text-red-300 bg-red-500/10"
                              : "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10"
                        }`}
                      >
                        {eligible ? "معتمد ومفعّل" : w.rightsStatus === "rejected" ? "مرفوض" : w.rightsStatus === "revoked" ? "ملغى" : "معلّق (محجوب)"}
                      </span>
                      {w.originType === "internal_authored" && (
                        <span className="text-[10px] px-2 py-0.5 rounded border border-line text-muted">محتوى داخلي</span>
                      )}
                      {w.originType === "series_bible" && (
                        <span className="text-[10px] px-2 py-0.5 rounded border border-accent/40 text-accent">موسوعة العمل</span>
                      )}
                      {w.ocrNeedsReview && (
                        <span className="text-[10px] px-2 py-0.5 rounded border border-red-500/40 text-red-600 dark:text-red-300">يحتاج مراجعة OCR</span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted">
                      الملف المحلي: <span className="font-mono-tabular text-ink">{w.filePath || "لا يوجد"}</span> · أجزاء: <strong className="text-ink tabular-nums">{overview?.chunksCountByWorkId?.[w.id] ?? w.chunksCount ?? 0}</strong> · SHA-256: <span className="font-mono-tabular">{w.sha256 ? `${w.sha256.slice(0, 14)}…` : "لا يوجد"}</span>
                    </p>
                    {(w.originalRightsNote || w.translationRightsNote || w.illustrationRightsNote) && (
                      <p className="text-[10px] text-muted leading-relaxed">
                        الأصل: {w.originalRightsNote || "—"} | الترجمة: {w.translationRightsNote || "—"} | الرسومات: {w.illustrationRightsNote || "—"}
                      </p>
                    )}
                    {!eligible && blockers.length > 0 && (
                      <p className="text-[10px] text-amber-700 dark:text-amber-300">
                        أسباب الحجب: {blockers.join(" • ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {w.hasFullText && w.filePath && (
                      <button
                        type="button"
                        disabled={loadingFullTextId === w.id}
                        onClick={() => void handleOpenFullText(w)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-sheet border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                      >
                        {loadingFullTextId === w.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5 text-accent" />}
                        <span>مراجعة النص الكامل</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteWork(w)}
                      title="حذف المادة ومقاطعها"
                      className="p-1.5 text-muted hover:text-red-600 border border-line rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Retrieval Inspector */}
      <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
          <Search className="w-4 h-4 text-accent" />
          <span>فاحص الاسترجاع المباشر للمقاطع (مع درجة التشابه والمصدر)</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="اكتب وصف مشهد أو سؤال بحث..."
            className="flex-1 min-w-[240px] px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
          <select
            value={queryMode}
            onChange={(e) => setQueryMode(e.target.value as "auto" | "selected")}
            className="px-2.5 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          >
            <option value="auto">اختيار المجموعات تلقائيًا حسب المشهد</option>
            <option value="selected">المجموعة المحددة فقط ({selectedCollection})</option>
          </select>
          <label className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-muted border border-line rounded-md bg-paper cursor-pointer">
            <input
              type="checkbox"
              checked={searchDiagnostic}
              onChange={(e) => setSearchDiagnostic(e.target.checked)}
            />
            <span>معاينة المعلّق تشخيصيًا (دون رفض/حذف)</span>
          </label>
          <button
            type="button"
            disabled={searchBusy}
            onClick={() => void handleRunSearch()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer disabled:opacity-50"
          >
            {searchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>فحص الاسترجاع</span>
          </button>
        </div>

        {searchResult && (
          <div className="space-y-3 pt-2 border-t border-line">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
              <span>المجموعات المبحوثة: <strong className="text-ink font-mono-tabular">{searchResult.collectionsQueried.join("، ")}</strong></span>
              <span>المحرك: <strong className="text-ink">{searchResult.engineState.modelName}</strong></span>
              <span>مقاطع محجوبة (pending/OCR): <strong className="text-amber-700 dark:text-amber-400 tabular-nums">{searchResult.blockedPendingCount}</strong></span>
            </div>
            {searchResult.flatResults.length === 0 ? (
              <p className="text-xs text-muted bg-paper border border-line rounded-lg p-3">
                لم يُسترجع أي مقطع معتمد (المواد معلّقة للمراجعة اليدوية أو لا توجد مطابقة).
              </p>
            ) : (
              <div className="space-y-2">
                {searchResult.flatResults.map((hit) => (
                  <div key={hit.chunkId} className="bg-paper border border-line rounded-lg p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-subtle text-ink">{hit.collection}</span>
                        <strong className="text-ink">{hit.sourceTitle}</strong>
                        <span className="text-muted text-[11px]">· {hit.chapterOrSection}</span>
                      </div>
                      <span className="font-mono-tabular text-[11px] font-semibold text-accent">
                        score: {hit.score.toFixed(3)} ({hit.engineUsed})
                      </span>
                    </div>
                    <p className="text-[11px] text-muted leading-relaxed line-clamp-3">{hit.text}</p>
                  </div>
                ))}
              </div>
            )}
            {searchResult.wrappedContext && (
              <details className="text-[11px]">
                <summary className="cursor-pointer text-muted hover:text-ink font-medium">
                  معاينة غلاف البيانات المعزول والمهروب &lt;rag_reference_data&gt;
                </summary>
                <pre dir="ltr" className="mt-2 p-3 bg-paper border border-line rounded-lg overflow-x-auto text-[10px] text-muted whitespace-pre-wrap">
                  {searchResult.wrappedContext}
                </pre>
              </details>
            )}
          </div>
        )}
      </div>

      {/* 18-Question Benchmark Runner */}
      <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-accent" />
              <span>اختبار الـ18 سؤالًا (3 أسئلة لكل مجموعة)</span>
            </h3>
            <p className="text-xs text-muted mt-0.5">
              يتحقق من دقة الاسترجاع لكل مجموعة ويعرض عدد الناجح وأسباب الفشل بصراحة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] text-muted border border-line rounded-md bg-paper cursor-pointer">
              <input
                type="checkbox"
                checked={evalDiagnostic}
                onChange={(e) => setEvalDiagnostic(e.target.checked)}
              />
              <span>تشخيص يشمل المعلّق المحلي</span>
            </label>
            <button
              type="button"
              disabled={evalBusy}
              onClick={() => void handleRunEval()}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-ink text-paper rounded-md cursor-pointer disabled:opacity-50"
            >
              {evalBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
              <span>تشغيل الـ18 سؤالًا</span>
            </button>
          </div>
        </div>

        {evalReport && (
          <div className="space-y-3 pt-2 border-t border-line">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <strong className="text-ink tabular-nums">
                النتيجة الكلية: {evalReport.totalPassed} / {evalReport.totalQuestions}
              </strong>
              <span className="text-muted">الوضع: {evalReport.mode === "strict_approved_only" ? "المعتمد فقط (صارم)" : "تشخيص شامل للمعلّق المحلي"}</span>
              <span className="text-muted">المحرك: {evalReport.engineState.modelName}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {evalReport.byCollection.map((c) => (
                <div key={c.collection} className="bg-paper border border-line rounded-lg p-2.5 text-xs">
                  <div className="font-semibold text-ink">{c.labelAr}</div>
                  <div className={`font-mono-tabular font-bold mt-1 ${c.passed === c.total ? "text-emerald-600 dark:text-emerald-400" : c.passed > 0 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400"}`}>
                    {c.passed} / {c.total}
                  </div>
                  <div className="text-[10px] text-muted mt-0.5 tabular-nums">
                    معتمد: {c.approvedChunksCount} · معلّق: {c.pendingChunksCount}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
              {evalReport.results.map((r) => (
                <div key={r.id} className="bg-paper border border-line rounded-lg px-3 py-2 text-xs flex items-start gap-2">
                  {r.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-subtle text-ink">{r.collection}</span>
                      <strong className="text-ink">{r.question}</strong>
                    </div>
                    <p className="text-[11px] text-muted">{r.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Long Verbatim Copy Overlap Checker (Amendment #4) */}
      <div className="bg-sheet border border-line rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-accent" />
          <span>فاحص النسخ الحرفي وتشابه الجمل الطويلة (≥ 8 كلمات متتالية)</span>
        </h3>
        <textarea
          rows={3}
          value={copyInput}
          onChange={(e) => setCopyInput(e.target.value)}
          placeholder="الصق هنا أي نص مولّد لفحص ما إذا كان ينسخ جملًا طويلة من مصادر RAG..."
          className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={copyBusy || !copyInput.trim()}
            onClick={() => void handleCheckCopy()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-ink text-paper rounded-md cursor-pointer disabled:opacity-50"
          >
            {copyBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            <span>فحص التشابه</span>
          </button>
          {copyReport && (
            <span className={`text-xs font-medium ${copyReport.flagged ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
              {copyReport.flagged
                ? `تم رصد ${copyReport.hits.length} تطابقًا حرفيًا طويلًا (أطول تطابق: ${copyReport.maxOverlapWords} كلمة)!`
                : `نظيف — لم يُرصد أي نسخ حرفي ≥ ${copyReport.minWords} كلمات عبر ${copyReport.checkedChunksCount} مقطعًا.`}
            </span>
          )}
        </div>
        {copyReport?.flagged && (
          <div className="space-y-1.5">
            {copyReport.hits.map((h, i) => (
              <div key={`${h.chunkId}-${i}`} className="text-[11px] bg-red-50/70 dark:bg-red-950/25 border border-red-400/40 rounded-lg px-3 py-2 text-red-900 dark:text-red-200">
                <strong>{h.sourceTitle}</strong> ({h.collection}) — تطابق {h.matchedWordsCount} كلمة: «{h.excerpt}…»
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full-Text Manual Review Modal (Amendment #2) */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-sheet border border-line-strong rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 p-4 border-b border-line">
              <div>
                <h3 className="text-base font-bold text-ink">{reviewModal.work.title}</h3>
                <p className="text-[11px] text-muted mt-0.5 font-mono-tabular">
                  SHA-256 حي: {reviewModal.sha256Live.slice(0, 20)}… ({reviewModal.hashMatches ? "مطابق ✓" : "غير مطابق!"}) · {reviewModal.byteSize} بايت · {reviewModal.chunks.length} مقاطع (300–500 كلمة)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1.5 text-muted hover:text-ink rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <div className="text-xs bg-paper border border-line rounded-lg p-3 space-y-1 text-muted">
                <div><strong className="text-ink">الأصل:</strong> {reviewModal.work.originalRightsNote || "—"}</div>
                <div><strong className="text-ink">الترجمة:</strong> {reviewModal.work.translationRightsNote || "—"}</div>
                <div><strong className="text-ink">الرسومات:</strong> {reviewModal.work.illustrationRightsNote || "—"}</div>
              </div>
              <pre className="whitespace-pre-wrap text-xs leading-relaxed bg-paper border border-line rounded-lg p-4 text-ink font-sans">
                {reviewModal.text}
              </pre>
              {reviewModal.chunks.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-ink">معاينة التقطيع ({reviewModal.chunks.length} مقاطع):</h4>
                  {reviewModal.chunks.map((ch) => (
                    <div key={ch.chunkId} className="text-[11px] bg-paper border border-line rounded-lg p-2.5">
                      <span className="font-mono-tabular text-accent">#{ch.chunkIndex} ({ch.wordCount} كلمة)</span> — <strong className="text-ink">{ch.chapterOrSection}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 p-4 border-t border-line bg-paper">
              <button
                type="button"
                disabled={approveBusy}
                onClick={() => void handleManualDecision(reviewModal.work, "rejected")}
                className="px-4 py-2 text-xs font-medium border border-red-500/40 text-red-700 dark:text-red-300 rounded-md hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
              >
                رفض وحجب المادة
              </button>
              <button
                type="button"
                disabled={approveBusy || !reviewModal.hashMatches || Boolean(reviewModal.work.ocrNeedsReview)}
                onClick={() => void handleManualDecision(reviewModal.work, "approved")}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-600 text-white rounded-md hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                {approveBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>اعتماد يدوي بعد مراجعة النص الكامل</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
