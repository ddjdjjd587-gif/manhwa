import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Edit3,
  Layers,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  extractBibleLocallyFromProject,
  mergeExtractedBible,
} from "../lib/bibleExtractor";
import { resolveGuardrails } from "../lib/contentGuardrails";
import { retrieveApprovedContext } from "../lib/knowledgeRag";
import {
  applyIsolatedArcEditAndReconcile,
  applyIsolatedChapterEditAndReconcile,
  ensureArcsHaveChapterBeats,
  recommendMarketSizing,
} from "../lib/seasonPlanner";
import type {
  ChapterPlanBeat,
  DiscoveryAnswers,
  ModelRun,
  OutlineBeat,
  StoryArc,
  StudioProject,
} from "../types/studio";

interface UnifiedSeasonPlannerProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onAddRun: (run: ModelRun) => void;
  onOpenProviders: () => void;
  onNavigateTab: (tab: "bible" | "workspace" | "automation" | "reader") => void;
  onAutoSeedBible?: (targetProject: StudioProject) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
  onQuotaRefresh?: () => void;
}

const CORE_DISCOVERY_FIELDS: {
  key: keyof DiscoveryAnswers;
  label: string;
  placeholder: string;
  rows?: number;
}[] = [
  { key: "primaryGenre", label: "نوع المانهوا الأساسي", placeholder: "أكشن وفانتازيا، غموض وتحقيق، دراما اجتماعية..." },
  { key: "tone", label: "الإحساس والنبرة", placeholder: "مشدود الإيقاع، غامض، واقعي، عائلي..." },
  { key: "audience", label: "الجمهور المستهدف", placeholder: "قرّاء المانهوا والويب تون (15+)" },
  {
    key: "centralQuestion",
    label: "فكرة القصة والسؤال المركزي",
    placeholder: "اكتب موضوع المانهوا وما الذي يدفع القصة من الفصل الأول حتى النهاية...",
    rows: 2,
  },
  {
    key: "protagonistGoalAndFlaw",
    label: "هدف البطل ونقطة ضعفه",
    placeholder: "ماذا يريد البطل وما العيب أو العائق الذي يصنع الصراع؟",
    rows: 2,
  },
  {
    key: "worldTwist",
    label: "القانون المميز أو سمة العالم",
    placeholder: "القاعدة التي تحكم الصراع (اجتماعية، اقتصادية، نظام قوى، أو قانون عالم)",
    rows: 2,
  },
];

const EXTRA_DISCOVERY_FIELDS: {
  key: keyof DiscoveryAnswers;
  label: string;
  placeholder: string;
}[] = [
  { key: "format", label: "شكل النشر", placeholder: "ويب تون عمودي متسلسل" },
  { key: "secondaryGenres", label: "أنواع ثانوية", placeholder: "مغامرة، تشويق" },
  { key: "rating", label: "التصنيف العمري والضوابط", placeholder: "PG-13 — تشويق منضبط" },
  { key: "avoids", label: "محظورات الكاتب والضوابط", placeholder: "التكرار، التمطيط، السحر بلا ثمن..." },
  { key: "lengthPlan", label: "ملاحظة الطول (اختياري)", placeholder: "مثال: 40 فصلاً أو اتركه تلقائياً لحساب الجمهور" },
  { key: "endingPreference", label: "اتجاه نهاية الموسم", placeholder: "حسم مرضٍ مع خيط مشوق للموسم القادم" },
];

export function UnifiedSeasonPlanner({
  project,
  onUpdateProject,
  onAddRun,
  onOpenProviders,
  onNavigateTab,
  onAutoSeedBible,
  onNotify,
  onQuotaRefresh,
}: UnifiedSeasonPlannerProps) {
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [sizingMode, setSizingMode] = useState<"auto" | "custom">("auto");
  const [customSeasons, setCustomSeasons] = useState<number>(
    project.marketPlan?.recommendedSeasons || 2,
  );
  const [customS1Chapters, setCustomS1Chapters] = useState<number>(
    project.marketPlan?.season1Chapters || 30,
  );
  const [storyRuleFocus, setStoryRuleFocus] = useState<string>("");
  const [isPlanning, setIsPlanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Expandable arcs & isolated chapter editing
  const [expandedArcIds, setExpandedArcIds] = useState<Record<string, boolean>>({});
  const [editingChapter, setEditingChapter] = useState<{
    arcId: string;
    chapterNumber: number;
    title: string;
    plotBeat: string;
    worldRuleApplied: string;
  } | null>(null);
  const [pendingBridgeChapter, setPendingBridgeChapter] = useState<{
    arcId: string;
    chapterNumber: number;
  } | null>(null);
  const [bridgingKey, setBridgingKey] = useState<string | null>(null);

  const [editingArcId, setEditingArcId] = useState<string | null>(null);
  const [arcDraft, setArcDraft] = useState<{
    name: string;
    scientificOrWorldRule: string;
    climaxAndHook: string;
  } | null>(null);
  const [pendingBridgeArcId, setPendingBridgeArcId] = useState<string | null>(null);

  const [manualArcName, setManualArcName] = useState("");
  const [manualArcRule, setManualArcRule] = useState("");

  const guardrails = useMemo(() => resolveGuardrails(project), [project]);
  const liveMarketEstimate = useMemo(
    () =>
      sizingMode === "custom"
        ? recommendMarketSizing(project.discovery, guardrails, {
            requestedSeasons: customSeasons,
            requestedSeason1Chapters: customS1Chapters,
          })
        : project.marketPlan || recommendMarketSizing(project.discovery, guardrails),
    [project.marketPlan, project.discovery, guardrails, sizingMode, customSeasons, customS1Chapters],
  );

  const normalizedArcs = useMemo(
    () => ensureArcsHaveChapterBeats(project.seasonArcs || [], project.discovery.primaryGenre),
    [project.seasonArcs, project.discovery.primaryGenre],
  );

  const isArcExpanded = (arcId: string, idx: number) =>
    expandedArcIds[arcId] !== undefined ? expandedArcIds[arcId] : idx === 0;

  const handleDiscoveryChange = (key: keyof DiscoveryAnswers, value: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      discovery: { ...prev.discovery, [key]: value },
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
  };

  const handleCancelUnifiedPlan = () => {
    abortRef.current?.abort();
    setIsPlanning(false);
    onNotify("تم إلغاء تحليل الفكرة وهيكلة المواسم.");
  };

  const handleGenerateUnifiedPlan = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsPlanning(true);
    setErrorMsg(null);
    const runId = `run-unified-${Date.now()}`;
    const started = Date.now();
    const providerId = project.selectedTextProviderId || "gemini-server";
    const modelOverride = project.selectedTextModel || undefined;
    const ragSnippets = retrieveApprovedContext(
      project.knowledgeLibrary,
      `${project.title} ${project.discovery.primaryGenre} ${project.discovery.tone} ${project.discovery.centralQuestion} ${project.discovery.worldTwist} ${storyRuleFocus} season pacing hooks`,
      6,
      "text",
    );

    try {
      const res = await fetch("/api/studio/plan-idea-and-seasons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          title: project.title,
          discovery: project.discovery,
          requestedSeasons: sizingMode === "custom" ? customSeasons : undefined,
          requestedSeason1Chapters: sizingMode === "custom" ? customS1Chapters : undefined,
          storyRuleFocus,
          providerId,
          modelOverride,
          runId,
          ragSnippets,
          guardrails,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        const msg = json.error || "تعذّر تحليل الفكرة وهيكلة المواسم.";
        setErrorMsg(msg);
        onNotify(msg, true);
        return;
      }

      const d = json.data;
      const newOutline: OutlineBeat[] = Array.isArray(d.outline)
        ? d.outline.map(
            (b: { stageLabel: string; summary: string; turningPoint: string }, i: number) => ({
              id: `beat-${Date.now()}-${i}`,
              stageLabel: b.stageLabel,
              summary: b.summary,
              turningPoint: b.turningPoint,
              status: "pending" as const,
            }),
          )
        : project.outline;

      const nextSynopsis = {
        logline: d.logline || project.synopsis.logline,
        premise: d.premise || project.synopsis.premise,
        dramaticPromise: d.dramaticPromise || project.synopsis.dramaticPromise,
        emotionalCore: d.emotionalCore || project.synopsis.emotionalCore,
        distinctivePoints: Array.isArray(d.distinctivePoints)
          ? d.distinctivePoints
          : project.synopsis.distinctivePoints,
        openQuestions: Array.isArray(d.openQuestions)
          ? d.openQuestions
          : project.synopsis.openQuestions,
        endingNote: d.endingNote || project.synopsis.endingNote,
        status: "pending" as const,
      };

      const nextArcs: StoryArc[] = Array.isArray(d.arcs) ? d.arcs : project.seasonArcs || [];
      const nextMarketPlan = d.marketPlan || liveMarketEstimate;
      const llmStyle = d.styleProfile
        ? {
            id: `style-llm-${Date.now().toString(36)}`,
            name: d.styleProfile.name,
            version: d.styleProfile.version || "v1.0",
            locked: true,
            lineworkAndTone: d.styleProfile.lineworkAndTone,
            colorPaletteDesc: d.styleProfile.colorPaletteDesc,
            negativeGlobal: d.styleProfile.negativeGlobal,
          }
        : null;

      const nextStyleProfile = llmStyle || project.styleProfile;

      const briefProject: StudioProject = {
        ...project,
        synopsis: nextSynopsis,
        outline: newOutline,
        seasonArcs: nextArcs,
        marketPlan: nextMarketPlan,
        styleProfile: nextStyleProfile,
        updatedAt: new Date().toISOString().slice(0, 10),
      };

      // Immediately seed starter characters, environments & world facts in the exact same update
      const localSeed = extractBibleLocallyFromProject(briefProject);
      onUpdateProject((prev) => {
        const updatedBase: StudioProject = {
          ...prev,
          synopsis: nextSynopsis,
          outline: newOutline,
          seasonArcs: nextArcs,
          marketPlan: nextMarketPlan,
          styleProfile: nextStyleProfile,
          updatedAt: new Date().toISOString().slice(0, 10),
        };
        return mergeExtractedBible(updatedBase, localSeed, 1).project;
      });

      if (nextArcs[0]?.id) {
        setExpandedArcIds({ [nextArcs[0].id]: true });
      }
      onQuotaRefresh?.();

      onAddRun({
        id: runId,
        stage: "تحليل الفكرة وحساب المواسم والأقواس والفصول",
        chapterLabel: `${project.title} (${nextMarketPlan.recommendedSeasons} مواسم · ${nextMarketPlan.season1Chapters} فصلاً)`,
        provider: json.provider || providerId,
        model: json.model || "-",
        promptVersion: json.promptVersion || "unified-idea-season-planner-v1.0",
        snapshotId: null,
        branchLabel: "unified-plan",
        status: "completed",
        durationMs: json.durationMs || Date.now() - started,
        costDisplay: json.costDisplay || "حسب الحصة",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: `تمت هيكلة ${nextMarketPlan.recommendedSeasons} مواسم وتفصيل ${nextArcs.length} أقواس للموسم الأول.`,
      });

      // Kick off App-level AI Bible extraction & visual profile enrichment (survives tab switches)
      const needsAiBibleEnrich =
        project.characters.length === 0 ||
        project.environments.length === 0 ||
        project.worldFacts.length === 0;
      if (needsAiBibleEnrich && onAutoSeedBible) {
        void onAutoSeedBible(briefProject);
      }

      onNotify(
        `اكتمل التحليل: اقتُرح ${nextMarketPlan.recommendedSeasons} مواسم (${nextMarketPlan.season1Chapters} فصلاً) وبدأت تعبئة الموسوعة تلقائيًا.`,
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      const msg = "تعذّر الاتصال بالخادم لتوليد الخطة الموحدة.";
      setErrorMsg(msg);
      onNotify(msg, true);
    } finally {
      setIsPlanning(false);
    }
  };

  const handleSaveIsolatedChapterEdit = () => {
    if (!editingChapter) return;
    const { arcId, chapterNumber, title, plotBeat, worldRuleApplied } = editingChapter;
    const updatedArcs = applyIsolatedChapterEditAndReconcile(
      normalizedArcs,
      arcId,
      chapterNumber,
      { title: title.trim(), plotBeat: plotBeat.trim(), worldRuleApplied: worldRuleApplied.trim() },
    );
    onUpdateProject((prev) => ({
      ...prev,
      seasonArcs: updatedArcs,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setEditingChapter(null);
    setPendingBridgeChapter({ arcId, chapterNumber });
    onNotify(`حُفظ تعديل الفصل ${chapterNumber} مع حماية حبكة جميع الفصول القادمة كما هي.`);
  };

  const handleAiReconcileChapterBridge = async (arc: StoryArc, ch: ChapterPlanBeat) => {
    const allChapters = normalizedArcs.flatMap((a) =>
      (a.chapters || []).map((c) => ({ arcId: a.id, ch: c })),
    );
    const idx = allChapters.findIndex(
      (item) => item.arcId === arc.id && item.ch.chapterNumber === ch.chapterNumber,
    );
    const nextItem = idx >= 0 && idx + 1 < allChapters.length ? allChapters[idx + 1] : null;
    if (!nextItem) {
      onNotify("هذا هو آخر فصل في الخطة الحالية — لا توجد فصول لاحقة للربط معها.");
      return;
    }

    const key = `ch-${arc.id}-${ch.chapterNumber}`;
    setBridgingKey(key);
    try {
      const res = await fetch("/api/studio/reconcile-transition-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          editedKind: "chapter",
          editedItem: ch,
          nextAnchoredItem: nextItem.ch,
          projectTitle: project.title,
          genre: project.discovery.primaryGenre,
          guardrails,
          providerId: project.selectedTextProviderId || "gemini-server",
          modelOverride: project.selectedTextModel || undefined,
        }),
      });
      const json = await res.json();
      const editedOut = json.data?.editedTransitionOut;
      const nextIn = json.data?.nextTransitionIn;
      if (editedOut && nextIn) {
        const reconciled = applyIsolatedChapterEditAndReconcile(
          normalizedArcs,
          arc.id,
          ch.chapterNumber,
          {},
          { editedTransitionOut: editedOut, nextTransitionIn: nextIn },
        );
        onUpdateProject((prev) => ({
          ...prev,
          seasonArcs: reconciled,
          updatedAt: new Date().toISOString().slice(0, 10),
        }));
        onQuotaRefresh?.();
      }
      setPendingBridgeChapter(null);
      onNotify(`تمت مواءمة جسر الانتقال من الفصل ${ch.chapterNumber} إلى ${nextItem.ch.chapterNumber} بدون تغيير حبكة الفصل القادم.`);
    } catch {
      onNotify("تعذّر الاتصال بخادم المواءمة — تم الحفاظ على الجسر المحلي وحماية الفصول القادمة.", true);
    } finally {
      setBridgingKey(null);
    }
  };

  const handleSaveIsolatedArcEdit = (arcId: string) => {
    if (!arcDraft) return;
    const updated = applyIsolatedArcEditAndReconcile(normalizedArcs, arcId, {
      name: arcDraft.name.trim(),
      scientificOrWorldRule: arcDraft.scientificOrWorldRule.trim(),
      climaxAndHook: arcDraft.climaxAndHook.trim(),
    });
    onUpdateProject((prev) => ({
      ...prev,
      seasonArcs: updated,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setEditingArcId(null);
    setArcDraft(null);
    setPendingBridgeArcId(arcId);
    onNotify("تم تعديل القوس مع إبقاء الأقواس والفصول القادمة محمية دون تأثر.");
  };

  const handleAiReconcileArcBridge = async (arcIdx: number) => {
    const arc = normalizedArcs[arcIdx];
    const nextArc = normalizedArcs[arcIdx + 1];
    if (!arc || !nextArc) return;
    const key = `arc-${arc.id}`;
    setBridgingKey(key);
    try {
      const res = await fetch("/api/studio/reconcile-transition-bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          editedKind: "arc",
          editedItem: arc,
          nextAnchoredItem: nextArc,
          projectTitle: project.title,
          genre: project.discovery.primaryGenre,
          guardrails,
          providerId: project.selectedTextProviderId || "gemini-server",
          modelOverride: project.selectedTextModel || undefined,
        }),
      });
      const json = await res.json();
      const editedOut = json.data?.editedTransitionOut;
      const nextIn = json.data?.nextTransitionIn;
      if (editedOut && nextIn) {
        const reconciled = applyIsolatedArcEditAndReconcile(
          normalizedArcs,
          arc.id,
          {},
          { editedTransitionToNext: editedOut, nextTransitionFromPrev: nextIn },
        );
        onUpdateProject((prev) => ({
          ...prev,
          seasonArcs: reconciled,
          updatedAt: new Date().toISOString().slice(0, 10),
        }));
        onQuotaRefresh?.();
      }
      setPendingBridgeArcId(null);
      onNotify(`تم توفيق جسر الانتقال بين «${arc.name}» و«${nextArc.name}» بدون كسر القوس القادم.`);
    } catch {
      onNotify("تعذّر الاتصال بخادم المواءمة.", true);
    } finally {
      setBridgingKey(null);
    }
  };

  const handleToggleChapterLock = (arcId: string, chapterNumber: number, currentLocked: boolean) => {
    const updated = applyIsolatedChapterEditAndReconcile(normalizedArcs, arcId, chapterNumber, {
      locked: !currentLocked,
    });
    onUpdateProject((prev) => ({
      ...prev,
      seasonArcs: updated,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
  };

  const handleOpenOrSeedChapterInWorkspace = (arc: StoryArc, beat: ChapterPlanBeat) => {
    const exists = project.chapters.find((c) => c.number === beat.chapterNumber);
    if (!exists) {
      onUpdateProject((prev) => ({
        ...prev,
        chapters: [
          ...prev.chapters,
          {
            id: `ch-${beat.chapterNumber}-${Date.now().toString(36)}`,
            number: beat.chapterNumber,
            title: beat.title.replace(/^فصل\s*\d+\s*:\s*/i, "").trim() || beat.title,
            arcName: arc.name,
            status: "planning",
            plan: {
              version: 1,
              objective: beat.plotBeat,
              arcFunction: `${arc.name} — ${beat.worldRuleApplied || arc.scientificOrWorldRule}`,
              closingHook: beat.transitionOut,
              allowedReveals: [],
              continuityRequirements: [beat.transitionIn, beat.worldRuleApplied || arc.scientificOrWorldRule].filter(Boolean),
              scenes: [],
              approvalStatus: "pending",
              updatedAt: new Date().toISOString().slice(0, 10),
            },
            revisions: [],
            activeRevisionId: null,
            panels: [],
            latestSnapshot: null,
            continuityIssues: [],
            editedAfterCanon: false,
          },
        ],
        updatedAt: new Date().toISOString().slice(0, 10),
      }));
      onNotify(`أُضيف «${beat.title}» إلى محرر الفصول بخطته وجسر انتقاله.`);
    }
    onNavigateTab("workspace");
  };

  const handleAddManualArc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualArcName.trim()) return;
    const arcNum = normalizedArcs.length + 1;
    const prevEnd = normalizedArcs[normalizedArcs.length - 1]?.chapterRange?.[1] || 0;
    const startCh = prevEnd + 1;
    const endCh = startCh + 9;
    const newArc: StoryArc = {
      id: `arc-${Date.now()}`,
      arcNumber: arcNum,
      seasonNumber: 1,
      name: `${manualArcName.trim()} (فصول ${startCh}-${endCh})`,
      chapterRange: [startCh, endCh],
      scientificOrWorldRule:
        manualArcRule.trim() || "محرك الصراع أو القاعدة السردية الخاصة بهذا القوس",
      majorEvents: [
        "بداية القوس واستلام الخيط من الفصل السابق",
        "تصاعد الأحداث وظهور أثر القاعدة السارية",
        "نقطة انعطاف ومشاركة الشخصيات الثانوية",
        "ذروة القوس وجسر الانتقال للمرحلة القادمة",
      ],
      climaxAndHook: "حدث مشوّق يسلم بسلاسة إلى القوس التالي.",
      locked: true,
    };
    const withBeats = ensureArcsHaveChapterBeats([...normalizedArcs, newArc], project.discovery.primaryGenre);
    onUpdateProject((prev) => ({
      ...prev,
      seasonArcs: withBeats,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setManualArcName("");
    setManualArcRule("");
    onNotify(`أُضيف القوس ${arcNum} (فصول ${startCh}-${endCh}) مع تفصيل فصوله.`);
  };

  return (
    <div className="space-y-6">
      {/* 1. Unified Idea Discovery + Audience Market Sizing + Instant Planner CTA */}
      <section className="bg-sheet border border-line rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-accent" />
              <h2 className="font-display text-2xl font-bold text-ink">
                فكرة القصة وحساب المواسم والأقواس
              </h2>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              حدّد موضوع المانهوا ونوعها ونبرتها، ويحسب الذكاء الاصطناعي عدد المواسم والفصول الأنسب لجذب القرّاء
              ضمن ضوابطك، ثم يبني الأقواس وخطة كل فصل بالحبكة والانتقالات فوراً.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenProviders}
              className="px-2.5 py-2 text-xs font-mono-tabular border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
            >
              <span dir="ltr">{project.selectedTextModel || "gemini-helium"}</span>
            </button>
            {isPlanning && (
              <button
                type="button"
                onClick={handleCancelUnifiedPlan}
                className="px-3 py-2 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
              >
                إلغاء
              </button>
            )}
            <button
              type="button"
              disabled={isPlanning}
              onClick={() => void handleGenerateUnifiedPlan()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isPlanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {isPlanning
                  ? "جارٍ تحليل الفكرة والمواسم..."
                  : "تحليل الفكرة وبناء المواسم والفصول فورياً"}
              </span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded-md">
            {errorMsg}
          </div>
        )}

        {/* Core Idea & Discovery Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CORE_DISCOVERY_FIELDS.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-medium text-muted mb-1">{field.label}</label>
              {field.rows ? (
                <textarea
                  rows={field.rows}
                  value={project.discovery[field.key]}
                  onChange={(e) => handleDiscoveryChange(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2 text-xs md:text-sm bg-paper border border-line rounded-md text-ink leading-relaxed focus:outline-none focus:border-accent"
                />
              ) : (
                <input
                  type="text"
                  value={project.discovery[field.key]}
                  onChange={(e) => handleDiscoveryChange(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2 text-xs md:text-sm bg-paper border border-line rounded-md text-ink focus:outline-none focus:border-accent"
                />
              )}
            </div>
          ))}
        </div>

        {/* Toggle extra discovery details & optional rule focus */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowExtraFields((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline cursor-pointer"
          >
            {showExtraFields ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showExtraFields ? "إخفاء التفاصيل الإضافية" : "خيارات إضافية (المحظورات، الجمهور، نهاية الموسم)"}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">تحديد المواسم والفصول:</span>
            <button
              type="button"
              onClick={() => setSizingMode("auto")}
              className={`px-2.5 py-1 rounded border cursor-pointer ${
                sizingMode === "auto"
                  ? "bg-accent text-white dark:text-slate-950 border-accent font-medium"
                  : "bg-paper border-line text-ink hover:bg-subtle"
              }`}
            >
              تلقائي حسب ذوق القرّاء
            </button>
            <button
              type="button"
              onClick={() => setSizingMode("custom")}
              className={`px-2.5 py-1 rounded border cursor-pointer ${
                sizingMode === "custom"
                  ? "bg-accent text-white dark:text-slate-950 border-accent font-medium"
                  : "bg-paper border-line text-ink hover:bg-subtle"
              }`}
            >
              تخصيص يدوي
            </button>
          </div>
        </div>

        {showExtraFields && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-line">
            {EXTRA_DISCOVERY_FIELDS.map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-medium text-muted mb-1">{field.label}</label>
                <input
                  type="text"
                  value={project.discovery[field.key]}
                  onChange={(e) => handleDiscoveryChange(field.key, e.target.value)}
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink focus:outline-none focus:border-accent"
                />
              </div>
            ))}
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">
                محرك سردي أو قاعدة خاصة بالموسم (اختياري — يتكيّف تلقائياً مع نوع القصة)
              </label>
              <input
                type="text"
                value={storyRuleFocus}
                onChange={(e) => setStoryRuleFocus(e.target.value)}
                placeholder="مثال: ثمن القوة وتضحيات البطل، صراع عائلي واجتماعي، لغز متدرج، أو قانون علمي إن كانت القصة خيالاً علمياً..."
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink focus:outline-none focus:border-accent"
              />
            </div>
          </div>
        )}

        {sizingMode === "custom" && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-paper border border-line rounded-lg text-xs">
            <label className="space-y-1">
              <span className="text-muted block">عدد المواسم</span>
              <input
                type="number"
                min={1}
                max={6}
                value={customSeasons}
                onChange={(e) => setCustomSeasons(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                className="w-full px-2.5 py-1.5 bg-sheet border border-line rounded text-ink tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted block">فصول الموسم الأول</span>
              <select
                value={customS1Chapters}
                onChange={(e) => setCustomS1Chapters(Number(e.target.value) || 30)}
                className="w-full px-2.5 py-1.5 bg-sheet border border-line rounded text-ink tabular-nums"
              >
                <option value={20}>20 فصلاً (قوسان × 10)</option>
                <option value={30}>30 فصلاً (3 أقواس × 10)</option>
                <option value={40}>40 فصلاً (4 أقواس × 10)</option>
                <option value={50}>50 فصلاً (5 أقواس × 10)</option>
                <option value={60}>60 فصلاً (5 أقواس × 12)</option>
              </select>
            </label>
          </div>
        )}

        {/* Audience & Market Pacing Readout */}
        <div className="bg-paper border border-line rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <ShieldCheck className="w-4 h-4 text-accent" />
              <span>تقدير الإيقاع وما يفضّله قرّاء هذا النوع:</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="px-2 py-0.5 bg-sheet border border-line rounded text-ink">
                المواسم المقترحة: <strong>{liveMarketEstimate.recommendedSeasons}</strong>
              </span>
              <span className="px-2 py-0.5 bg-sheet border border-line rounded text-ink">
                الموسم الأول: <strong>{liveMarketEstimate.season1Chapters} فصلاً</strong>
              </span>
              <span className="px-2 py-0.5 bg-sheet border border-line rounded text-ink">
                طول القوس: <strong>{liveMarketEstimate.chaptersPerArc} فصول</strong>
              </span>
            </div>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            {liveMarketEstimate.readerRetentionReason}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {liveMarketEstimate.seasonsRoadmap.map((s) => (
              <div key={s.seasonNumber} className="p-2.5 bg-sheet border border-line rounded-md text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-ink">
                  <span>{s.title}</span>
                  <span className="text-accent tabular-nums">{s.chapterCount} فصلاً</span>
                </div>
                <p className="text-[11px] text-muted leading-snug">{s.focusSummary}</p>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
            {liveMarketEstimate.guardrailComplianceNote}
          </p>
        </div>
      </section>

      {/* 2. Season 1 Arcs + Expandable Chapter-by-Chapter Story Plan (Protected Isolated Editing) */}
      <section className="bg-sheet border border-line rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">
              مخطط القصة للموسم الأول (الأقواس ← الفصول من 1 إلى {normalizedArcs[normalizedArcs.length - 1]?.chapterRange?.[1] || liveMarketEstimate.season1Chapters})
            </h2>
            <p className="text-xs text-muted mt-0.5">
              يمكنك تعديل أي فصل أو قوس بحرية؛ الفصول القادمة محمية تلقائياً وتُعدّل فقط جملة الانتقال للربط دون كسر الحبكة التالية.
            </p>
          </div>
          <span className="text-xs text-muted tabular-nums">
            {normalizedArcs.length} أقواس ·{" "}
            {normalizedArcs.reduce((sum, a) => sum + (a.chapters?.length || 0), 0)} فصل مخطَّط
          </span>
        </div>

        {normalizedArcs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-paper/60 p-8 text-center space-y-3">
            <Layers className="w-9 h-9 text-muted mx-auto stroke-[1.5]" />
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-ink">لم يُبنَ مخطط المواسم والفصول بعد</h3>
              <p className="text-xs text-muted max-w-lg mx-auto">
                اضغط «تحليل الفكرة وبناء المواسم والفصول فورياً» بالأعلى ليتم تقسيم الموسم إلى أقواس وفصول مرقمة مع الانتقالات والحبكة.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {normalizedArcs.map((arc, idx) => {
              const expanded = isArcExpanded(arc.id, idx);
              const isEditingThisArc = editingArcId === arc.id && arcDraft;
              const arcChapters = arc.chapters || [];
              return (
                <div
                  key={arc.id || idx}
                  className="bg-paper border border-line rounded-xl overflow-hidden"
                >
                  {/* Arc Header */}
                  <div className="p-4 md:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-full bg-accent/10 border border-accent/25 flex items-center justify-center font-bold text-accent text-xs tabular-nums shrink-0">
                          {arc.arcNumber || idx + 1}
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display text-base md:text-lg font-bold text-ink truncate">
                            {arc.name}
                          </h3>
                          <p className="text-[11px] text-muted tabular-nums">
                            فصول {arc.chapterRange[0]} – {arc.chapterRange[1]} · {arcChapters.length} فصول مخطَّطة
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingArcId(arc.id);
                            setArcDraft({
                              name: arc.name,
                              scientificOrWorldRule: arc.scientificOrWorldRule,
                              climaxAndHook: arc.climaxAndHook,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل القوس</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedArcIds((prev) => ({
                              ...prev,
                              [arc.id]: !expanded,
                            }))
                          }
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-sheet border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                        >
                          {expanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span>طي الفصول</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span>عرض فصول القوس ({arcChapters.length})</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`حذف ${arc.name}`}
                          onClick={() =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              seasonArcs: normalizedArcs.filter((a) => a.id !== arc.id),
                            }))
                          }
                          className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditingThisArc ? (
                      <div className="p-3 bg-sheet border border-line-strong rounded-lg space-y-2.5 text-xs">
                        <input
                          type="text"
                          value={arcDraft.name}
                          onChange={(e) => setArcDraft({ ...arcDraft, name: e.target.value })}
                          placeholder="عنوان القوس..."
                          className="w-full px-2.5 py-1.5 bg-paper border border-line rounded text-ink font-semibold"
                        />
                        <input
                          type="text"
                          value={arcDraft.scientificOrWorldRule}
                          onChange={(e) =>
                            setArcDraft({ ...arcDraft, scientificOrWorldRule: e.target.value })
                          }
                          placeholder="القانون أو القاعدة السردية للقوس..."
                          className="w-full px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                        />
                        <input
                          type="text"
                          value={arcDraft.climaxAndHook}
                          onChange={(e) =>
                            setArcDraft({ ...arcDraft, climaxAndHook: e.target.value })
                          }
                          placeholder="ذروة القوس والخاتمة..."
                          className="w-full px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                            لن تتأثر الأقواس أو الفصول القادمة بهذا التعديل.
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveIsolatedArcEdit(arc.id)}
                              className="px-3 py-1 bg-accent text-white dark:text-slate-950 rounded font-medium cursor-pointer"
                            >
                              حفظ مع حماية القادم
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingArcId(null);
                                setArcDraft(null);
                              }}
                              className="px-2.5 py-1 text-muted hover:text-ink cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 bg-sheet border border-line rounded-lg space-y-1">
                          <span className="font-semibold text-ink">القانون / المحرك السردي للقوس:</span>
                          <p className="text-muted leading-relaxed">{arc.scientificOrWorldRule}</p>
                        </div>
                        <div className="p-2.5 bg-sheet border border-line rounded-lg space-y-1">
                          <span className="font-semibold text-ink">الانتقالات (الدخول ← التسليم للقوس التالي):</span>
                          <p className="text-muted leading-relaxed">
                            {arc.transitionFromPrev} <span className="text-accent font-semibold">←</span>{" "}
                            {arc.transitionToNext}
                          </p>
                        </div>
                      </div>
                    )}

                    {pendingBridgeArcId === arc.id && idx + 1 < normalizedArcs.length && (
                      <div className="p-2.5 bg-accent/5 border border-accent/25 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-ink">
                          عُدّل هذا القوس مع بقاء القوس {idx + 2} محمياً. هل تريد تحسين جسر الانتقال بالذكاء الاصطناعي؟
                        </span>
                        <button
                          type="button"
                          disabled={bridgingKey === `arc-${arc.id}`}
                          onClick={() => void handleAiReconcileArcBridge(idx)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-accent text-white dark:text-slate-950 rounded font-medium cursor-pointer disabled:opacity-60"
                        >
                          {bridgingKey === `arc-${arc.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>مواءمة جسر الانتقال فقط</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Expanded Chapter-by-Chapter Plan Inside Arc */}
                  {expanded && (
                    <div className="border-t border-line bg-sheet/60 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted pb-1">
                        <span>
                          تفصيل فصول القوس ({arc.chapterRange[0]}–{arc.chapterRange[1]}): عدّل أي فصل دون المساس ببقية الفصول القادمة.
                        </span>
                      </div>

                      <div className="divide-y divide-line border border-line rounded-lg bg-sheet">
                        {arcChapters.map((ch) => {
                          const isEditingCh =
                            editingChapter?.arcId === arc.id &&
                            editingChapter.chapterNumber === ch.chapterNumber;
                          const isLocked = ch.locked !== false;
                          const isPendingBridge =
                            pendingBridgeChapter?.arcId === arc.id &&
                            pendingBridgeChapter.chapterNumber === ch.chapterNumber;

                          return (
                            <div key={ch.id} className="p-3.5 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 text-[11px] font-bold bg-accent/10 text-accent border border-accent/20 rounded tabular-nums shrink-0">
                                    فصل {ch.chapterNumber}
                                  </span>
                                  <h4 className="text-xs md:text-sm font-bold text-ink truncate">
                                    {ch.title.replace(/^فصل\s*\d+\s*:\s*/i, "")}
                                  </h4>
                                  {ch.editedLocally && (
                                    <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                      (معدّل محلياً)
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleChapterLock(arc.id, ch.chapterNumber, isLocked)}
                                    title={isLocked ? "حبكة الفصل محمية ضد التعديل الجانبي" : "الحبكة مفتوحة"}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer ${
                                      isLocked
                                        ? "border-emerald-600/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/5"
                                        : "border-line text-muted hover:text-ink"
                                    }`}
                                  >
                                    {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                    <span>{isLocked ? "حبكة محمية" : "غير محمي"}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingChapter({
                                        arcId: arc.id,
                                        chapterNumber: ch.chapterNumber,
                                        title: ch.title,
                                        plotBeat: ch.plotBeat,
                                        worldRuleApplied: ch.worldRuleApplied || arc.scientificOrWorldRule,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 border border-line-strong text-ink rounded hover:bg-subtle cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>تعديل</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenOrSeedChapterInWorkspace(arc, ch)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-paper border border-line-strong text-accent rounded hover:bg-subtle font-medium cursor-pointer"
                                  >
                                    <BookOpen className="w-3 h-3" />
                                    <span>فتح في المحرر</span>
                                  </button>
                                </div>
                              </div>

                              {isEditingCh ? (
                                <div className="p-3 bg-paper border border-line-strong rounded-md space-y-2 text-xs">
                                  <input
                                    type="text"
                                    value={editingChapter.title}
                                    onChange={(e) =>
                                      setEditingChapter({ ...editingChapter, title: e.target.value })
                                    }
                                    placeholder="عنوان الفصل..."
                                    className="w-full px-2.5 py-1.5 bg-sheet border border-line rounded text-ink font-semibold"
                                  />
                                  <textarea
                                    rows={2}
                                    value={editingChapter.plotBeat}
                                    onChange={(e) =>
                                      setEditingChapter({ ...editingChapter, plotBeat: e.target.value })
                                    }
                                    placeholder="حبكة الفصل وأحداثه..."
                                    className="w-full px-2.5 py-1.5 bg-sheet border border-line rounded text-ink"
                                  />
                                  <input
                                    type="text"
                                    value={editingChapter.worldRuleApplied}
                                    onChange={(e) =>
                                      setEditingChapter({
                                        ...editingChapter,
                                        worldRuleApplied: e.target.value,
                                      })
                                    }
                                    placeholder="القانون أو القاعدة المطبقة في هذا الفصل..."
                                    className="w-full px-2.5 py-1.5 bg-sheet border border-line rounded text-ink"
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                      حفظ التعديل يربط الانتقال فقط ويُبقي حبكة الفصول الجاية (فصل {ch.chapterNumber + 1}+) كما هي.
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={handleSaveIsolatedChapterEdit}
                                        className="px-3 py-1 bg-accent text-white dark:text-slate-950 rounded font-medium cursor-pointer"
                                      >
                                        حفظ التعديل المعزول
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingChapter(null)}
                                        className="px-2 py-1 text-muted hover:text-ink cursor-pointer"
                                      >
                                        إلغاء
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p className="text-xs text-ink leading-relaxed">{ch.plotBeat}</p>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                                    <span>
                                      <strong className="text-ink">الدخول:</strong> {ch.transitionIn}
                                    </span>
                                    <ArrowLeft className="w-3 h-3 text-accent hidden sm:inline" />
                                    <span>
                                      <strong className="text-ink">التسليم:</strong> {ch.transitionOut}
                                    </span>
                                  </div>
                                </>
                              )}

                              {isPendingBridge && (
                                <div className="p-2 bg-accent/5 border border-accent/25 rounded flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="text-ink">
                                    الفصول القادمة ما زالت محفوظة دون تغيير. يمكنك صقل جسر الانتقال للفصل التالي بالذكاء الاصطناعي:
                                  </span>
                                  <button
                                    type="button"
                                    disabled={bridgingKey === `ch-${arc.id}-${ch.chapterNumber}`}
                                    onClick={() => void handleAiReconcileChapterBridge(arc, ch)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-accent text-white dark:text-slate-950 rounded font-medium cursor-pointer disabled:opacity-60"
                                  >
                                    {bridgingKey === `ch-${arc.id}-${ch.chapterNumber}` ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="w-3 h-3" />
                                    )}
                                    <span>مواءمة جسر الانتقال فقط</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <form
              onSubmit={handleAddManualArc}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-3 border-t border-line"
            >
              <input
                type="text"
                value={manualArcName}
                onChange={(e) => setManualArcName(e.target.value)}
                placeholder="إضافة قوس جديد (مثلاً: قوس اختبار الحلفاء)..."
                className="sm:col-span-5 px-3 py-1.5 text-xs bg-paper border border-line rounded-md text-ink"
              />
              <input
                type="text"
                value={manualArcRule}
                onChange={(e) => setManualArcRule(e.target.value)}
                placeholder="المحرك السردي أو القاعدة (اختياري)..."
                className="sm:col-span-5 px-3 py-1.5 text-xs bg-paper border border-line rounded-md text-ink"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة قوس (10 فصول)</span>
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
