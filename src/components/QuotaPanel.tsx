import { ArrowLeftRight, Check, Clock, Loader2, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FailoverEventRecord, ProviderQuotaEntry } from "../lib/quotaFailover";

interface QuotaTotals {
  textRemaining: number;
  textLimit: number;
  imageRemaining: number;
  imageLimit: number;
  textUsedToday?: number;
  imageUsedToday?: number;
  liveTextRemaining?: number;
  liveTextLimit?: number;
  liveImageRemaining?: number;
  liveImageLimit?: number;
  readyTextProviders: number;
  readyImageProviders: number;
  exhaustedCount: number;
  liveProvidersCount?: number;
}

interface QuotaSnapshot {
  resetDate: string;
  entries: ProviderQuotaEntry[];
  totals: QuotaTotals;
  failoverEvents: FailoverEventRecord[];
}

interface QuotaPanelProps {
  compact?: boolean;
  onOpenProviders?: () => void;
  onOpenAutomation?: () => void;
  onNotify?: (msg: string, isError?: boolean) => void;
  refreshSignal?: number;
}

const STATUS_LABEL_AR: Record<ProviderQuotaEntry["status"], string> = {
  ready: "جاهز",
  low: "منخفض",
  exhausted: "مستنفد",
  cooldown: "توقف مؤقت",
  unconfigured: "غير مهيأ",
};

const STATUS_COLOR: Record<ProviderQuotaEntry["status"], string> = {
  ready: "text-emerald-700 dark:text-emerald-400",
  low: "text-amber-700 dark:text-amber-400",
  exhausted: "text-red-700 dark:text-red-400",
  cooldown: "text-amber-700 dark:text-amber-400",
  unconfigured: "text-muted",
};

const BAR_COLOR: Record<ProviderQuotaEntry["status"], string> = {
  ready: "bg-emerald-600 dark:bg-emerald-500",
  low: "bg-amber-600 dark:bg-amber-500",
  exhausted: "bg-red-600 dark:bg-red-500",
  cooldown: "bg-amber-600 dark:bg-amber-500",
  unconfigured: "bg-line-strong",
};

const SOURCE_LABEL_AR: Record<ProviderQuotaEntry["source"], string> = {
  live: "حيّ من المزود",
  estimated: "عدّاد فعلي",
  unlimited: "بلا حد سحابي",
};

const SOURCE_COLOR: Record<ProviderQuotaEntry["source"], string> = {
  live: "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
  estimated: "text-muted bg-subtle border-line-strong",
  unlimited: "text-sky-700 dark:text-sky-400 bg-sky-500/10 border-sky-500/25",
};

function formatCooldownRemaining(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return null;
  const totalSec = Math.ceil(diffMs / 1000);
  if (totalSec < 60) return `${totalSec}ث`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return s > 0 ? `${m}د ${s}ث` : `${m}د`;
}

function formatPrimaryMetric(entry: ProviderQuotaEntry): string {
  if (entry.source === "unlimited") return `بلا حد · نُفّذ ${entry.usedToday}`;
  if (entry.liveBalanceText) return entry.liveBalanceText;
  if (entry.source === "live" && typeof entry.liveRemainingRequests === "number" && typeof entry.liveLimitRequests === "number") {
    return `${entry.liveRemainingRequests} / ${entry.liveLimitRequests} حيّ`;
  }
  if (entry.customLimitSet) {
    return `${entry.remaining} / ${entry.dailyLimit} (سقفك)`;
  }
  return `نُفّذ ${entry.usedToday} اليوم`;
}

export function QuotaPanel({
  compact = false,
  onOpenProviders,
  onOpenAutomation,
  onNotify,
  refreshSignal = 0,
}: QuotaPanelProps) {
  const [snapshot, setSnapshot] = useState<QuotaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState("");
  const [showUnconfigured, setShowUnconfigured] = useState(false);

  const loadQuotas = useCallback(async (forceLive = false) => {
    if (forceLive) setRefreshingLive(true);
    else setLoading(true);
    try {
      const res = await fetch(forceLive ? "/api/quotas/refresh" : "/api/quotas", {
        method: forceLive ? "POST" : "GET",
      });
      if (res.ok) {
        const json = (await res.json()) as QuotaSnapshot;
        setSnapshot(json);
        if (forceLive) {
          onNotify?.("تم تحديث الأرصدة والحدود الحية من المزودين الداعمين.");
        }
      }
    } catch {
      if (forceLive) {
        onNotify?.("تعذّر تحديث الحدود الحية حالياً.", true);
      }
    } finally {
      setLoading(false);
      setRefreshingLive(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadQuotas(false);
  }, [loadQuotas, refreshSignal]);

  const handleResetUsed = async (providerId: string, labelAr: string) => {
    setSavingId(providerId);
    try {
      const res = await fetch(`/api/quotas/${encodeURIComponent(providerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetUsed: true }),
      });
      if (res.ok) {
        const json = (await res.json()) as QuotaSnapshot;
        setSnapshot(json);
        onNotify?.(`تم تصفير العدّاد المحلي وإنهاء التوقف المؤقت لـ «${labelAr}».`);
      }
    } catch {
      onNotify?.("تعذّر تحديث عدّاد الحصة.", true);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveLimit = async (providerId: string, labelAr: string) => {
    const parsed = Math.round(Number(limitDraft));
    if (!Number.isFinite(parsed) || parsed < 1) {
      onNotify?.("أدخل حداً يومياً صالحاً أكبر من صفر.", true);
      return;
    }
    setSavingId(providerId);
    try {
      const res = await fetch(`/api/quotas/${encodeURIComponent(providerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dailyLimit: parsed }),
      });
      if (res.ok) {
        const json = (await res.json()) as QuotaSnapshot;
        setSnapshot(json);
        setEditingId(null);
        onNotify?.(`تم تحديث السقف التقديري لـ «${labelAr}» إلى ${parsed}.`);
      }
    } catch {
      onNotify?.("تعذّر حفظ السقف اليومي.", true);
    } finally {
      setSavingId(null);
    }
  };

  if (loading && !snapshot) {
    return (
      <div className="bg-sheet border border-line rounded-xl p-4 flex items-center gap-2 text-xs text-muted">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>جارٍ تحميل حصص النماذج...</span>
      </div>
    );
  }

  if (!snapshot) return null;

  const { totals, entries, failoverEvents, resetDate } = snapshot;
  const liveCount = totals.liveProvidersCount ?? entries.filter((e) => e.configured && e.source === "live").length;

  const textUsedToday = totals.textUsedToday ?? entries.filter((e) => e.configured && e.kind === "text").reduce((s, e) => s + e.usedToday, 0);
  const imageUsedToday = totals.imageUsedToday ?? entries.filter((e) => e.configured && e.kind === "image").reduce((s, e) => s + e.usedToday, 0);

  // Compact horizontal bar for OverviewView
  if (compact) {
    const configuredText = entries.filter((e) => e.kind === "text" && e.configured);
    const configuredImage = entries.filter((e) => e.kind === "image" && e.configured);
    return (
      <section className="bg-sheet border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-ink">الاستهلاك الفعلي والحصص الحيّة</span>
            <span className="text-muted">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>قفل صارم للمراجع عند التحويل</span>
            </span>
            <span className="text-muted">·</span>
            <span className="text-[11px] text-muted">
              {liveCount > 0 ? `${liveCount} مزود بقراءة حيّة` : "عدّاد تنفيذ فعلي (المزودات التي لا ترسل رصيدًا تُقاس بالاستخدام + 429)"}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              disabled={refreshingLive}
              onClick={() => void loadQuotas(true)}
              className="text-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="فحص الأرصدة الحية"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshingLive ? "animate-spin" : ""}`} />
            </button>
            {onOpenProviders && (
              <button
                type="button"
                onClick={onOpenProviders}
                className="text-accent hover:underline font-medium cursor-pointer"
              >
                المزودات
              </button>
            )}
            {onOpenAutomation && (
              <button
                type="button"
                onClick={onOpenAutomation}
                className="text-ink hover:underline font-medium cursor-pointer"
              >
                إدارة الحصص الكاملة ←
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">طلبات النص اليوم (فعلي)</p>
            <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
              {textUsedToday} <span className="text-xs font-normal text-muted">طلب</span>
            </p>
          </div>
          <div className="p-3 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">الصور المولّدة اليوم (فعلي)</p>
            <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
              {imageUsedToday} <span className="text-xs font-normal text-muted">صورة</span>
            </p>
          </div>
          <div className="p-3 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">مزودات جاهزة (نص / صور)</p>
            <p dir="ltr" className="text-lg font-bold text-ink tabular-nums text-right mt-0.5">
              {totals.readyTextProviders} <span className="text-xs font-normal text-muted">/</span> {totals.readyImageProviders}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-paper border border-line">
            <p className="text-[11px] text-muted">قراءة حيّة · تحويلات</p>
            <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
              {liveCount} حيّ · {failoverEvents.length} تحويل
              {totals.exhaustedCount > 0 && (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400 mr-2">
                  ({totals.exhaustedCount} متوقف)
                </span>
              )}
            </p>
          </div>
        </div>

        {(configuredText.length > 0 || configuredImage.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-muted pt-1.5 border-t border-line">
            {[...configuredText.slice(0, 2), ...configuredImage.slice(0, 2)].map((e) => (
              <span key={e.providerId} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-ink font-medium">{e.labelAr}</span>
                <span dir="ltr" className={`font-mono tabular-nums font-semibold ${STATUS_COLOR[e.status]}`}>
                  {formatPrimaryMetric(e)}
                </span>
                <span className="text-[10px] text-muted">
                  ({e.source === "live" ? "حيّ" : e.source === "unlimited" ? "محلي" : e.customLimitSet ? "سقفك" : "فعلي"})
                </span>
              </span>
            ))}
            <span className="mr-auto text-[11px] text-muted whitespace-nowrap">
              اليوم · <span dir="ltr" className="font-mono">{resetDate}</span>
            </span>
          </div>
        )}
      </section>
    );
  }

  // Full interactive panel for AutomationView
  const renderGroup = (kind: "text" | "image", titleAr: string) => {
    const groupAll = entries.filter((e) => e.kind === kind);
    const items = showUnconfigured ? groupAll : groupAll.filter((e) => e.configured);
    const listToShow = items.length > 0 ? items : groupAll;

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-ink">{titleAr}</h3>
          <span className="text-[11px] text-muted tabular-nums">
            {groupAll.filter((e) => e.configured).length} مهيأ من {groupAll.length}
          </span>
        </div>
        <div className="space-y-2">
          {listToShow.map((entry) => {
            const isEditing = editingId === entry.providerId;
            const remainingPct = Math.max(0, Math.min(100, 100 - entry.percentUsed));
            const cooldownText = formatCooldownRemaining(entry.cooldownUntil);
            const canReset = entry.usedToday > 0 || Boolean(cooldownText);
            return (
              <div
                key={entry.providerId}
                className="p-3 rounded-lg bg-paper border border-line space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-ink">{entry.labelAr}</span>
                      <span className={`text-[11px] font-medium ${STATUS_COLOR[entry.status]}`}>
                        {STATUS_LABEL_AR[entry.status]}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${SOURCE_COLOR[entry.source]}`}
                      >
                        {entry.source === "estimated" && entry.customLimitSet
                          ? "سقف مخصص"
                          : SOURCE_LABEL_AR[entry.source]}
                      </span>
                      {entry.kind === "image" && (
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                            entry.supportsImageRefs
                              ? "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
                              : "text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25"
                          }`}
                        >
                          {entry.supportsImageRefs ? "يدعم صور المراجع" : "نص فقط"}
                        </span>
                      )}
                    </div>
                    <p dir="ltr" className="text-[11px] font-mono text-muted truncate text-right">
                      {entry.model}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          dir="ltr"
                          value={limitDraft}
                          onChange={(e) => setLimitDraft(e.target.value)}
                          className="w-20 px-2 py-1 text-xs font-mono bg-sheet border border-line-strong rounded text-ink"
                          aria-label={`السقف اليومي الاختياري لـ ${entry.labelAr}`}
                        />
                        <button
                          type="button"
                          disabled={savingId === entry.providerId}
                          onClick={() => void handleSaveLimit(entry.providerId, entry.labelAr)}
                          className="p-1 text-emerald-700 dark:text-emerald-400 hover:bg-subtle rounded cursor-pointer"
                          title="حفظ السقف الشخصي"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (entry.source === "unlimited") return;
                          setEditingId(entry.providerId);
                          setLimitDraft(String(entry.dailyLimit));
                        }}
                        className="text-xs font-mono tabular-nums font-semibold text-ink hover:text-accent cursor-pointer"
                        dir="ltr"
                        title={
                          entry.source === "live"
                            ? "رقم مقروء مباشرة من المزود"
                            : entry.source === "unlimited"
                              ? "بلا حد سحابي"
                              : "عدّاد تنفيذ فعلي — انقر لضبط سقف يومي شخصي اختياري"
                        }
                      >
                        {formatPrimaryMetric(entry)}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingId === entry.providerId || !canReset}
                      onClick={() => void handleResetUsed(entry.providerId, entry.labelAr)}
                      className="p-1 text-muted hover:text-ink disabled:opacity-35 rounded hover:bg-subtle cursor-pointer"
                      title="تصفير العدّاد وإنهاء التوقف المؤقت"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {(entry.source === "live" || entry.customLimitSet) && entry.source !== "unlimited" && (
                  <div className="w-full h-1.5 bg-subtle rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${BAR_COLOR[entry.status]}`}
                      style={{ width: `${entry.configured ? remainingPct : 0}%` }}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span className="tabular-nums">
                    استُخدم اليوم محلياً: {entry.usedToday}
                    {typeof entry.liveRemainingTokens === "number" && (
                      <span className="text-emerald-700 dark:text-emerald-400 mr-2">
                        · متبقي Tokens: <span dir="ltr" className="font-mono">{entry.liveRemainingTokens}</span>
                        {typeof entry.liveLimitTokens === "number" ? `/${entry.liveLimitTokens}` : ""}
                      </span>
                    )}
                    {cooldownText && (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium mr-2">
                        <Clock className="w-3 h-3" />
                        <span>متوقف {cooldownText} بعد 429</span>
                      </span>
                    )}
                    {entry.failoverOutCount > 0 && (
                      <span className="text-amber-700 dark:text-amber-400 mr-2">
                        · تحويلات: {entry.failoverOutCount}
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted/90">
                  <span>{entry.realUnitNoteAr}</span>
                  {entry.lastError && (
                    <span className="text-red-700 dark:text-red-400 truncate max-w-[260px]" title={entry.lastError}>
                      {entry.lastError}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="bg-sheet border border-line rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink">حصص النماذج والعدّاد الفعلي والتحويل التلقائي (Failover)</h2>
          <p className="text-xs text-muted leading-relaxed">
            يعرض الاستوديو الأرصدة <span className="text-emerald-700 dark:text-emerald-400 font-medium">«حيّ من المزود»</span> للمزودات التي توفّر ترويسات أو API قراءة الرصيد (OpenRouter، Groq، Anthropic، وCloudflare عند توفّر Analytics Read)، بينما يعرض للمزودات التي لا تكشف الرصيد (مثل Gemini) <strong className="text-ink">عدد الطلبات والصور المنفّذة فعليًا اليوم</strong> ويرصد <span dir="ltr" className="font-mono text-ink">429/402</span> الحقيقي للتحويل التلقائي دون أرقام وهمية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
          <label className="inline-flex items-center gap-1.5 text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={showUnconfigured}
              onChange={(e) => setShowUnconfigured(e.target.checked)}
            />
            <span>إظهار غير المهيأة</span>
          </label>
          <button
            type="button"
            disabled={refreshingLive}
            onClick={() => void loadQuotas(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-line-strong rounded-md text-ink hover:bg-subtle cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshingLive ? "animate-spin" : ""}`} />
            <span>{refreshingLive ? "جارٍ فحص المزودين..." : "فحص الأرصدة الحية"}</span>
          </button>
          {onOpenProviders && (
            <button
              type="button"
              onClick={onOpenProviders}
              className="px-2.5 py-1.5 bg-accent text-white dark:text-slate-950 font-medium rounded-md hover:bg-accent-hover cursor-pointer"
            >
              ترتيب المزودات
            </button>
          )}
        </div>
      </div>

      {/* Summary metrics strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-paper border border-line">
          <p className="text-[11px] text-muted">طلبات النص المنفّذة اليوم</p>
          <p className="text-xl font-bold text-ink tabular-nums mt-0.5">
            {textUsedToday} <span className="text-xs font-normal text-muted">طلب فعلي</span>
          </p>
          {(totals.liveTextLimit || 0) > 0 && (
            <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              متبقٍ حيّ: {totals.liveTextRemaining} / {totals.liveTextLimit}
            </p>
          )}
        </div>
        <div className="p-3.5 rounded-lg bg-paper border border-line">
          <p className="text-[11px] text-muted">الصور المولّدة اليوم</p>
          <p className="text-xl font-bold text-ink tabular-nums mt-0.5">
            {imageUsedToday} <span className="text-xs font-normal text-muted">صورة فعلية</span>
          </p>
          {(totals.liveImageLimit || 0) > 0 && (
            <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
              متبقٍ حيّ: {totals.liveImageRemaining} / {totals.liveImageLimit}
            </p>
          )}
        </div>
        <div className="p-3.5 rounded-lg bg-paper border border-line">
          <p className="text-[11px] text-muted">البدائل الجاهزة للتحويل</p>
          <p className="text-sm font-bold text-ink mt-1 tabular-nums">
            {totals.readyTextProviders} نص · {totals.readyImageProviders} صور
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-paper border border-line">
          <p className="text-[11px] text-muted">مزودات بقراءة حية</p>
          <p className="text-sm font-bold text-ink mt-1 tabular-nums">
            {liveCount} حيّ · <span dir="ltr" className="font-mono font-normal text-muted">{resetDate}</span>
          </p>
        </div>
      </div>

      {/* Text & Image quota lists side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {renderGroup("text", "النماذج النصية والسيناريو")}
        {renderGroup("image", "نماذج توليد الصور واللوحات")}
      </div>

      {/* Recent Failover Events */}
      <div className="pt-4 border-t border-line space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink inline-flex items-center gap-1.5">
            <ArrowLeftRight className="w-3.5 h-3.5 text-accent" />
            <span>سجل التحويل التلقائي (Failover)</span>
          </span>
          <span className="text-[11px] text-muted tabular-nums">
            {failoverEvents.length} عملية مسجلة
          </span>
        </div>

        {failoverEvents.length === 0 ? (
          <p className="text-xs text-muted bg-paper border border-line rounded-lg px-3.5 py-2.5">
            لم يحدث أي تحويل تلقائي بعد — عند رجوع 429/402 حقيقي من أي مزود سيُحوَّل الطلب للمزود التالي المؤهل ويُسجَّل هنا مع الحالة الحقيقية للمراجع.
          </p>
        ) : (
          <div className="space-y-1.5">
            {failoverEvents.slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-paper border border-line text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span dir="ltr" className="font-mono font-semibold text-ink">
                    {ev.fromProvider} → {ev.toProvider}
                  </span>
                  <span className="text-muted">({ev.kind === "image" ? "صور" : "نص"})</span>
                  {ev.identityLockKept ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      <span>مراجع بصرية متصلة</span>
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" />
                      <span>وصف نصي فقط (بدون مراجع بصرية)</span>
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted truncate max-w-[300px]">
                  {ev.identitySummary}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
