import { ArrowLeft, CheckCircle2, Link2, Loader2, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { analyzeProjectLinks } from "../lib/projectLinker";
import type { StudioProject, StudioTab } from "../types/studio";

interface OrchestrationAdvice {
  diagnosisSummary: string;
  prioritizedActions: string[];
  suggestedChapterFixes: string[];
  continuityAdvice: string[];
  exportReadinessNote: string;
}

interface OrchestrationResponse {
  updatedProject: StudioProject;
  repair: {
    linkedCharactersCount: number;
    linkedOutfitsCount: number;
    linkedEnvironmentsCount: number;
    fixedContinuityCount: number;
    totalFixes: number;
    notesAr: string[];
  };
  orchestration: OrchestrationAdvice;
  llmUsed: boolean;
  providerUsed: string | null;
  modelUsed: string | null;
  failoverUsed?: boolean;
  failoverFrom?: string;
}

interface ProjectOrchestratorCardProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNavigateTab: (tab: StudioTab) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  onQuotaRefresh?: () => void;
  compact?: boolean;
}

export function ProjectOrchestratorCard({
  project,
  onUpdateProject,
  onNavigateTab,
  onNotify,
  onQuotaRefresh,
  compact = false,
}: ProjectOrchestratorCardProps) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<OrchestrationResponse | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(!compact);

  const report = useMemo(() => analyzeProjectLinks(project), [project]);

  const handleRunOrchestrate = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/studio/orchestrate-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          providerId: project.selectedTextProviderId || "gemini-server",
          modelOverride: project.selectedTextModel || undefined,
        }),
      });
      const json = (await res.json()) as OrchestrationResponse & { error?: string };
      if (!res.ok || !json.updatedProject) {
        onNotify(json.error || "تعذّر تشغيل الربط والتنسيق الذكي.", true);
        return;
      }

      onUpdateProject(() => json.updatedProject);
      setResult(json);
      setDetailsOpen(true);
      onQuotaRefresh?.();

      const fixNote =
        json.repair.totalFixes > 0
          ? `أُصلح ${json.repair.totalFixes} ربط داخل المشروع.`
          : "جميع الروابط الأساسية متسقة.";
      const modeNote = json.llmUsed
        ? `تم التشخيص عبر ${json.modelUsed || json.providerUsed}${json.failoverUsed ? ` (تحويل تلقائي من ${json.failoverFrom})` : ""}.`
        : "تم تطبيق الربط البنيوي المحلي بنجاح.";
      onNotify(`${fixNote} ${modeNote}`);
    } catch {
      onNotify("تعذّر الاتصال بخادم التنسيق الذكي.", true);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className={`bg-sheet border border-line rounded-xl ${compact ? "px-4 py-3 space-y-3" : "p-5 space-y-4"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link2 className="w-4 h-4 text-accent shrink-0" />
            <h2 className={`${compact ? "text-xs" : "text-base"} font-bold text-ink`}>
              الربط والتنسيق الذكي للمشروع
            </h2>
            <span
              dir="ltr"
              className="text-xs font-mono tabular-nums font-semibold text-accent"
            >
              {report.readinessPercent}%
            </span>
            {compact && (
              <span className="text-[11px] text-muted tabular-nums">
                · {report.linkedPanels}/{report.totalPanels} لوحة مرتبطة
                {report.missingCharacterRefs > 0 ? ` · ${report.missingCharacterRefs} شخصية بلا مرجع` : ""}
              </span>
            )}
          </div>
          {!compact && (
            <p className="text-xs text-muted leading-relaxed">
              يفحص المشروع بالكامل، يحدد الشخصيات والأزياء والمواقع والربط الانتقالي بين كل لوحة والتي تليها،
              ويُرتّب أولويات التحسين تلقائياً عبر نموذج النص المتاح مع احترام الحصص اليومية.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {compact && (
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              className="px-2.5 py-1.5 text-xs text-muted hover:text-ink border border-line rounded-md hover:bg-subtle cursor-pointer whitespace-nowrap"
            >
              {detailsOpen ? "إخفاء التفاصيل" : "عرض التفاصيل"}
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void handleRunOrchestrate()}
            className={`inline-flex items-center gap-1.5 ${
              compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-xs"
            } font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0`}
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{running ? "جارٍ الربط..." : compact ? "ربط وتنسيق الآن" : "ربط وتحديد وتنسيق المشروع الآن"}</span>
          </button>
        </div>
      </div>

      {/* Live link health summary */}
      {detailsOpen && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs pt-1">
          <div className="p-2.5 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">لوحات مرتبطة بالكامل</p>
            <p dir="ltr" className="font-bold text-ink tabular-nums text-right mt-0.5">
              {report.linkedPanels} / {report.totalPanels}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">نقص ربط انتقالي</p>
            <p dir="ltr" className="font-bold text-ink tabular-nums text-right mt-0.5">
              {report.missingContinuityCount}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">شخصيات بلا مرجع</p>
            <p dir="ltr" className="font-bold text-ink tabular-nums text-right mt-0.5">
              {report.missingCharacterRefs}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">مواقع بلا مرجع</p>
            <p dir="ltr" className="font-bold text-ink tabular-nums text-right mt-0.5">
              {report.missingEnvironmentRefs}
            </p>
          </div>
        </div>
      )}

      {/* Actionable gaps */}
      {detailsOpen && report.gaps.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-muted">الفجوات المرصودة حالياً:</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {report.gaps.slice(0, 4).map((gap) => (
              <button
                key={gap.id}
                type="button"
                onClick={() => onNavigateTab(gap.targetTab)}
                className="text-right p-2.5 rounded-lg bg-paper border border-line hover:border-line-strong transition-colors cursor-pointer flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">{gap.titleAr}</p>
                  <p className="text-[11px] text-muted mt-0.5 leading-snug">{gap.detailAr}</p>
                </div>
                <ArrowLeft className="w-3.5 h-3.5 text-muted shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Orchestration Result Report */}
      {result && (
        <div className="p-4 rounded-lg bg-paper border border-line-strong space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>تم التحديث والتشخيص</span>
            </span>
            <span className="text-[11px] text-muted">
              {result.llmUsed ? (
                <>
                  النموذج:{" "}
                  <span dir="ltr" className="font-mono text-ink">
                    {result.modelUsed || result.providerUsed}
                  </span>
                  {result.failoverUsed && result.failoverFrom && (
                    <span className="text-amber-700 dark:text-amber-400 mr-2">
                      (تحويل تلقائي من {result.failoverFrom})
                    </span>
                  )}
                </>
              ) : (
                "تحليل وربط بنيوي محلي (أضف مفتاح نص لتفعيل التوصيات الأعمق)"
              )}
            </span>
          </div>

          <p className="text-xs text-ink leading-relaxed font-medium">
            {result.orchestration.diagnosisSummary}
          </p>

          {result.repair.notesAr.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              {result.repair.notesAr.map((n, i) => (
                <span key={i}>• {n}</span>
              ))}
            </div>
          )}

          {result.orchestration.prioritizedActions.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="text-[11px] font-semibold text-muted">الخطوات ذات الأولوية:</p>
              <ul className="space-y-1 text-xs text-ink">
                {result.orchestration.prioritizedActions.slice(0, 4).map((act, i) => (
                  <li key={i} className="leading-snug">
                    {i + 1}. {act}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.orchestration.exportReadinessNote && (
            <p className="text-[11px] text-muted pt-2 border-t border-line">
              جاهزية التصدير: <span className="text-ink">{result.orchestration.exportReadinessNote}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
