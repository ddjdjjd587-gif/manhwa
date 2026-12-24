import {
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { StudioProject, StudioTab } from "../types/studio";
import { ProjectOrchestratorCard } from "./ProjectOrchestratorCard";
import { QuotaPanel } from "./QuotaPanel";

interface AutoStep {
  key: string;
  label: string;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  detail?: string;
}

interface AutoChapterResult {
  chapterNumber: number;
  title: string;
  status: "pending" | "running" | "done" | "failed" | "cancelled";
  panelsCount: number;
  imagesCount: number;
  issuesCount: number;
  error?: string;
}

interface AutoJob {
  jobId: string;
  source?: string;
  projectId: string;
  projectTitle: string;
  chapterNumber: number;
  chapterTitle: string;
  totalChapters: number;
  completedChapters: number;
  chapterResults: AutoChapterResult[];
  cancelRequested?: boolean;
  targetPanelCount: number;
  status: "running" | "completed" | "failed" | "cancelled";
  currentStep: string;
  steps: AutoStep[];
  summary?: string;
  error?: string;
  errors?: string[];
  includeImages?: boolean;
  startedAt: string;
  finishedAt?: string;
}

interface TelegramConfigSummary {
  telegram: {
    configured: boolean;
    webhookSecretConfigured: boolean;
    allowedChatsCount: number;
    webhookUrl: string;
    bot: { id: number; username?: string; first_name?: string } | null;
    webhookInfo: { url?: string; last_error_message?: string } | null;
    error?: string;
  };
}

interface AutomationViewProps {
  projects: StudioProject[];
  activeProject: StudioProject;
  onSelectProject: (id: string) => void;
  onCreateProject: (title: string) => void;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onOpenProviders: () => void;
  onRefreshProjectsFromServer: () => Promise<void>;
  onNavigateTab: (tab: StudioTab) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AutomationView({
  projects,
  activeProject,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onOpenProviders,
  onRefreshProjectsFromServer,
  onNavigateTab,
  onNotify,
}: AutomationViewProps) {
  const [quotaRefreshKey, setQuotaRefreshKey] = useState(0);
  const [subTab, setSubTab] = useState<"studio-auto" | "telegram">("studio-auto");
  const [selectedProjId, setSelectedProjId] = useState(activeProject.id);
  const targetProj = projects.find((p) => p.id === selectedProjId) || activeProject;

  const [showNewProjBox, setShowNewProjBox] = useState(false);
  const [newProjName, setNewProjName] = useState("");

  const [chapterCount, setChapterCount] = useState(3);
  const [batchMode, setBatchMode] = useState<"append-next" | "from-chapter">("append-next");
  const [startChapterNum, setStartChapterNum] = useState(1);
  const [goalHint, setGoalHint] = useState("");
  const [targetPanelCount, setTargetPanelCount] = useState(13);

  const [includeAudit, setIncludeAudit] = useState(true);
  const [includeBibleExtract, setIncludeBibleExtract] = useState(true);
  const [includeImages, setIncludeImages] = useState(false);

  const [activeJob, setActiveJob] = useState<AutoJob | null>(null);
  const [recentJobs, setRecentJobs] = useState<AutoJob[]>([]);
  const [launching, setLaunching] = useState(false);

  const [tgConfig, setTgConfig] = useState<TelegramConfigSummary["telegram"] | null>(null);
  const [loadingTg, setLoadingTg] = useState(false);
  const [settingWebhook, setSettingWebhook] = useState(false);

  useEffect(() => {
    setSelectedProjId(activeProject.id);
  }, [activeProject.id]);

  const loadJobsAndTelegram = async () => {
    setLoadingTg(true);
    try {
      const [jobsRes, cfgRes] = await Promise.all([
        fetch("/api/studio/auto-jobs"),
        fetch("/api/automation/config"),
      ]);
      if (jobsRes.ok) {
        const jData = (await jobsRes.json()) as { jobs?: AutoJob[] };
        if (Array.isArray(jData.jobs)) {
          setRecentJobs(jData.jobs);
          const running = jData.jobs.find((j) => j.status === "running");
          if (running) setActiveJob(running);
        }
      }
      if (cfgRes.ok) {
        const cData = (await cfgRes.json()) as TelegramConfigSummary;
        setTgConfig(cData.telegram);
      }
    } catch {
      // ignore transient fetch errors
    } finally {
      setLoadingTg(false);
    }
  };

  useEffect(() => {
    void loadJobsAndTelegram();
  }, []);

  useEffect(() => {
    if (!activeJob || activeJob.status !== "running") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/studio/auto-jobs/${encodeURIComponent(activeJob.jobId)}`);
        if (!res.ok) return;
        const json = (await res.json()) as { job?: AutoJob };
        if (!json.job) return;
        setActiveJob(json.job);
        await onRefreshProjectsFromServer();
        if (json.job.status !== "running") {
          window.clearInterval(timer);
          if (json.job.status === "completed") {
            onNotify(json.job.summary || "اكتمل التشغيل الآلي بنجاح.");
          } else if (json.job.status === "cancelled") {
            onNotify(json.job.summary || "أُوقف التشغيل التلقائي وحُفظ ما تم إنجازه.");
          } else {
            onNotify(json.job.error || "تعذّر إكمال التشغيل التلقائي.", true);
          }
          void loadJobsAndTelegram();
        }
      } catch {
        // ignore poll glitch
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [activeJob, onNotify, onRefreshProjectsFromServer]);

  const handleQuickCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    onCreateProject(newProjName.trim());
    setNewProjName("");
    setShowNewProjBox(false);
  };

  const handleLaunchBatch = async () => {
    setLaunching(true);
    try {
      const payload = {
        projectId: targetProj.id,
        chapterCount,
        batchMode,
        chapterNumber: batchMode === "from-chapter" ? startChapterNum : undefined,
        goalHint: goalHint.trim() || undefined,
        targetPanelCount,
        includeAudit,
        includeBibleExtract,
        includeImages,
      };
      const res = await fetch("/api/studio/auto-pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { job?: AutoJob; error?: string };
      if (!res.ok || !json.job) {
        onNotify(json.error || "تعذر بدء التشغيل التلقائي.", true);
        return;
      }
      setActiveJob(json.job);
      onSelectProject(targetProj.id);
      onNotify(`بدأ العمل التلقائي على ${chapterCount} فصول لمشروع «${targetProj.title}».`);
    } catch {
      onNotify("تعذر الاتصال بالخادم.", true);
    } finally {
      setLaunching(false);
    }
  };

  const handleCancelBatch = async () => {
    if (!activeJob || activeJob.status !== "running") return;
    try {
      const res = await fetch(`/api/studio/auto-jobs/${encodeURIComponent(activeJob.jobId)}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        const json = (await res.json()) as { job?: AutoJob };
        if (json.job) setActiveJob(json.job);
        onNotify("سيتم إيقاف الدفعة فور انتهاء الفصل الحالي مع حفظ كل ما أُنجز.");
      }
    } catch {
      onNotify("تعذر إرسال طلب الإيقاف.", true);
    }
  };

  const handleActivateTelegramWebhook = async () => {
    setSettingWebhook(true);
    try {
      const res = await fetch("/api/telegram/setup-webhook", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذر تفعيل Webhook.", true);
        return;
      }
      await loadJobsAndTelegram();
      onNotify("تم تفعيل بوت تلجرام بنجاح.");
    } catch {
      onNotify("تعذر الاتصال بالخادم.", true);
    } finally {
      setSettingWebhook(false);
    }
  };

  const nextStartPreview =
    batchMode === "append-next"
      ? (targetProj.chapters.length > 0
          ? Math.max(...targetProj.chapters.map((c) => c.number))
          : 0) + 1
      : startChapterNum;

  const endChapterPreview = nextStartPreview + chapterCount - 1;

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">قسم الأتمتة</h1>
          <p className="text-sm text-muted mt-1">
            اختر أي عمل وكم فصلًا تريد إنتاجه، وسينفّذ الاستوديو التخطيط والكتابة والتدقيق وتحديث الموسوعة واللوحات تلقائيًا فصلًا بعد فصل.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab("studio-auto")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "studio-auto"
                ? "bg-sheet text-ink shadow-sm"
                : "text-muted hover:text-ink"
            }`}
          >
            إنتاج الفصول تلقائيًا
          </button>
          <button
            type="button"
            onClick={() => setSubTab("telegram")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "telegram"
                ? "bg-sheet text-ink shadow-sm"
                : "text-muted hover:text-ink"
            }`}
          >
            <Bot className="w-3.5 h-3.5 text-accent" />
            <span>بوت تلجرام</span>
          </button>
        </div>
      </div>

      {subTab === "studio-auto" && (
        <div className="space-y-6">
          {/* Smart LLM Orchestrator & Auto-Linker */}
          <ProjectOrchestratorCard
            project={targetProj}
            onUpdateProject={onUpdateProject}
            onNavigateTab={onNavigateTab}
            onNotify={onNotify}
            onQuotaRefresh={() => setQuotaRefreshKey((k) => k + 1)}
          />

          {/* Per-Model Quotas & Identity-Locked Failover */}
          <QuotaPanel
            refreshSignal={quotaRefreshKey}
            onOpenProviders={onOpenProviders}
            onNotify={onNotify}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: SIMPLE BATCH BUILDER */}
          <div className="lg:col-span-5 bg-sheet border border-line rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink">١. اختر العمل</label>
                <button
                  type="button"
                  onClick={() => setShowNewProjBox((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>عمل جديد</span>
                </button>
              </div>

              <select
                value={targetProj.id}
                onChange={(e) => {
                  setSelectedProjId(e.target.value);
                  onSelectProject(e.target.value);
                }}
                className="w-full px-3 py-2.5 text-sm font-medium bg-paper border border-line rounded-lg text-ink"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.chapters.length} فصول حالية)
                  </option>
                ))}
              </select>

              {showNewProjBox && (
                <form onSubmit={handleQuickCreateProject} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="اكتب اسم العمل الجديد..."
                    className="flex-1 px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md cursor-pointer"
                  >
                    إنشاء
                  </button>
                </form>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-ink">٢. كم فصل ينعمل تلقائيًا؟</label>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 5, 10].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setChapterCount(num)}
                    className={`py-2 text-xs font-semibold rounded-md border cursor-pointer tabular-nums ${
                      chapterCount === num
                        ? "bg-accent text-white dark:text-slate-950 border-accent"
                        : "bg-paper border-line text-ink hover:bg-subtle"
                    }`}
                  >
                    {num === 1 ? "١ فصل" : `${num}`}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                <span className="text-muted">أو حدد عددًا يدويًا (١–١٢):</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={chapterCount}
                  onChange={(e) =>
                    setChapterCount(Math.min(12, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-20 px-2.5 py-1.5 text-xs text-center font-semibold bg-paper border border-line rounded text-ink tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-line">
              <label className="text-xs font-semibold text-ink">٣. من أي فصل يبدأ؟</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBatchMode("append-next")}
                  className={`px-3 py-2 text-xs font-medium rounded-md border text-right cursor-pointer ${
                    batchMode === "append-next"
                      ? "bg-subtle border-line-strong text-ink"
                      : "bg-paper border-line text-muted hover:text-ink"
                  }`}
                >
                  متابعة بعد آخر فصل
                </button>
                <button
                  type="button"
                  onClick={() => setBatchMode("from-chapter")}
                  className={`px-3 py-2 text-xs font-medium rounded-md border text-right cursor-pointer ${
                    batchMode === "from-chapter"
                      ? "bg-subtle border-line-strong text-ink"
                      : "bg-paper border-line text-muted hover:text-ink"
                  }`}
                >
                  تحديد رقم البداية
                </button>
              </div>

              {batchMode === "from-chapter" && (
                <div className="flex items-center justify-between gap-3 text-xs pt-1">
                  <span className="text-muted">ابدأ من الفصل رقم:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={startChapterNum}
                    onChange={(e) => setStartChapterNum(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 px-2.5 py-1.5 text-xs text-center bg-paper border border-line rounded text-ink tabular-nums"
                  />
                </div>
              )}

              <p className="text-[11px] text-accent font-medium tabular-nums">
                النطاق المحدد: {chapterCount === 1 ? `الفصل ${nextStartPreview}` : `من الفصل ${nextStartPreview} إلى الفصل ${endChapterPreview}`}
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-line">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-ink">٤. عدد اللوحات في كل فصل</label>
                <select
                  value={targetPanelCount}
                  onChange={(e) => setTargetPanelCount(Number(e.target.value) || 13)}
                  className="px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink tabular-nums"
                >
                  <option value={10}>١٠ لوحات</option>
                  <option value={13}>١٣ لوحة (معياري)</option>
                  <option value={16}>١٦ لوحة</option>
                  <option value={20}>٢٠ لوحة</option>
                </select>
              </div>

              <input
                type="text"
                value={goalHint}
                onChange={(e) => setGoalHint(e.target.value)}
                placeholder="ملاحظة أو توجه عام للفصول القادمة (اختياري)..."
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />

              <div className="space-y-2 pt-1 text-xs text-ink">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAudit}
                    onChange={(e) => setIncludeAudit(e.target.checked)}
                  />
                  <span>تدقيق الاستمرارية والمحظورات تلقائيًا بعد كل فصل</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBibleExtract}
                    onChange={(e) => setIncludeBibleExtract(e.target.checked)}
                  />
                  <span>استخراج الشخصيات والمواقع الجديدة للموسوعة تلقائيًا</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeImages}
                    onChange={(e) => setIncludeImages(e.target.checked)}
                  />
                  <span>توليد الصور المرجعية وصور اللوحات تلقائيًا</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={launching || activeJob?.status === "running"}
              onClick={handleLaunchBatch}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold bg-accent text-white dark:text-slate-950 rounded-lg hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {launching || activeJob?.status === "running" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {activeJob?.status === "running"
                  ? "جاري تنفيذ الدفعة..."
                  : `ابدأ العمل على ${chapterCount === 1 ? "فصل ١" : `${chapterCount} فصول`} تلقائيًا`}
              </span>
            </button>
            <p className="text-[11px] text-muted leading-relaxed flex items-start gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                عند نفاد حصة أي نموذج نصي أو صور أثناء الدفعة، يتحوّل الاستوديو تلقائياً للمزود التالي مع تثبيت مراجع الشخصيات والأزياء والـ seed.
              </span>
            </p>
          </div>

          {/* RIGHT: LIVE PROGRESS & COMPLETED CHAPTERS */}
          <div className="lg:col-span-7 space-y-5">
            {activeJob ? (
              <div className="bg-sheet border border-line-strong rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <div>
                    <p className="text-xs text-muted tabular-nums">
                      {activeJob.projectTitle} · أُنجز {activeJob.completedChapters} من {activeJob.totalChapters} فصول
                    </p>
                    <h2 className="text-base font-bold text-ink mt-0.5">{activeJob.currentStep}</h2>
                  </div>
                  {activeJob.status === "running" && (
                    <button
                      type="button"
                      onClick={handleCancelBatch}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      <span>إيقاف الدفعة</span>
                    </button>
                  )}
                </div>

                <div className="w-full h-2 bg-paper rounded-full overflow-hidden border border-line">
                  <div
                    className="h-full bg-accent transition-all duration-300"
                    style={{
                      width: `${Math.max(
                        6,
                        Math.round((activeJob.completedChapters / Math.max(1, activeJob.totalChapters)) * 100),
                      )}%`,
                    }}
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-2">
                  {activeJob.steps.map((st) => (
                    <div
                      key={st.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-line bg-paper text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {st.status === "running" ? (
                          <Loader2 className="w-3.5 h-3.5 text-accent animate-spin shrink-0" />
                        ) : st.status === "done" ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : st.status === "failed" ? (
                          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-line-strong shrink-0" />
                        )}
                        <span className={`truncate ${st.status === "skipped" ? "text-muted line-through" : "text-ink"}`}>
                          {st.label}
                        </span>
                      </div>
                      {st.detail && (
                        <span className="text-[11px] text-muted shrink-0 tabular-nums">{st.detail}</span>
                      )}
                    </div>
                  ))}
                </div>

                {activeJob.chapterResults.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-line">
                    <h3 className="text-xs font-semibold text-muted">سجل فصول هذه الدفعة</h3>
                    <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                      {activeJob.chapterResults.map((chRes) => (
                        <div
                          key={chRes.chapterNumber}
                          className="px-3 py-2.5 bg-paper/60 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            {chRes.status === "running" ? (
                              <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
                            ) : chRes.status === "done" ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : chRes.status === "failed" ? (
                              <XCircle className="w-3.5 h-3.5 text-red-600" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-line-strong" />
                            )}
                            <span className="font-semibold text-ink tabular-nums">
                              الفصل {chRes.chapterNumber}: {chRes.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-muted tabular-nums">
                            <span>{chRes.panelsCount} لوحة</span>
                            <span>·</span>
                            <span>{chRes.issuesCount} ملاحظات تدقيق</span>
                            {chRes.status === "done" && (
                              <button
                                type="button"
                                onClick={() => onNavigateTab("workspace")}
                                className="text-accent font-medium hover:underline cursor-pointer"
                              >
                                فتح
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeJob.errors && activeJob.errors.length > 0 && (
                  <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-1.5">
                    <p className="text-xs font-semibold text-amber-400">
                      تنبيهات وأخطاء مسجّلة ({activeJob.errors.length})
                    </p>
                    <ul className="space-y-1 text-[11px] text-amber-200/90 max-h-32 overflow-y-auto pr-1">
                      {activeJob.errors.slice(0, 10).map((errText, idx) => (
                        <li key={idx}>• {errText}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeJob.status === "completed" && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigateTab("workspace")}
                      className="px-3.5 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                    >
                      الانتقال للفصول واللوحات
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab("reader")}
                      className="px-3.5 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
                    >
                      عرض في القارئ
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-sheet border border-line rounded-xl p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-ink">جاهز للتشغيل الآلي الكامل</p>
                <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
                  اختر العمل وعدد الفصول من القائمة الجانبية، وسيربط الاستوديو كل فصل بالملخص السابق والوقائع والموسوعة تلقائيًا مع تدقيق الأخطاء وتقسيم اللوحات.
                </p>
              </div>
            )}

            {recentJobs.length > 0 && (
              <div className="bg-sheet border border-line rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>سجل عمليات الأتمتة الأخيرة ({recentJobs.length})</span>
                  <button
                    type="button"
                    onClick={loadJobsAndTelegram}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>تحديث</span>
                  </button>
                </div>
                <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                  {recentJobs.slice(0, 6).map((j) => (
                    <div
                      key={j.jobId}
                      className="px-3 py-2 bg-paper/50 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-ink font-medium truncate tabular-nums">
                          {j.projectTitle} · {j.totalChapters > 1 ? `${j.completedChapters}/${j.totalChapters} فصول` : `الفصل ${j.chapterNumber}`}
                        </p>
                        <p className="text-[11px] text-muted truncate">
                          {j.summary || j.error || j.currentStep}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveJob(j)}
                        className="text-[11px] text-accent hover:underline shrink-0 cursor-pointer"
                      >
                        عرض
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {subTab === "telegram" && (
        <div className="max-w-3xl bg-sheet border border-line rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-accent" />
              <div>
                <h2 className="text-base font-bold text-ink">تشغيل الأتمتة من بوت تلجرام</h2>
                <p className="text-xs text-muted">
                  أضف توكن البوت في Settings → Secrets للتحكم في مشاريعك وإنتاج دفعات الفصول من هاتفك.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loadingTg}
              onClick={loadJobsAndTelegram}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-line rounded hover:bg-subtle cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTg ? "animate-spin" : ""}`} />
              <span>فحص الاتصال</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 border border-line rounded-lg bg-paper flex items-center justify-between">
              <span className="font-mono-tabular text-muted">TELEGRAM_BOT_TOKEN</span>
              <span className={tgConfig?.configured ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-amber-700 dark:text-amber-400"}>
                {tgConfig?.configured
                  ? tgConfig.bot?.username
                    ? `متصل (@${tgConfig.bot.username})`
                    : "مهيأ"
                  : "غير مضاف"}
              </span>
            </div>
            <div className="p-3 border border-line rounded-lg bg-paper flex items-center justify-between">
              <span className="font-mono-tabular text-muted">TELEGRAM_ALLOWED_CHAT_IDS</span>
              <span className={tgConfig?.allowedChatsCount ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-muted"}>
                {tgConfig?.allowedChatsCount ? `${tgConfig.allowedChatsCount} حساب مقيد` : "أضف رقم حسابك"}
              </span>
            </div>
          </div>

          {tgConfig?.webhookInfo?.url && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              البوت مربوط حاليًا على: <span className="font-mono-tabular">{tgConfig.webhookInfo.url}</span>
            </p>
          )}
          {tgConfig?.error && (
            <p className="text-xs text-red-700 dark:text-red-400">{tgConfig.error}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-muted">اضغط التفعيل بعد إضافة التوكن ليبدأ البوت بالاستجابة مباشرة.</span>
            <button
              type="button"
              disabled={settingWebhook || !tgConfig?.configured}
              onClick={handleActivateTelegramWebhook}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {settingWebhook ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
              <span>تفعيل بوت تلجرام الآن</span>
            </button>
          </div>

          <div className="pt-4 border-t border-line space-y-2 text-xs">
            <h3 className="font-semibold text-ink">أوامر البوت المباشرة</h3>
            <div className="grid sm:grid-cols-2 gap-2 text-[11px] text-muted">
              <div><code className="text-ink font-mono-tabular">/projects</code> — عرض قائمة أعمالك</div>
              <div><code className="text-ink font-mono-tabular">/use 1</code> — اختيار العمل للعمل عليه</div>
              <div><code className="text-ink font-mono-tabular">/batch 3 13</code> — تأليف وتدقيق ٣ فصول جديدة</div>
              <div><code className="text-ink font-mono-tabular">/run 1 13</code> — تجهيز الفصل ١ (١٣ لوحة)</div>
              <div><code className="text-ink font-mono-tabular">/render 1 13</code> — تجهيز + رسم صور اللوحات</div>
              <div><code className="text-ink font-mono-tabular">/audit 1</code> — تدقيق الأخطاء والاستمرارية</div>
              <div><code className="text-ink font-mono-tabular">/status 1</code> — تقرير جاهزية الفصل</div>
              <div><code className="text-ink font-mono-tabular">/panel 3 1</code> — إرسال صورة لوحة معينة</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
