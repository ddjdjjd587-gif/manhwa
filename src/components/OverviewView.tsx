import {
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Plus,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ASSET_COVER_CH1 } from "../data/seedProject";
import { compileCoverPrompt, resolveImageAdapter } from "../lib/chapterAutoBinder";
import { resolveGuardrails } from "../lib/contentGuardrails";
import { isEligibleForRag } from "../lib/knowledgeRag";
import { MANHWA_STYLE_PRESETS } from "../lib/promptCompiler";
import { checkMediaHealthStatus, notifyServerRevision, patchProjectEntity } from "../lib/storeSync";
import type {
  AdvancedStyleConfig,
  MediaHealthStatus,
  ModelRun,
  StudioProject,
} from "../types/studio";
import { ProjectOrchestratorCard } from "./ProjectOrchestratorCard";
import { QuotaPanel } from "./QuotaPanel";
import { SafeImage } from "./SafeImage";
import { UnifiedSeasonPlanner } from "./UnifiedSeasonPlanner";

interface OverviewViewProps {
  projects: StudioProject[];
  project: StudioProject;
  onSelectProject: (id: string) => void;
  onCreateProject: (title: string) => void;
  onRenameProject: (id: string, nextTitle: string) => void;
  onDeleteProject: (id: string) => void;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onAddRun: (run: ModelRun) => void;
  onNavigateTab: (tab: "bible" | "workspace" | "automation" | "reader") => void;
  onOpenProviders: () => void;
  onOpenExport?: () => void;
  onAutoSeedBible?: (targetProject: StudioProject) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STATUS_AR: Record<"pending" | "approved" | "rejected", string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  rejected: "مرفوض",
};

export function OverviewView({
  projects,
  project,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onUpdateProject,
  onAddRun,
  onNavigateTab,
  onOpenProviders,
  onOpenExport,
  onAutoSeedBible,
  onNotify,
}: OverviewViewProps) {
  const [quotaRefreshKey, setQuotaRefreshKey] = useState(0);
  const [newTitle, setNewTitle] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);
  const [showRenameForm, setShowRenameForm] = useState(false);
  const [renameDraft, setRenameDraft] = useState(project.title);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [newBeatLabel, setNewBeatLabel] = useState("");
  const [newBeatSummary, setNewBeatSummary] = useState("");
  const [overviewTab, setOverviewTab] = useState<"planner" | "style">("planner");
  const [showQuotaStrip, setShowQuotaStrip] = useState(false);
  const [showAdvancedStyle, setShowAdvancedStyle] = useState(false);

  const defaultAdvancedStyle: AdvancedStyleConfig = {
    signatureInking: "razor-sharp-pen",
    celShadingDepth: "dynamic-2step-crisp",
    lightingGrading: "cinematic-volumetric",
    architecturalFidelity: "detailed-gothic-manhwa",
    costumeAdherence: "strict-pattern-fidelity",
    antiAiArtifactFilter: true,
  };

  const currentAdv = project.styleProfile.advanced || defaultAdvancedStyle;

  const handleUpdateAdvStyle = (updater: (prev: AdvancedStyleConfig) => AdvancedStyleConfig) => {
    onUpdateProject((prev) => ({
      ...prev,
      styleProfile: {
        ...prev.styleProfile,
        advanced: updater(prev.styleProfile.advanced || defaultAdvancedStyle),
      },
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
  };

  const canonChaptersCount = project.chapters.filter((c) => c.status === "canon").length;
  const totalPanels = project.chapters.reduce((acc, c) => acc + c.panels.length, 0);
  const lockedFactsCount = project.worldFacts.filter((f) => f.status === "locked").length;
  const approvedKnowledgeCount = project.knowledgeLibrary.filter((k) => isEligibleForRag(k)).length;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onCreateProject(newTitle.trim());
    setNewTitle("");
    setShowNewForm(false);
  };

  const handleAddManualBeat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBeatLabel.trim() || !newBeatSummary.trim()) return;
    onUpdateProject((prev) => ({
      ...prev,
      outline: [
        ...prev.outline,
        {
          id: `beat-${Date.now()}`,
          stageLabel: newBeatLabel.trim(),
          summary: newBeatSummary.trim(),
          turningPoint: "تحول يُحدده الكاتب",
          status: "pending",
        },
      ],
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setNewBeatLabel("");
    setNewBeatSummary("");
    onNotify("أُضيفت مرحلة جديدة إلى مخطط القصة.");
  };



  const handleGenerateSeriesCover = async () => {
    setIsGeneratingCover(true);
    try {
      const coverSpec = compileCoverPrompt(project, null);
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter: resolveImageAdapter(project.selectedImageProviderId),
          modelOverride: project.selectedImageModel || undefined,
          prompt: coverSpec.prompt,
          negativePrompt: coverSpec.negativePrompt,
          size: coverSpec.size,
          aspectRatio: coverSpec.aspectRatio,
          characterReferences: coverSpec.characterReferences,
          environmentReference: coverSpec.environmentReference,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "series-cover",
            entityId: project.id,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "تعذّر توليد غلاف العمل — تحقق من مزود الصور في الإعدادات.", true);
        return;
      }
      notifyServerRevision(json.storeRevision);
      const nextUrl = String(json.imageUrl);
      const nowIso = new Date().toISOString();
      onUpdateProject((prev) => ({
        ...prev,
        seriesCoverUrl: nextUrl,
        seriesCoverUpdatedAt: nowIso,
        updatedAt: nowIso.slice(0, 10),
      }));
      onNotify(`تم توليد وحفظ غلاف العمل الرسمي (2:3) لمشروع «${project.title}».`);
    } catch {
      onNotify("تعذّر الاتصال بخادم الصور لتوليد غلاف العمل.", true);
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleUploadSeriesCover = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const nowIso = new Date().toISOString();
      onUpdateProject((prev) => ({
        ...prev,
        seriesCoverUrl: dataUrl,
        seriesCoverUpdatedAt: nowIso,
        updatedAt: nowIso.slice(0, 10),
      }));
      void patchProjectEntity({
        projectId: project.id,
        kind: "project-meta",
        patch: { seriesCoverUrl: dataUrl, seriesCoverUpdatedAt: nowIso },
        keepalive: true,
      });
      onNotify("تم تحديث غلاف العمل الرسمي (2:3).");
    };
    reader.readAsDataURL(file);
  };

  const sampleChapter =
    project.chapters.find((c) => c.coverImageUrl || c.panels.some((p) => p.imageUrl)) ||
    project.chapters[0];
  const heroCover =
    project.seriesCoverUrl ||
    (sampleChapter?.coverImageUrl === undefined && project.id === "proj-ash-observatory"
      ? ASSET_COVER_CH1
      : sampleChapter?.coverImageUrl || null);
  const allSamplePanels = (sampleChapter?.panels || []).filter((p) => p.imageUrl);
  const samplePanels = allSamplePanels.slice(0, 8);

  const charsReady = project.characters.filter((c) => Boolean(c.portraitUrl)).length;
  const envsReady = project.environments.filter((e) => Boolean(e.referenceUrl)).length;
  const renderedPanels = project.chapters.reduce(
    (acc, ch) => acc + ch.panels.filter((pan) => Boolean(pan.imageUrl)).length,
    0,
  );
  const pipelineStages = [
    {
      step: "١",
      label: "الفكرة والمواسم",
      meta: project.seasonArcs?.length
        ? `${project.seasonArcs.length} أقواس · ${project.outline.length} محطات`
        : project.synopsis.logline
          ? `${project.outline.length} محطات`
          : "تحتاج تعبئة",
      done: Boolean(project.synopsis.logline && (project.outline.length > 0 || (project.seasonArcs?.length || 0) > 0)),
      action: () => setOverviewTab("planner"),
    },
    {
      step: "٢",
      label: "الموسوعة والمراجع",
      meta: `${charsReady}/${project.characters.length} شخصية · ${envsReady}/${project.environments.length} موقع`,
      done:
        project.characters.length > 0 &&
        charsReady === project.characters.length &&
        project.environments.length > 0 &&
        envsReady === project.environments.length,
      action: () => onNavigateTab("bible"),
    },
    {
      step: "٣",
      label: "الفصول واللوحات",
      meta: `${renderedPanels}/${totalPanels} لوحة`,
      done: totalPanels > 0 && renderedPanels === totalPanels,
      action: () => onNavigateTab("workspace"),
    },
    {
      step: "٤",
      label: "القارئ العمودي",
      meta: `${canonChaptersCount}/${project.chapters.length} معتمد`,
      done: renderedPanels > 0,
      action: () => onNavigateTab("reader"),
    },
    {
      step: "٥",
      label: "Reels / YouTube",
      meta: renderedPanels > 0 ? "جاهز للتصدير" : "بانتظار الرسم",
      done: renderedPanels > 0,
      action: () => (onOpenExport ? onOpenExport() : onNavigateTab("reader")),
    },
  ];

  const overviewTabs: { id: "planner" | "style"; label: string; count?: string }[] = [
    {
      id: "planner",
      label: "الفكرة ومخطط المواسم والفصول",
      count: project.seasonArcs?.length
        ? `${project.seasonArcs.length} أقواس`
        : project.outline.length > 0
          ? `${project.outline.length}`
          : undefined,
    },
    { id: "style", label: "الهوية البصرية" },
  ];

  const [mediaHealth, setMediaHealth] = useState<Record<string, MediaHealthStatus>>({});
  useEffect(() => {
    const urls: string[] = [];
    for (const c of project.characters) if (c.portraitUrl?.startsWith("/api/media/")) urls.push(c.portraitUrl);
    for (const e of project.environments) if (e.referenceUrl?.startsWith("/api/media/")) urls.push(e.referenceUrl);
    for (const pr of project.props || []) if (pr.referenceUrl?.startsWith("/api/media/")) urls.push(pr.referenceUrl);
    for (const ch of project.chapters) {
      for (const pan of ch.panels) if (pan.imageUrl?.startsWith("/api/media/")) urls.push(pan.imageUrl);
    }
    if (urls.length === 0) {
      setMediaHealth({});
      return;
    }
    let active = true;
    void checkMediaHealthStatus(urls).then((statuses) => {
      if (active) setMediaHealth(statuses);
    });
    return () => {
      active = false;
    };
  }, [project.id, project.characters, project.environments, project.props, project.chapters]);

  const missingFilesCount = Object.values(mediaHealth).filter((s) => s === "missing").length;
  const readyCharsCount = project.characters.filter(
    (c) => c.portraitUrl && mediaHealth[c.portraitUrl] !== "missing",
  ).length;
  const readyEnvsCount = project.environments.filter(
    (e) => e.referenceUrl && mediaHealth[e.referenceUrl] !== "missing",
  ).length;
  const propsCount = project.props?.length || 0;

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6">
      {/* Subtle Asset Health Strip (preserves Overview layout untouched) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-line bg-sheet/60 text-xs">
        <div className="flex flex-wrap items-center gap-4 tabular-nums">
          <span className="font-semibold text-ink">صحة الأصول</span>
          <span className="text-muted">
            الشخصيات: <strong className="text-ink">{readyCharsCount}/{project.characters.length}</strong>
          </span>
          <span className="text-muted">
            البيئات: <strong className="text-ink">{readyEnvsCount}/{project.environments.length}</strong>
          </span>
          <span className="text-muted">
            المقتنيات: <strong className="text-ink">{propsCount}</strong>
          </span>
        </div>
        {missingFilesCount > 0 ? (
          <span className="text-amber-500 font-medium">
            {missingFilesCount} ملف صورة مفقود على القرص — راجع الموسوعة أو أعد التوليد
          </span>
        ) : (
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
            جميع الروابط المحفوظة سليمة
          </span>
        )}
      </div>

      {/* Editorial Manhwa Showcase Hero (right at the top, zero redundant header bars) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
        <div className="lg:col-span-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <p className="text-xs font-medium text-muted">
              <span>{project.format}</span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>{project.discovery.primaryGenre || "نوع قيد التحديد"}</span>
              <span aria-hidden="true" className="mx-2">·</span>
              <span>{project.discovery.rating}</span>
            </p>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-ink leading-[1.2] text-balance">
              {project.title}
            </h1>
            <p className="text-sm md:text-base text-muted leading-relaxed">
              {project.synopsis.logline ||
                "استخدم «فكرة القصة وحساب المواسم والأقواس» بالأسفل لتحليل الفكرة وبناء المواسم والفصول فوراً."}
            </p>
            {/* Compact Inline Project Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted">
              {!showNewForm ? (
                <button
                  type="button"
                  onClick={() => setShowNewForm(true)}
                  className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>مشروع جديد</span>
                </button>
              ) : (
                <form onSubmit={handleCreate} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="عنوان القصة..."
                    className="px-2 py-1 text-xs bg-sheet border border-line-strong rounded text-ink focus:outline-none focus:border-accent"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded cursor-pointer"
                  >
                    إنشاء
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewForm(false)}
                    className="px-1.5 py-1 text-xs text-muted hover:text-ink cursor-pointer"
                  >
                    إلغاء
                  </button>
                </form>
              )}
              {!showNewForm && (
                <>
                  <span aria-hidden="true">·</span>
                  {!showRenameForm ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(project.title);
                        setShowRenameForm(true);
                      }}
                      className="hover:text-ink cursor-pointer whitespace-nowrap"
                    >
                      إعادة تسمية
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onRenameProject(project.id, renameDraft);
                        setShowRenameForm(false);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        aria-label="الاسم الجديد للعمل"
                        className="px-2 py-1 text-xs bg-sheet border border-line-strong rounded text-ink"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded cursor-pointer"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRenameForm(false)}
                        className="px-1.5 py-1 text-xs text-muted hover:text-ink cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </form>
                  )}
                  {projects.length > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      {confirmDeleteId === project.id ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProject(project.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 font-medium bg-red-700 text-white rounded cursor-pointer"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="hover:text-ink cursor-pointer"
                          >
                            تراجع
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label="حذف المشروع النشط"
                          onClick={() => setConfirmDeleteId(project.id)}
                          className="hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    حفظ: <span dir="ltr" className="inline-block">{project.updatedAt}</span>
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigateTab("reader")}
              className="px-4 py-2 text-xs md:text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover transition-colors cursor-pointer whitespace-nowrap"
            >
              اقرأ الفصل الأول
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("workspace")}
              className="px-4 py-2 text-xs md:text-sm font-medium border border-line-strong text-ink rounded-md hover:bg-subtle transition-colors cursor-pointer whitespace-nowrap"
            >
              الفصول واللوحات
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("bible")}
              className="px-3 py-2 text-xs md:text-sm font-medium text-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
            >
              الموسوعة
            </button>
          </div>
        </div>

        {/* Authentic 2:3 Episode Cover + Vertical Strip Preview */}
        <div className="lg:col-span-7 grid grid-cols-12 gap-3 items-stretch">
          <div className="col-span-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab("reader")}
              className="relative overflow-hidden rounded-xl border border-line bg-sheet aspect-[2/3] w-full cursor-pointer group text-right"
            >
              <SafeImage
                src={heroCover}
                alt={`غلاف مانهوا ${project.title}`}
                className="w-full h-full object-cover scale-[1.02] group-hover:scale-[1.05] transition-transform duration-300"
                fallbackTitle="غلاف العمل (2:3)"
                fallbackSubtitle="اضغط «توليد غلاف العمل» أدناه أو ارفع غلافًا عموديًا."
              />
              {heroCover && (
                <>
                  <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80 pointer-events-none" />
                  <div className="absolute top-3 inset-x-3 text-white text-center">
                    <p className="text-[10px] opacity-85">
                      {project.seriesCoverUrl ? "غلاف العمل الرسمي" : `الفصل ${sampleChapter?.number || 1}`}
                    </p>
                    <p className="font-display text-lg font-bold leading-snug">
                      {project.seriesCoverUrl ? project.title : sampleChapter?.title || project.title}
                    </p>
                  </div>
                  <div className="absolute bottom-3 inset-x-3 text-center">
                    <span className="inline-block px-2.5 py-1 text-[11px] font-medium bg-white/90 text-slate-900 rounded">
                      افتح القراءة العمودية
                    </span>
                  </div>
                </>
              )}
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isGeneratingCover}
                onClick={() => void handleGenerateSeriesCover()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {isGeneratingCover ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{project.seriesCoverUrl ? "إعادة توليد الغلاف" : "توليد غلاف العمل"}</span>
              </button>
              <label className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>رفع</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadSeriesCover(f);
                    e.target.value = "";
                  }}
                />
              </label>
              {project.seriesCoverUrl && (
                <button
                  type="button"
                  title="إزالة غلاف العمل"
                  onClick={() =>
                    onUpdateProject((prev) => ({ ...prev, seriesCoverUrl: null }))
                  }
                  className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 border border-line rounded-md hover:bg-subtle cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="col-span-7 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-xs text-muted px-0.5">
              <span className="font-medium text-ink">
                شريط لوحات العيّنة ({allSamplePanels.length} لوحة متسلسلة · عرض أول {samplePanels.length})
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab("reader")}
                className="text-accent hover:underline cursor-pointer"
              >
                عرض كامل
              </button>
            </div>
            {samplePanels.length > 0 ? (
              <div className="grid grid-cols-4 gap-2 flex-1 items-stretch">
                {samplePanels.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onNavigateTab("reader")}
                    className="relative overflow-hidden rounded-lg border border-line bg-subtle aspect-[2/3] cursor-pointer group"
                    title={`اقرأ من اللوحة ${p.orderIndex}`}
                  >
                    <SafeImage
                      src={p.imageUrl}
                      alt={`لوحة مانهوا ${p.orderIndex}`}
                      className={`w-full h-full object-cover ${p.characterIds.length === 1 ? "object-top" : "object-center"} group-hover:scale-[1.03] transition-transform duration-200`}
                      fallbackTitle={`${p.orderIndex}`}
                      fallbackSubtitle=""
                    />
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-medium bg-black/70 text-white rounded tabular-nums">
                      {p.orderIndex}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex-1 rounded-xl border border-dashed border-line-strong bg-sheet/60 flex items-center justify-center p-6 text-center text-xs text-muted">
                أضف لوحات عمودية (9:16) لهذا الفصل في تبويب «الفصول واللوحات» لتظهر المعاينة هنا.
              </div>
            )}
            <p className="text-[11px] text-muted px-0.5">
              مصمّمة بنِسب الويب تون العمودي الحقيقي (2:3 للغلاف و9:16 للوحات) مع فقاعات حوار عربية منفصلة.
            </p>
          </div>
        </div>
      </section>

      {/* Unified Compact Production Bar + Auto-Linker */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {pipelineStages.map((st) => (
            <button
              key={st.step}
              type="button"
              onClick={st.action}
              className={`text-right px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                st.done
                  ? "bg-sheet border-emerald-600/30 hover:border-emerald-600/60"
                  : "bg-sheet border-line hover:border-line-strong"
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink truncate">
                  <span className="text-muted tabular-nums ml-1">{st.step}.</span>
                  {st.label}
                </p>
                <p className="text-[11px] text-muted tabular-nums truncate mt-0.5">{st.meta}</p>
              </div>
              {st.done && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
            </button>
          ))}
        </div>

        <ProjectOrchestratorCard
          compact
          project={project}
          onUpdateProject={onUpdateProject}
          onNavigateTab={(t) => {
            if (t === "overview" || t === "library") return;
            onNavigateTab(t);
          }}
          onNotify={onNotify}
          onQuotaRefresh={() => setQuotaRefreshKey((k) => k + 1)}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted">
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>حقائق مقفلة: <strong className="text-ink">{lockedFactsCount}/{project.worldFacts.length}</strong></span>
            <span>·</span>
            <span>مصادر معرفة: <strong className="text-ink">{approvedKnowledgeCount}/{project.knowledgeLibrary.length}</strong></span>
            <span>·</span>
            <span>الأسلوب: <strong className="text-ink">{project.styleProfile.name}</strong></span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowQuotaStrip((v) => !v)}
              className="text-accent hover:underline font-medium cursor-pointer"
            >
              {showQuotaStrip ? "إخفاء حصص النماذج" : "عرض حصص النماذج"}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigateTab("automation")}
              className="hover:text-ink cursor-pointer"
            >
              الأتمتة
            </button>
          </div>
        </div>

        {showQuotaStrip && (
          <QuotaPanel
            compact
            refreshSignal={quotaRefreshKey}
            onOpenProviders={onOpenProviders}
            onOpenAutomation={() => onNavigateTab("automation")}
            onNotify={onNotify}
          />
        )}
      </div>

      {/* Calm Section Navigation Tabs */}
      <nav aria-label="أقسام صفحة المشروع" className="border-b border-line flex items-center gap-6 overflow-x-auto">
        {overviewTabs.map((tab) => {
          const active = overviewTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOverviewTab(tab.id)}
              className={`relative pb-3 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count && (
                <span className="mr-1.5 text-[11px] text-muted tabular-nums">({tab.count})</span>
              )}
              {active && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-accent rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Tab 1: Unified Idea Discovery + Audience Sizing + Season/Chapter Plan + Synopsis/Outline */}
      {overviewTab === "planner" && (
      <div className="space-y-6">
        <UnifiedSeasonPlanner
          project={project}
          onUpdateProject={onUpdateProject}
          onAddRun={onAddRun}
          onOpenProviders={onOpenProviders}
          onNavigateTab={onNavigateTab}
          onAutoSeedBible={onAutoSeedBible}
          onNotify={onNotify}
          onQuotaRefresh={() => setQuotaRefreshKey((k) => k + 1)}
        />
      <section id="overview-brief-section" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Synopsis Card */}
        <div className="lg:col-span-5 bg-sheet border border-line rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">ملخص الفكرة</h2>
              <p className="text-xs text-muted mt-1">
                الحالة:{" "}
                <span
                  className={
                    project.synopsis.status === "approved"
                      ? "text-emerald-700 dark:text-emerald-400 font-medium"
                      : "text-amber-700 dark:text-amber-400 font-medium"
                  }
                >
                  {STATUS_AR[project.synopsis.status]}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateProject((prev) => ({
                  ...prev,
                  synopsis: {
                    ...prev.synopsis,
                    status: prev.synopsis.status === "approved" ? "pending" : "approved",
                  },
                }))
              }
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong rounded-md hover:bg-subtle cursor-pointer text-ink whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{project.synopsis.status === "approved" ? "إلغاء الاعتماد" : "اعتماد الملخص"}</span>
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">الجملة المحورية (Logline)</label>
              <textarea
                rows={2}
                value={project.synopsis.logline}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    synopsis: { ...prev.synopsis, logline: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink leading-relaxed focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted mb-1.5">الفرضية السردية</label>
              <textarea
                rows={4}
                value={project.synopsis.premise}
                onChange={(e) =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    synopsis: { ...prev.synopsis, premise: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink leading-relaxed focus:outline-none focus:border-accent"
              />
            </div>

            <div className="pt-2 space-y-2 text-sm">
              <p className="text-ink leading-relaxed">
                <span className="font-semibold">الوعد الدرامي: </span>
                <span className="text-muted">{project.synopsis.dramaticPromise || "لم يُحدد بعد."}</span>
              </p>
              <p className="text-ink leading-relaxed">
                <span className="font-semibold">المحور العاطفي: </span>
                <span className="text-muted">{project.synopsis.emotionalCore || "لم يُحدد بعد."}</span>
              </p>
            </div>

            {project.synopsis.distinctivePoints.length > 0 && (
              <div className="pt-3 border-t border-line">
                <p className="text-xs font-semibold text-ink mb-2">نقاط التميز</p>
                <ul className="space-y-1.5 text-sm text-muted list-disc list-inside leading-relaxed">
                  {project.synopsis.distinctivePoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* 7-Beat Outline */}
        <div className="lg:col-span-7 bg-sheet border border-line rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">مخطط القصة</h2>
              <p className="text-xs text-muted mt-1">لا يُعتمد أي مخطط تلقائيًا؛ راجع كل مرحلة واعتمدها بيدك.</p>
            </div>
            <span className="text-xs text-muted tabular-nums">
              {project.outline.filter((b) => b.status === "approved").length} / {project.outline.length} معتمدة
            </span>
          </div>

          {project.outline.length === 0 ? (
            <p className="text-sm text-muted py-10 text-center">
              لا توجد مراحل مخطط بعد. املأ فكرة القصة بالأعلى واضغط «تحليل الفكرة وبناء المواسم والفصول فورياً».
            </p>
          ) : (
            <div className="divide-y divide-line">
              {project.outline.map((beat) => (
                <div key={beat.id} className="py-4 flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">{beat.stageLabel}</h3>
                      <span aria-hidden="true" className="text-muted">·</span>
                      <span
                        className={`text-xs font-medium ${
                          beat.status === "approved"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {STATUS_AR[beat.status]}
                      </span>
                    </div>
                    <p className="text-sm text-ink leading-relaxed">{beat.summary}</p>
                    <p className="text-xs text-muted">
                      <span className="font-medium text-ink">نقطة التحول:</span> {beat.turningPoint}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          outline: prev.outline.map((b) =>
                            b.id === beat.id
                              ? { ...b, status: b.status === "approved" ? "pending" : "approved" }
                              : b,
                          ),
                        }))
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border shrink-0 cursor-pointer transition-colors ${
                        beat.status === "approved"
                          ? "border-emerald-700/30 text-emerald-700 dark:text-emerald-400 bg-emerald-500/5"
                          : "border-line-strong text-ink hover:bg-subtle"
                      }`}
                    >
                      {beat.status === "approved" ? "معتمدة" : "اعتماد"}
                    </button>
                    <button
                      type="button"
                      aria-label="حذف المرحلة"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          outline: prev.outline.filter((b) => b.id !== beat.id),
                        }))
                      }
                      className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddManualBeat} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-3 border-t border-line">
            <input
              type="text"
              value={newBeatLabel}
              onChange={(e) => setNewBeatLabel(e.target.value)}
              placeholder="اسم المرحلة (مثل: الذروة)"
              className="sm:col-span-3 px-3 py-1.5 text-xs bg-paper border border-line rounded-md text-ink"
            />
            <input
              type="text"
              value={newBeatSummary}
              onChange={(e) => setNewBeatSummary(e.target.value)}
              placeholder="ملخص الحدث المحوري في هذه المرحلة..."
              className="sm:col-span-7 px-3 py-1.5 text-xs bg-paper border border-line rounded-md text-ink"
            />
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
            >
              إضافة مرحلة
            </button>
          </form>
        </div>
      </section>
      </div>
      )}

      {/* Tab 4: Advanced Signature Manhwa Styles & Visual Identity */}
      {overviewTab === "style" && (
      <section className="bg-sheet border border-line rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-accent/10 border border-accent/20 rounded-lg text-accent">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">هوية المانهوا البصرية والخيارات المتقدمة</h2>
              <p className="text-xs text-muted mt-0.5">
                ضبط أدق معايير التحبير، السيل شيدينغ، الإضاءة الحجمية، ومعمار البيئة لمنع المظهر المبتذل أو الـ AI الباهت.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">الأسلوب المفعّل:</span>
            <span className="text-xs font-semibold text-accent px-2.5 py-1 bg-accent/10 border border-accent/25 rounded-md">
              {project.styleProfile.name}
            </span>
            <button
              type="button"
              onClick={() => setShowAdvancedStyle(!showAdvancedStyle)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong rounded-md hover:bg-subtle text-ink cursor-pointer"
            >
              <span>{showAdvancedStyle ? "طي الإعدادات" : "تخصيص الهوية البصرية"}</span>
              {showAdvancedStyle ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Quick Preset Selector Strip */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-muted">قوالب أساليب مانهوا جاهزة متوافقة تجارياً:</span>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            {MANHWA_STYLE_PRESETS.map((preset) => {
              const isActive = project.styleProfile.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: {
                        ...prev.styleProfile,
                        id: preset.id,
                        name: preset.name,
                        version: preset.version,
                        lineworkAndTone: preset.lineworkAndTone,
                        colorPaletteDesc: preset.colorPaletteDesc,
                        negativeGlobal: preset.negativeGlobal,
                      },
                      updatedAt: new Date().toISOString().slice(0, 10),
                    }))
                  }
                  className={`text-right p-3 rounded-lg border text-xs cursor-pointer transition-all ${
                    isActive
                      ? "border-accent bg-accent/5 ring-1 ring-accent"
                      : "border-line bg-paper hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span className="font-semibold text-ink line-clamp-1">{preset.name.split(" ")[0]} {preset.name.split(" ")[1]}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {preset.swatches.map((color, idx) => (
                        <span
                          key={idx}
                          className="w-2.5 h-2.5 rounded-full border border-black/10"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-muted line-clamp-2 leading-relaxed">{preset.descriptionAr}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Expanded Fine-Tuning Controls */}
        {showAdvancedStyle && (
          <div className="pt-4 border-t border-line space-y-5 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-medium text-ink mb-1.5">تقنية التحبير والخطوط (Signature Inking)</label>
                <select
                  value={currentAdv.signatureInking}
                  onChange={(e) =>
                    handleUpdateAdvStyle((prev) => ({
                      ...prev,
                      signatureInking: e.target.value as AdvancedStyleConfig["signatureInking"],
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-paper border border-line rounded-md text-ink text-xs focus:outline-none focus:border-accent"
                >
                  <option value="razor-sharp-pen">قلم مانهوا رقمي فائق الحدة والنقاء (Razor-Sharp Pen)</option>
                  <option value="heavy-brush-action">ريشة أكشن ثقيلة بلمسات جافة قتالية (Heavy Action Brush)</option>
                  <option value="delicate-fine-webtoon">خط فيكتور ناعم رقيق 0.3mm (Delicate Webtoon)</option>
                  <option value="dark-noir-hatching">تحبير نوار داكن وتظليل متقاطع كثيف (Dark Noir Hatching)</option>
                </select>
                <p className="text-[11px] text-muted mt-1">يحدد صلابة الخطوط الخارجية وعمق التحديد الحركي للشخصيات.</p>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1.5">عمق تظليل السيل شيدينغ (Cel Shading Depth)</label>
                <select
                  value={currentAdv.celShadingDepth}
                  onChange={(e) =>
                    handleUpdateAdvStyle((prev) => ({
                      ...prev,
                      celShadingDepth: e.target.value as AdvancedStyleConfig["celShadingDepth"],
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-paper border border-line rounded-md text-ink text-xs focus:outline-none focus:border-accent"
                >
                  <option value="dynamic-2step-crisp">تظليل سيل ثنائي حاد وفاصل قاطع (Crisp 2-Tone Manhwa)</option>
                  <option value="soft-painterly-gradient">تظليل هجين تدرجي ناعم وإضاءة ناعمة (Painterly Hybrid)</option>
                  <option value="high-contrast-chiaroscuro">تباين قاطع وظلال حالكة عميقة (Chiaroscuro Drama)</option>
                  <option value="anime-clean-flat">تظليل أنمي استوديو مسطح نقي (Clean Anime Flat)</option>
                </select>
                <p className="text-[11px] text-muted mt-1">يضمن تناسق الظلال وتباين الملامح مع هالة الضوء المحيطي.</p>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1.5">التدريج اللوني والإضاءة (Lighting Grading)</label>
                <select
                  value={currentAdv.lightingGrading}
                  onChange={(e) =>
                    handleUpdateAdvStyle((prev) => ({
                      ...prev,
                      lightingGrading: e.target.value as AdvancedStyleConfig["lightingGrading"],
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-paper border border-line rounded-md text-ink text-xs focus:outline-none focus:border-accent"
                >
                  <option value="cinematic-volumetric">إضاءة سينمائية حجمية وأشعة غبار (Volumetric God-Rays)</option>
                  <option value="neon-cyber-glow">توهج طاقة نيون وأطياف بيولوجية (Neon Aether Glow)</option>
                  <option value="golden-hour-warm">شمس ذهبية مائلة ودفء أرجواني (Golden Hour Warm)</option>
                  <option value="ash-bleached-grim">رماد مبيض وأجواء غائمة شديدة البرودة (Ash-Bleached Grim)</option>
                  <option value="dramatic-rim-lighting">إضاءة حافة قاطعة وعالية الشدة (Intense Rim Lighting)</option>
                </select>
                <p className="text-[11px] text-muted mt-1">يتحكم في توهج الهالة الحركية والعمق البصري للإطار.</p>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1.5">دقة المعمار والبيئة (Architectural Fidelity)</label>
                <select
                  value={currentAdv.architecturalFidelity}
                  onChange={(e) =>
                    handleUpdateAdvStyle((prev) => ({
                      ...prev,
                      architecturalFidelity: e.target.value as AdvancedStyleConfig["architecturalFidelity"],
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-paper border border-line rounded-md text-ink text-xs focus:outline-none focus:border-accent"
                >
                  <option value="detailed-gothic-manhwa">معمار قوطي مانهوا تفصيلي وأقواس حجرية (Gothic Manhwa)</option>
                  <option value="futuristic-laboratory">مختبر كيميائي علمي وأنابيب نحاسية وأجهزة قياس (Scientific Lab)</option>
                  <option value="historical-oriental-citadel">حصن وقلاع تاريخية وأسقف قرميدية (Historical Citadel)</option>
                  <option value="bustling-urban-streets">أزقة حجرية متعددة الطبقات وفوانيس (Urban Streetscape)</option>
                </select>
                <p className="text-[11px] text-muted mt-1">يحدد النمط المعماري للأبنية والجسور والخلفيات.</p>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1.5">دقة خياطة وتآكل الأزياء (Costume Adherence)</label>
                <select
                  value={currentAdv.costumeAdherence}
                  onChange={(e) =>
                    handleUpdateAdvStyle((prev) => ({
                      ...prev,
                      costumeAdherence: e.target.value as AdvancedStyleConfig["costumeAdherence"],
                    }))
                  }
                  className="w-full px-2.5 py-2 bg-paper border border-line rounded-md text-ink text-xs focus:outline-none focus:border-accent"
                >
                  <option value="strict-pattern-fidelity">تطابق صارم مع تصميم ورقة الشخصية وتفاصيل الخياطة</option>
                  <option value="weathered-fabric-texture">ملامس أقمشة واقعية وتآكل قتالي تكتيكي</option>
                  <option value="ceremonial-layered-folds">أردية تشريفية وانسياب قماشي متعدد الطبقات</option>
                  <option value="tactical-combat-gear">تجهيزات تكتيكية وأحزمة ومفاصل معززة</option>
                </select>
                <p className="text-[11px] text-muted mt-1">يمنع التناقض في ألوان وتفاصيل ملابس الأبطال.</p>
              </div>

              <div className="flex flex-col justify-between p-3 bg-paper border border-line rounded-md">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">فلتر منع تشوهات الـ AI</span>
                    <input
                      type="checkbox"
                      checked={currentAdv.antiAiArtifactFilter !== false}
                      onChange={(e) =>
                        handleUpdateAdvStyle((prev) => ({
                          ...prev,
                          antiAiArtifactFilter: e.target.checked,
                        }))
                      }
                      className="accent-accent w-4 h-4 cursor-pointer"
                    />
                  </div>
                  <p className="text-[11px] text-muted mt-1.5 leading-relaxed">
                    يحظر الوجوه الشمعية البلاستيكية، تشوهات الأصابع، الوجوه المكررة للمارة، ومظهر الـ AI الرخيص في جميع اللوحات الموَلّدة.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 font-medium mt-2">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>تأمين الهوية البصرية الصارمة مفعل</span>
                </span>
              </div>
            </div>
          </div>
        )}
      </section>
      )}
    </div>
  );
}
