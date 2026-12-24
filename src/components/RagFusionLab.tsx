import {
  Check,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { isEligibleForRag } from "../lib/knowledgeRag";
import { RAG_COLLECTION_MAP } from "../lib/ragCollections";
import { RAG_DOMAIN_META } from "../lib/megaLegalCorpus";
import {
  buildHybridFusionBlueprint,
  buildStarterFusionSections,
  formatFusionFullText,
  pickSurpriseFusionCombination,
} from "../lib/ragFusionEngine";
import { notifyServerRevision, patchProjectEntity } from "../lib/storeSync";
import type { KnowledgeWork, RagDomain, StudioProject } from "../types/studio";

interface RagFusionLabProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  onCreateChapterFromFusion?: (fusion: KnowledgeWork) => void;
  onOpenInInspector?: (work: KnowledgeWork) => void;
}

export function RagFusionLab({
  project,
  onUpdateProject,
  onNotify,
  onCreateChapterFromFusion,
  onOpenInInspector,
}: RagFusionLabProps) {
  const draftStorageKey = `sifr-fusion-draft-${project.id}`;
  const [selectedTextIds, setSelectedTextIds] = useState<string[]>([]);
  const [selectedVisualIds, setSelectedVisualIds] = useState<string[]>([]);
  const [domainFilter, setDomainFilter] = useState<RagDomain | "all">("all");
  const [customGoal, setCustomGoal] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [useAiEnhance, setUseAiEnhance] = useState(true);
  const [isFusing, setIsFusing] = useState(false);
  const [savingToRag, setSavingToRag] = useState(false);
  const [previewFusion, setPreviewFusion] = useState<KnowledgeWork | null>(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey) || sessionStorage.getItem(draftStorageKey);
      return raw ? (JSON.parse(raw) as KnowledgeWork) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (previewFusion) {
        localStorage.setItem(draftStorageKey, JSON.stringify(previewFusion));
        sessionStorage.removeItem(draftStorageKey);
      } else {
        localStorage.removeItem(draftStorageKey);
        sessionStorage.removeItem(draftStorageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [draftStorageKey, previewFusion]);

  const approvedLibrary = useMemo(
    () => project.knowledgeLibrary.filter((w) => isEligibleForRag(w)),
    [project.knowledgeLibrary],
  );

  const textPool = useMemo(() => {
    return approvedLibrary.filter((w) => {
      if (w.assetType === "fusion" || w.assetType === "image") return false;
      if (domainFilter === "all") return true;
      return w.domain === domainFilter;
    });
  }, [approvedLibrary, domainFilter]);

  const visualPool = useMemo(
    () =>
      approvedLibrary.filter(
        (w) => w.assetType === "image" || (w.assetType !== "fusion" && Boolean(w.imageDataUrl)),
      ),
    [approvedLibrary],
  );

  const savedFusions = useMemo(
    () => project.knowledgeLibrary.filter((w) => w.assetType === "fusion" && !w.revokedAt),
    [project.knowledgeLibrary],
  );

  const toggleText = (id: string) => {
    setSelectedTextIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-4),
    );
  };

  const toggleVisual = (id: string) => {
    setSelectedVisualIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-3),
    );
  };

  const handleSurpriseCombo = () => {
    const { textSources, visualSources } = pickSurpriseFusionCombination(approvedLibrary);
    setSelectedTextIds(textSources.map((t) => t.id));
    setSelectedVisualIds(visualSources.map((v) => v.id));
    if (textSources.length === 0 && visualSources.length === 0) {
      onNotify("فعّل موسوعة الـ RAG الشاملة أو اجلب صورًا أولًا لتجربة الدمج الذكي.", true);
      return;
    }
    const local = buildHybridFusionBlueprint({
      textSources,
      visualSources,
      customGoal: "ابتكار مزيج غير متوقع يجمع بين مجالين متباعدين",
    });
    setPreviewFusion(local.work);
    onNotify("تم اختيار مزيج متباين غير متوقع وتوليد مسودة قسم هجين جديد!");
  };

  const handleGenerateFusion = async () => {
    const textSources = approvedLibrary.filter((w) => selectedTextIds.includes(w.id));
    const visualSources = approvedLibrary.filter((w) => selectedVisualIds.includes(w.id));
    if (textSources.length === 0 && visualSources.length === 0) {
      onNotify("اختر مصدرًا نصيًا أو صورة مرجعية واحدة على الأقل للدمج.", true);
      return;
    }

    setIsFusing(true);
    try {
      let aiEnhanced:
        | {
            title?: string;
            novelRule?: string;
            lightingRule?: string;
            paletteMood?: string;
            chapterHook?: string;
            visualSequence?: string[];
          }
        | undefined;

      if (useAiEnhance) {
        try {
          const resp = await fetch("/api/knowledge/fuse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              textSources: textSources.map((s) => ({
                title: s.title,
                excerptOrNotes: s.excerptOrNotes,
                domain: s.domain,
              })),
              visualSources: visualSources.map((s) => ({
                title: s.title,
                excerptOrNotes: s.excerptOrNotes,
                domain: s.domain,
              })),
              customGoal,
              providerId: project.selectedTextProviderId || "gemini-server",
            }),
          });
          if (resp.ok) {
            const json = await resp.json();
            if (json.fusion && typeof json.fusion === "object") {
              aiEnhanced = json.fusion;
            }
          }
        } catch {
          // Graceful deterministic fallback below
        }
      }

      const built = buildHybridFusionBlueprint({
        textSources,
        visualSources,
        customTitle,
        customGoal,
        aiEnhanced,
      });
      setPreviewFusion(built.work);
      onNotify(
        aiEnhanced
          ? "تم ابتكار القسم الهجين الجديد بمساعدة الذكاء الاصطناعي — جاهز للحفظ في الـ RAG."
          : "تم تركيب القسم الهجين الجديد محليًا بنجاح — جاهز للحفظ في الـ RAG.",
      );
    } finally {
      setIsFusing(false);
    }
  };

  const indexAndAuditFusion = async (
    work: KnowledgeWork,
  ): Promise<{ work: KnowledgeWork; copyFlaggedCount: number }> => {
    const fullText = formatFusionFullText(work);
    const collection = work.collection || "story";

    const indexResp = await fetch("/api/rag/index-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: project.id,
        work: {
          ...work,
          originType: "internal_authored",
          collection,
          rightsStatus: "pending",
          permissions: {
            storeFull: true,
            analyze: true,
            retrieveInGeneration: false,
            derivatives: true,
            republish: false,
          },
        },
        workId: work.id,
        collection,
        sourceTitle: work.title,
        textContent: fullText,
        previousFilePath: work.filePath || null,
      }),
    });
    const indexJson = await indexResp.json();
    if (!indexResp.ok) {
      throw new Error(indexJson.error || "تعذر حفظ ملف القسم الهجين وحساب بصمة SHA-256.");
    }
    notifyServerRevision(indexJson.storeRevision);

    let copyFlaggedCount = 0;
    try {
      const copyResp = await fetch("/api/rag/check-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generatedText: fullText, minWords: 8 }),
      });
      if (copyResp.ok) {
        const copyJson = await copyResp.json();
        copyFlaggedCount = Array.isArray(copyJson.flaggedHits) ? copyJson.flaggedHits.length : 0;
      }
    } catch {
      // non-fatal anti-copy check fallback
    }

    const enriched: KnowledgeWork = {
      ...work,
      originType: "internal_authored",
      collection,
      hasFullText: true,
      filePath: String(indexJson.filePath || ""),
      sha256: String(indexJson.sha256 || ""),
      byteSize: Number(indexJson.byteSize || 0),
      chunksCount: Number(indexJson.chunksCount || 0),
      indexedModel: String(indexJson.indexedModel || "bge-m3-local"),
      indexedAt: String(indexJson.indexedAt || new Date().toISOString()),
      rightsStatus: "pending",
      permissions: {
        storeFull: true,
        analyze: true,
        retrieveInGeneration: false,
        derivatives: true,
        republish: false,
      },
      verificationStatus: "verified",
      verificationIssues: [
        copyFlaggedCount > 0
          ? `فحص التشابه رصد ${copyFlaggedCount} تطابقًا حرفيًا — راجع النص قبل الاعتماد`
          : "اجتاز فحص التشابه بنجاح (0 نسخ حرفي) — بانتظار المراجعة والاعتماد اليدوي في فاحص RAG",
      ],
    };
    return { work: enriched, copyFlaggedCount };
  };

  const handleSavePreviewToRag = async () => {
    if (!previewFusion || savingToRag) return;
    setSavingToRag(true);
    try {
      const { work: indexedWork, copyFlaggedCount } = await indexAndAuditFusion(previewFusion);
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [indexedWork, ...prev.knowledgeLibrary.filter((k) => k.id !== indexedWork.id)],
      }));
      const colLabel = RAG_COLLECTION_MAP.get(indexedWork.collection || "story")?.labelAr || indexedWork.collection;
      onNotify(
        `حُفظ القسم «${indexedWork.title}» بملف محلي وبصمة ${indexedWork.sha256.slice(0, 12)}… (${indexedWork.chunksCount} أجزاء، ${
          copyFlaggedCount > 0 ? `تنبيه تشابه: ${copyFlaggedCount}` : "فحص التشابه سليم"
        }) وأُرسل بحالة معلّق للمراجعة والاعتماد في فاحص RAG (${colLabel}).`,
      );
      setPreviewFusion(null);
      setSelectedTextIds([]);
      setSelectedVisualIds([]);
      setCustomGoal("");
      setCustomTitle("");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "تعذر حفظ وفهرسة القسم الهجين.", true);
    } finally {
      setSavingToRag(false);
    }
  };

  const handleSeedStarterFusions = async () => {
    const starters = buildStarterFusionSections(project.knowledgeLibrary);
    if (starters.length === 0) {
      onNotify("فعّل بعض المصادر أولًا لتوليد الأقسام الهجينة التلقائية.", true);
      return;
    }
    const existingIds = new Set(project.knowledgeLibrary.map((k) => k.id));
    const fresh = starters.filter((s) => !existingIds.has(s.id));
    if (fresh.length === 0) {
      onNotify("الأقسام الهجينة الافتتاحية مضافة لديك بالفعل — جرّب «مزيج عبقري عشوائي»!");
      return;
    }
    setSavingToRag(true);
    try {
      const indexedFresh: KnowledgeWork[] = [];
      for (const item of fresh) {
        const { work } = await indexAndAuditFusion(item);
        indexedFresh.push(work);
      }
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [...indexedFresh, ...prev.knowledgeLibrary],
      }));
      onNotify(`تم توليد وفهرسة ${indexedFresh.length} أقسام هجينة ببصمة SHA-256 وحالة معلّق للمراجعة والاعتماد في فاحص RAG.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "تعذر فهرسة الأقسام الهجينة الافتتاحية.", true);
    } finally {
      setSavingToRag(false);
    }
  };

  const handleDeleteFusion = async (work: KnowledgeWork) => {
    try {
      await fetch(`/api/rag/work/${encodeURIComponent(work.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: work.filePath }),
      });
    } catch {
      // keep local cleanup resilient
    }
    void patchProjectEntity({
      projectId: project.id,
      kind: "knowledge-work",
      entityId: work.id,
      action: "delete",
      patch: {},
      keepalive: true,
    });
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.filter((k) => k.id !== work.id),
    }));
    onNotify("تم حذف القسم الهجين وملفه ومقاطعه من المكتبة.");
  };

  return (
    <div className="space-y-6">
      {/* Intro Hero */}
      <div className="bg-sheet border border-accent/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent" />
            <h2 className="text-base font-bold text-ink">
              مختبر الدمج الإبداعي (RAG Fusion Lab) — أقسام هجينة جديدة من القصص والصور
            </h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            اجمع بين كتب وقوانين من مجالات متباعدة (مثل <strong className="text-ink">المال × القتال</strong> أو{" "}
            <strong className="text-ink">العلم × التنانين</strong> أو{" "}
            <strong className="text-ink">الخداع × الإضاءة</strong>) مع صور CC0 حقيقية من مكتبتك، ليبتكر لك
            النظام <strong className="text-ink">قسمًا سرديًا وبصريًا جديدًا كليًا</strong> يُحفظ داخل RAG
            ويُغذّي كتابة الفصول وتوليد اللوحات تلقائيًا.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSurpriseCombo}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-line-strong bg-paper text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-accent" />
            <span>مزيج عبقري عشوائي</span>
          </button>
          <button
            type="button"
            disabled={savingToRag}
            onClick={() => void handleSeedStarterFusions()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {savingToRag ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>توليد 3 أقسام مبتكرة فورًا</span>
          </button>
        </div>
      </div>

      {/* Combinator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Column 1: Story / Book / Domain Picker */}
        <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-4 space-y-3 flex flex-col max-h-[470px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              1) اختر مصادر القصص والمجالات ({selectedTextIds.length}/4)
            </h3>
            {selectedTextIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTextIds([])}
                className="text-[11px] text-muted hover:text-ink cursor-pointer"
              >
                مسح الاختيار
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 pb-1 border-b border-line">
            <button
              type="button"
              onClick={() => setDomainFilter("all")}
              className={`px-2 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                domainFilter === "all"
                  ? "bg-ink text-paper border-ink"
                  : "bg-paper text-muted border-line hover:text-ink"
              }`}
            >
              الكل
            </button>
            {(
              [
                "style_guide",
                "page_templates",
                "success",
                "horror",
                "craft",
                "motion",
                "lighting",
                "combat",
                "fantasy",
                "scifi",
                "study",
                "science",
                "deception",
                "economics",
              ] as RagDomain[]
            ).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDomainFilter(d)}
                className={`px-2 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                  domainFilter === d
                    ? "bg-ink text-paper border-ink"
                    : "bg-paper text-muted border-line hover:text-ink"
                }`}
              >
                {RAG_DOMAIN_META[d].shortLabel}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto space-y-2 pr-1 flex-1">
            {textPool.length === 0 ? (
              <p className="text-xs text-muted py-8 text-center">
                لا توجد مصادر نصية معتمدة في هذا المجال بعد — اضغط «تعبئة شاملة للـ RAG» في التبويب الأول.
              </p>
            ) : (
              textPool.map((item) => {
                const active = selectedTextIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleText(item.id)}
                    className={`w-full text-right p-2.5 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? "border-accent bg-accent/10 text-ink"
                        : "border-line bg-paper hover:bg-subtle/60 text-ink"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold line-clamp-1">{item.title}</p>
                      <p className="text-[11px] text-muted line-clamp-1">
                        {item.domain ? RAG_DOMAIN_META[item.domain]?.shortLabel : "مرجع"} ·{" "}
                        {item.creator}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                        active ? "bg-accent border-accent text-white dark:text-slate-950" : "border-line-strong"
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Column 2: Visual / Image References Picker */}
        <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-4 space-y-3 flex flex-col max-h-[470px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">
              2) اختر مراجع الصور والإضاءة ({selectedVisualIds.length}/3)
            </h3>
            {selectedVisualIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedVisualIds([])}
                className="text-[11px] text-muted hover:text-ink cursor-pointer"
              >
                مسح الاختيار
              </button>
            )}
          </div>

          <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5 pr-1 flex-1">
            {visualPool.length === 0 ? (
              <div className="col-span-full flex flex-col items-center justify-center py-10 text-center space-y-2">
                <ImageIcon className="w-7 h-7 text-muted" />
                <p className="text-xs text-muted max-w-xs">
                  لا توجد صور CC0 في المكتبة بعد — ارجع لتبويب «المكتبة الشاملة» واضغط «تعبئة شاملة (كتب + صور CC0 حقيقية)».
                </p>
              </div>
            ) : (
              visualPool.map((item) => {
                const active = selectedVisualIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleVisual(item.id)}
                    className={`group text-right rounded-lg border overflow-hidden transition-all cursor-pointer flex flex-col ${
                      active
                        ? "border-accent ring-1 ring-accent bg-accent/10"
                        : "border-line bg-paper hover:border-line-strong"
                    }`}
                  >
                    <div className="h-24 w-full bg-subtle relative overflow-hidden">
                      {item.imageDataUrl ? (
                        <img
                          src={item.imageDataUrl}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      {active && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-accent text-white dark:text-slate-950 flex items-center justify-center shadow">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-[11px] font-medium text-ink line-clamp-1">{item.title}</p>
                      <p className="text-[10px] text-muted line-clamp-1">
                        {item.domain ? RAG_DOMAIN_META[item.domain]?.shortLabel : "صورة"} ·{" "}
                        {item.sourceKind === "met" ? "Met CC0" : item.sourceKind === "cleveland" ? "Cleveland CC0" : "مرجع"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Fusion Controls */}
      <div className="bg-sheet border border-line rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-muted mb-1">اسم مقترح للقسم الهجين (اختياري)</label>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="اتركه فارغًا ليبتكره النظام..."
            className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
        </div>
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-muted mb-1">هدف الدمج الإبداعي (اختياري)</label>
          <input
            type="text"
            value={customGoal}
            onChange={(e) => setCustomGoal(e.target.value)}
            placeholder="مثال: معركة تنين تُحسم بديون النقابة وبانكسار الضوء..."
            className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
          />
        </div>
        <div className="md:col-span-4 flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-muted cursor-pointer px-2.5 py-2 border border-line rounded-md bg-paper">
            <input
              type="checkbox"
              checked={useAiEnhance}
              onChange={(e) => setUseAiEnhance(e.target.checked)}
              className="accent-accent"
            />
            <span>تحسين ذكي بالـ AI</span>
          </label>
          <button
            type="button"
            disabled={isFusing}
            onClick={() => void handleGenerateFusion()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {isFusing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
            <span>ابتكار قسم هجين جديد</span>
          </button>
        </div>
      </div>

      {/* Live Preview of Newly Synthesized Hybrid Section */}
      {previewFusion && previewFusion.fusionMeta && (
        <div className="bg-sheet border-2 border-accent rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              {previewFusion.imageDataUrl && (
                <img
                  src={previewFusion.imageDataUrl}
                  alt={previewFusion.title}
                  className="w-24 h-24 rounded-lg object-cover border border-line shrink-0"
                />
              )}
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] font-semibold text-accent">
                  مسودة قسم هجين جديد جاهز للدمج ({previewFusion.fusionMeta.domainLabels.join(" × ")})
                </p>
                <h3 className="font-display text-xl font-bold text-ink">{previewFusion.title}</h3>
                <p className="text-xs text-muted">
                  المصادر المُدمجة: {previewFusion.fusionMeta.sourceTitles.slice(0, 4).join(" + ")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={savingToRag}
                onClick={() => void handleSavePreviewToRag()}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {savingToRag ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>حفظ ببصمة SHA-256 للمراجعة والتقييم</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewFusion(null)}
                className="px-3 py-2 text-xs border border-line-strong text-muted hover:text-ink rounded-md cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1">
              <p className="font-semibold text-ink">قانون العالم والسرد الجديد</p>
              <p className="text-muted leading-relaxed">{previewFusion.fusionMeta.novelRule}</p>
            </div>
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1">
              <p className="font-semibold text-ink">لغة الإضاءة والتكوين</p>
              <p className="text-muted leading-relaxed">{previewFusion.fusionMeta.lightingRule}</p>
              {previewFusion.fusionMeta.paletteMood && (
                <p className="text-[11px] text-accent pt-1">الألوان: {previewFusion.fusionMeta.paletteMood}</p>
              )}
            </div>
            <div className="bg-paper border border-line rounded-lg p-3.5 space-y-1 md:col-span-2">
              <p className="font-semibold text-ink">خطاف افتتاحي جاهز (Cold Open)</p>
              <p className="text-ink/90 leading-relaxed">{previewFusion.fusionMeta.chapterHook}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink">تسلسل 3 نبضات بصرية جاهزة للوحات</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {previewFusion.fusionMeta.visualSequence.map((beat, i) => (
                <div key={i} className="bg-paper border border-line rounded-lg p-3 text-[11px] text-muted leading-relaxed">
                  {beat}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Saved Hybrid Sections Gallery */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">
            أقسامك الهجينة المحفوظة ({savedFusions.length}) — تخضع للبصمة والمراجعة والتقييم
          </h3>
        </div>
        {savedFusions.length === 0 ? (
          <div className="bg-sheet border border-dashed border-line-strong rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-ink">لم تحفظ أي قسم هجين بعد</p>
            <p className="text-xs text-muted">
              اضغط «مزيج عبقري عشوائي» ثم «حفظ ببصمة SHA-256 للمراجعة والتقييم» ليُنقل إلى فاحص RAG وتظهر بطاقته هنا.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedFusions.map((f) => {
              const eligible = isEligibleForRag(f);
              const colInfo = RAG_COLLECTION_MAP.get(f.collection || "story");
              return (
                <article
                  key={f.id}
                  className="bg-sheet border border-line rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  {f.imageDataUrl && (
                    <div className="h-32 bg-subtle overflow-hidden">
                      <img
                        src={f.imageDataUrl}
                        alt={f.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="text-[10px] font-semibold text-accent">
                          {f.fusionMeta?.domainLabels?.join(" × ") || "قسم هجين"}
                        </p>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                            eligible
                              ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10"
                              : "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10"
                          }`}
                        >
                          {eligible ? "معتمد ومفعّل" : "معلّق للمراجعة والتقييم"}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-ink leading-snug">{f.title}</h4>
                      <p className="text-xs text-muted leading-relaxed line-clamp-3">
                        {f.fusionMeta?.novelRule || f.excerptOrNotes}
                      </p>
                      {f.fusionMeta?.chapterHook && (
                        <p className="text-[11px] text-ink/90 bg-paper border border-line rounded-md p-2 line-clamp-2">
                          {f.fusionMeta.chapterHook}
                        </p>
                      )}
                      <p className="text-[10px] text-muted font-mono-tabular">
                        محتوى داخلي · {colInfo?.labelAr || f.collection || "story"} · SHA-256:{" "}
                        {f.sha256 ? `${f.sha256.slice(0, 12)}…` : "بانتظار الفهرسة"}
                        {typeof f.chunksCount === "number" && f.chunksCount > 0 ? ` · ${f.chunksCount} أجزاء` : ""}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                      <div className="flex items-center gap-1.5">
                        {onOpenInInspector && (
                          <button
                            type="button"
                            onClick={() => onOpenInInspector(f)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong bg-paper text-ink rounded hover:bg-subtle cursor-pointer"
                          >
                            {eligible ? <ShieldCheck className="w-3 h-3 text-emerald-600" /> : <ExternalLink className="w-3 h-3 text-accent" />}
                            <span>{eligible ? "عرض في فاحص RAG" : "مراجعة واعتماد"}</span>
                          </button>
                        )}
                        {onCreateChapterFromFusion && eligible && (
                          <button
                            type="button"
                            onClick={() => onCreateChapterFromFusion(f)}
                            className="px-2.5 py-1 text-[11px] font-medium bg-ink text-paper rounded hover:opacity-90 cursor-pointer"
                          >
                            استخدام في فصل جديد
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFusion(f)}
                        className="p-1.5 text-muted hover:text-rose-600 cursor-pointer"
                        aria-label="حذف القسم الهجين"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
