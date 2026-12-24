import { Check, Cpu, Image as ImageIcon, Loader2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { getImageProviderCapability } from "../lib/providerCapabilities";
import type { ProviderQuotaEntry } from "../lib/quotaFailover";
import type { ProviderDescriptor, StudioProject } from "../types/studio";

interface ProviderSelectorModalProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ProviderSelectorModal({
  project,
  onUpdateProject,
  onClose,
  onNotify,
}: ProviderSelectorModalProps) {
  const [providers, setProviders] = useState<ProviderDescriptor[]>([]);
  const [quotas, setQuotas] = useState<Record<string, ProviderQuotaEntry>>({});
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [customTextModelInput, setCustomTextModelInput] = useState(
    project.selectedTextModel || "gemini-helium",
  );
  const [customImageModelInput, setCustomImageModelInput] = useState(
    project.selectedImageModel || "gemini-3.1-flash-lite-image",
  );

  const selectedTextProviderId = project.selectedTextProviderId || "gemini-server";
  const selectedImageProviderId = project.selectedImageProviderId || "gemini-image";

  const fetchProviders = async () => {
    setLoading(true);
    try {
      const [provRes, quotaRes] = await Promise.all([
        fetch("/api/providers"),
        fetch("/api/quotas"),
      ]);
      if (provRes.ok) {
        const json = await provRes.json();
        setProviders(Array.isArray(json.providers) ? json.providers : []);
      }
      if (quotaRes.ok) {
        const qJson = (await quotaRes.json()) as { entries?: ProviderQuotaEntry[] };
        if (Array.isArray(qJson.entries)) {
          const map: Record<string, ProviderQuotaEntry> = {};
          for (const entry of qJson.entries) map[entry.providerId] = entry;
          setQuotas(map);
        }
      }
    } catch {
      // ignore offline error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchProviders();
  }, []);

  const textProviders = providers.filter((p) => p.kind === "text");
  const imageProviders = providers.filter((p) => p.kind === "image");
  const activeTextMeta = textProviders.find((p) => p.id === selectedTextProviderId);
  const activeImageMeta = imageProviders.find((p) => p.id === selectedImageProviderId);

  const handleSelectTextProvider = (p: ProviderDescriptor) => {
    const nextModel = p.availableModels?.[0] || p.model;
    setCustomTextModelInput(nextModel);
    onUpdateProject((prev) => ({
      ...prev,
      selectedTextProviderId: p.id,
      selectedTextModel: nextModel,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    onNotify(`تم تحديد مزود النص: ${p.label} (${nextModel}).`);
  };

  const handleSelectImageProvider = (providerId: string, defaultModel: string) => {
    setCustomImageModelInput(defaultModel);
    onUpdateProject((prev) => ({
      ...prev,
      selectedImageProviderId: providerId,
      selectedImageModel: defaultModel,
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    onNotify(`تم تحديد مزود الرسم: ${providerId} (${defaultModel}).`);
  };

  const handleTest = async (providerId: string, model?: string) => {
    setTestingId(providerId);
    try {
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, model }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "هذا المزود غير مهيأ على الخادم بعد.", true);
        return;
      }
      onNotify(`الاتصال ناجح: ${json.provider} / ${json.model} (${json.durationMs}ms)`);
    } catch {
      onNotify("تعذّر الاتصال بالخادم المحلي.", true);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="اختيار مزود الخدمة والنموذج"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-sheet border border-line rounded-2xl shadow-2xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">
              اختيار مزود الخدمة والنموذج
            </h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              حدّد بنفسك مزود الكتابة والسيناريو ومزود رسم اللوحات والنموذج المستخدم لكل تشغيل. المفاتيح تُقرأ حصريًا من{" "}
              <strong className="text-ink">Settings &gt; Secrets</strong> أو ملف <code className="font-mono-tabular">.env</code> على الخادم.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchProviders()}
              className="p-2 text-muted hover:text-ink rounded-lg hover:bg-subtle cursor-pointer"
              title="تحديث حالة المزودات"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 text-muted hover:text-ink rounded-lg hover:bg-subtle cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Automatic Failover Guarantee Banner */}
        <div className="px-3.5 py-2.5 rounded-lg bg-paper border border-line flex items-start gap-2 text-xs text-ink">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold">التحويل التلقائي مفعّل:</span>{" "}
            عند نفاد الحصة اليومية لأي مزود أو ظهور خطأ <span dir="ltr" className="font-mono">429</span>،
            يُحوَّل الطلب للمزود المهيأ التالي مع الحفاظ الكامل على مراجع الشخصيات والأزياء والمواقع والـ{" "}
            <span dir="ltr" className="font-mono">seed</span>.
          </p>
        </div>

        {/* TEXT PROVIDER + MODEL SELECTION */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Cpu className="w-4 h-4 text-accent" />
            <span>1. مزود النص والسيناريو وتخطيط اللوحات</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {textProviders.map((p) => {
              const active = selectedTextProviderId === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => handleSelectTextProvider(p)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-2 ${
                    active ? "border-accent bg-accent/5" : "border-line bg-paper hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{p.label}</span>
                    <span
                      className={`text-[11px] font-medium shrink-0 whitespace-nowrap ${
                        p.configured
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {p.configured ? "جاهز" : "بانتظار مفتاح الخادم"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <p className="font-mono-tabular text-muted truncate min-w-0">
                      <span className="ml-1">الافتراضي:</span>
                      <span dir="ltr" className="inline-block">{p.model}</span>
                    </p>
                    {quotas[p.id] && (
                      <span
                        dir="ltr"
                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                          quotas[p.id].status === "exhausted"
                            ? "text-red-700 dark:text-red-400"
                            : quotas[p.id].status === "low" || quotas[p.id].status === "cooldown"
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-emerald-700 dark:text-emerald-400"
                        }`}
                        title={quotas[p.id].realUnitNoteAr}
                      >
                        {quotas[p.id].source === "unlimited"
                          ? `بلا حد · ${quotas[p.id].usedToday} اليوم`
                          : quotas[p.id].liveBalanceText
                            ? quotas[p.id].liveBalanceText
                            : quotas[p.id].source === "live"
                              ? `${quotas[p.id].remaining}/${quotas[p.id].dailyLimit} حيّ`
                              : quotas[p.id].customLimitSet
                                ? `${quotas[p.id].remaining}/${quotas[p.id].dailyLimit}`
                                : `نُفّذ ${quotas[p.id].usedToday} اليوم`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-accent font-medium flex items-center gap-1">
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{active ? "مفعّل حاليًا" : "اضغط للاختيار"}</span>
                    </span>
                    <button
                      type="button"
                      disabled={!p.configured || testingId === p.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTest(p.id, active ? customTextModelInput : undefined);
                      }}
                      className="px-2.5 py-1 text-[11px] border border-line-strong rounded hover:bg-subtle text-ink disabled:opacity-40 cursor-pointer"
                    >
                      {testingId === p.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        "اختبار"
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-paper border border-line rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-ink">
                النموذج المحدد للمزود ({selectedTextProviderId}):
              </label>
              <span className="text-[11px] text-muted">
                اختر من النماذج المقترحة أو أدخل معرف النموذج المطلوب
              </span>
            </div>
            {activeTextMeta?.availableModels && activeTextMeta.availableModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set(activeTextMeta.availableModels)).map((m) => {
                  const chosen = customTextModelInput === m;
                  return (
                    <button
                      key={`${selectedTextProviderId}-${m}`}
                      type="button"
                      onClick={() => {
                        setCustomTextModelInput(m);
                        onUpdateProject((prev) => ({
                          ...prev,
                          selectedTextModel: m,
                          updatedAt: new Date().toISOString().slice(0, 10),
                        }));
                        onNotify(`حُدّد النموذج: ${m}`);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-mono-tabular rounded border cursor-pointer ${
                        chosen
                          ? "bg-accent text-white dark:text-slate-950 border-accent"
                          : "bg-sheet border-line-strong text-ink hover:bg-subtle"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={customTextModelInput}
                onChange={(e) => setCustomTextModelInput(e.target.value)}
                placeholder="اسم النموذج مثل gemini-helium أو gpt-4.1..."
                className="flex-1 px-3 py-1.5 text-xs font-mono-tabular bg-sheet border border-line rounded-md text-ink"
              />
              <button
                type="button"
                onClick={() => {
                  const val = customTextModelInput.trim();
                  if (!val) return;
                  onUpdateProject((prev) => ({
                    ...prev,
                    selectedTextModel: val,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  }));
                  onNotify(`تم حفظ النموذج: ${val}`);
                }}
                className="px-3.5 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                اعتماد النموذج
              </button>
            </div>
            {activeTextMeta && (
              <div className="p-2.5 rounded-lg bg-sheet border border-line text-[11px] space-y-1">
                <p className="font-semibold text-ink">
                  حالة الترخيص: <span className="font-normal text-muted">{activeTextMeta.commercialUseSummary}</span>
                </p>
                <p className="text-muted">
                  المفاتيح المطلوبة في Settings &gt; Secrets:{" "}
                  <span dir="ltr" className="font-mono-tabular text-ink">{activeTextMeta.envVarsRequired.join(" · ")}</span>
                </p>
              </div>
            )}
          </div>
        </section>

        {/* IMAGE PROVIDER + CHECKPOINT SELECTION */}
        <section className="space-y-3 pt-2 border-t border-line">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ImageIcon className="w-4 h-4 text-accent" />
            <span>2. مزود رسم اللوحات ونموذج التوليد (Image Adapter)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {imageProviders.map((p) => {
              const active = selectedImageProviderId === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => handleSelectImageProvider(p.id, p.availableModels?.[0] || p.model)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                    active ? "border-accent bg-accent/5" : "border-line bg-paper hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{p.label}</span>
                    <span
                      className={`text-[10px] font-medium shrink-0 whitespace-nowrap ${
                        p.configured
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {p.configured ? "جاهز" : "معلّق"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <p dir="ltr" className="font-mono-tabular text-muted truncate min-w-0 text-right">{p.model}</p>
                    {quotas[p.id] && (
                      <span
                        dir="ltr"
                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                          quotas[p.id].status === "exhausted"
                            ? "text-red-700 dark:text-red-400"
                            : quotas[p.id].status === "low" || quotas[p.id].status === "cooldown"
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-emerald-700 dark:text-emerald-400"
                        }`}
                        title={quotas[p.id].realUnitNoteAr}
                      >
                        {quotas[p.id].source === "unlimited"
                          ? `بلا حد · ${quotas[p.id].usedToday} اليوم`
                          : quotas[p.id].liveBalanceText
                            ? quotas[p.id].liveBalanceText
                            : quotas[p.id].source === "live"
                              ? `${quotas[p.id].remaining}/${quotas[p.id].dailyLimit} حيّ`
                              : quotas[p.id].customLimitSet
                                ? `${quotas[p.id].remaining}/${quotas[p.id].dailyLimit}`
                                : `نُفّذ ${quotas[p.id].usedToday} اليوم`}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-muted leading-snug">
                    {(() => {
                      const cap = getImageProviderCapability(p.id, p.availableModels?.[0] || p.model);
                      return `${cap.tierBadgeAr} · مراجع: ${cap.maxRefs}${cap.supportsNegativePrompt ? " · Negative ✓" : " · بدون Negative"}${cap.supportsControlNetOpenPose ? " · OpenPose/Depth ✓" : ""}`;
                    })()}
                  </p>
                  {(() => {
                    const cap = getImageProviderCapability(p.id, p.availableModels?.[0] || p.model);
                    return cap.warningAr ? (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 leading-snug">
                        {cap.warningAr}
                      </p>
                    ) : null;
                  })()}
                  <p className="text-[10px] text-muted leading-snug">
                    {quotas[p.id]?.supportsImageRefs ?? (p.id === "gemini-image" || p.id === "cloudflare-ai" || p.id === "comfyui" || p.id === "custom-image")
                      ? "يدعم صور المراجع وتثبيت الهوية (مع قفل صارم)"
                      : "نص فقط — بدون صور مرجعية (يُستبعد عند تفعيل قفل المراجع)"}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-accent font-medium flex items-center gap-1">
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{active ? "مفعّل حاليًا" : "اختيار للوحات"}</span>
                    </span>
                    <a
                      href={p.termsUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong rounded hover:bg-subtle text-ink"
                      title="فتح صفحة المزود الرسمية في تبويب جديد"
                    >
                      <span>رابط الموقع</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                </div>
              );
            })}

            <div
              onClick={() => handleSelectImageProvider("manual-studio", "استيراد وتنسيق يدوي")}
              className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                selectedImageProviderId === "manual-studio"
                  ? "border-accent bg-accent/5"
                  : "border-line bg-paper hover:border-line-strong"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">استيراد / رسم يدوي</span>
                <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  متاح دائمًا
                </span>
              </div>
              <p className="text-[11px] text-muted">رفع لوحاتك أو نسخ أوامر ComfyUI JSON</p>
              <span className="text-[11px] text-accent font-medium flex items-center gap-1 pt-1">
                {selectedImageProviderId === "manual-studio" && <Check className="w-3.5 h-3.5" />}
                <span>{selectedImageProviderId === "manual-studio" ? "مفعّل حاليًا" : "اختيار"}</span>
              </span>
            </div>
          </div>

          <div className="bg-paper border border-line rounded-xl p-4 space-y-2.5">
            <label className="block text-xs font-semibold text-ink">
              نموذج الرسم / Checkpoint ({selectedImageProviderId}):
            </label>
            {activeImageMeta?.availableModels && activeImageMeta.availableModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set(activeImageMeta.availableModels)).map((m) => {
                  const chosen = customImageModelInput === m;
                  return (
                    <button
                      key={`${selectedImageProviderId}-${m}`}
                      type="button"
                      onClick={() => {
                        setCustomImageModelInput(m);
                        onUpdateProject((prev) => ({
                          ...prev,
                          selectedImageModel: m,
                          updatedAt: new Date().toISOString().slice(0, 10),
                        }));
                        onNotify(`حُدّد نموذج الرسم: ${m}`);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-mono-tabular rounded border cursor-pointer ${
                        chosen
                          ? "bg-accent text-white dark:text-slate-950 border-accent"
                          : "bg-sheet border-line-strong text-ink hover:bg-subtle"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={customImageModelInput}
                onChange={(e) => setCustomImageModelInput(e.target.value)}
                placeholder="اسم الـ Checkpoint أو Image Model..."
                className="flex-1 px-3 py-1.5 text-xs font-mono-tabular bg-sheet border border-line rounded-md text-ink"
              />
              <button
                type="button"
                onClick={() => {
                  const val = customImageModelInput.trim();
                  if (!val) return;
                  onUpdateProject((prev) => ({
                    ...prev,
                    selectedImageModel: val,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  }));
                  onNotify(`تم حفظ نموذج الرسم: ${val}`);
                }}
                className="px-3.5 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                اعتماد
              </button>
            </div>
            {activeImageMeta && (
              <div className="p-2.5 rounded-lg bg-sheet border border-line text-[11px] space-y-1.5">
                <p className="font-semibold text-ink">
                  تنبيه الاستخدام التجاري: <span className="font-normal text-muted">{activeImageMeta.commercialUseSummary}</span>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-muted">
                    المتغيرات المطلوبة في Settings &gt; Secrets:{" "}
                    <span dir="ltr" className="font-mono-tabular text-ink">{activeImageMeta.envVarsRequired.join(" · ")}</span>
                  </p>
                  <a
                    href={activeImageMeta.termsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <span>صفحة المزود الرسمية</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <p className="text-amber-700 dark:text-amber-400">
                  {activeImageMeta.termsWarning}
                </p>
              </div>
            )}
            {/noobai|flux\.1-dev/i.test(customImageModelInput) && (
              <p className="text-[11px] font-semibold text-red-700 dark:text-red-400">
                تحذير تجاري: النموذج «{customImageModelInput}» يحمل قيودًا تمنع الاستخدام التجاري — استبدله بـ animagine-xl-4.0-opt.safetensors أو FLUX.1-schnell أو gpt-image-1.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
