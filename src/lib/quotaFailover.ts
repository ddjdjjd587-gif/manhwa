export type ProviderKind = "text" | "image";
export type QuotaSourceKind = "live" | "estimated" | "unlimited";

export interface ProviderQuotaSpec {
  providerId: string;
  kind: ProviderKind;
  labelAr: string;
  defaultModel: string;
  defaultDailyLimit: number;
  unitLabelAr: string;
  realUnitNoteAr: string;
  supportsImageRefs?: boolean;
  defaultSource: QuotaSourceKind;
}

export interface ProviderQuotaEntry {
  providerId: string;
  kind: ProviderKind;
  labelAr: string;
  model: string;
  configured: boolean;
  usedToday: number;
  dailyLimit: number;
  remaining: number;
  percentUsed: number;
  status: "ready" | "low" | "exhausted" | "cooldown" | "unconfigured";
  unitLabelAr: string;
  realUnitNoteAr: string;
  source: QuotaSourceKind;
  supportsImageRefs: boolean;
  liveLimitRequests: number | null;
  liveRemainingRequests: number | null;
  liveLimitTokens: number | null;
  liveRemainingTokens: number | null;
  liveBalanceText: string | null;
  liveResetAt: string | null;
  cooldownUntil: string | null;
  customLimitSet: boolean;
  resetDate: string;
  lastUsedAt: string | null;
  lastError: string | null;
  failoverOutCount: number;
}

export interface FailoverEventRecord {
  id: string;
  timestamp: string;
  kind: ProviderKind;
  fromProvider: string;
  toProvider: string;
  reason: string;
  identityLockKept: boolean;
  identitySummary: string;
}

export interface ProviderLedgerRecord {
  usedToday: number;
  dailyLimit: number;
  customLimitSet?: boolean;
  lastUsedAt: string | null;
  lastError: string | null;
  failoverOutCount: number;
  model?: string;
  source?: QuotaSourceKind;
  liveLimitRequests?: number | null;
  liveRemainingRequests?: number | null;
  liveLimitTokens?: number | null;
  liveRemainingTokens?: number | null;
  liveBalanceText?: string | null;
  liveResetAt?: string | null;
  cooldownUntil?: string | null;
}

export interface QuotaLedgerState {
  resetDate: string;
  providers: Record<string, ProviderLedgerRecord>;
  failoverEvents: FailoverEventRecord[];
}

export const PROVIDER_QUOTA_SPECS: ProviderQuotaSpec[] = [
  // Text providers
  {
    providerId: "gemini-server",
    kind: "text",
    labelAr: "Gemini (الخادم)",
    defaultModel: "gemini-helium",
    defaultDailyLimit: 250,
    unitLabelAr: "طلب فعلي اليوم",
    realUnitNoteAr: "عدّاد فعلي لطلبات اليوم (Google لا يوفّر API للرصيد المتبقي — يرصد 429 الحقيقي)",
    defaultSource: "estimated",
  },
  {
    providerId: "groq-free",
    kind: "text",
    labelAr: "Groq (مجاني يومي)",
    defaultModel: "llama-3.3-70b-versatile",
    defaultDailyLimit: 100,
    unitLabelAr: "طلب/يوم",
    realUnitNoteAr: "ترويسات x-ratelimit حيّة من الخادم بعد أول طلب",
    defaultSource: "estimated",
  },
  {
    providerId: "openrouter-free",
    kind: "text",
    labelAr: "OpenRouter (:free)",
    defaultModel: "deepseek/deepseek-r1-0528:free",
    defaultDailyLimit: 50,
    unitLabelAr: "طلب/يوم",
    realUnitNoteAr: "رصيد واستهلاك يومي حيّ عبر /api/v1/key",
    defaultSource: "estimated",
  },
  {
    providerId: "cloudflare-text",
    kind: "text",
    labelAr: "Cloudflare Workers AI",
    defaultModel: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    defaultDailyLimit: 120,
    unitLabelAr: "طلب فعلي اليوم",
    realUnitNoteAr: "10,000 Neurons/يوم — قراءة حيّة مع صلاحية Analytics Read، وإلا عدّاد فعلي + رصد 429",
    defaultSource: "estimated",
  },
  {
    providerId: "openai-compatible",
    kind: "text",
    labelAr: "مزود OpenAI-Compatible مخصص",
    defaultModel: "custom-model",
    defaultDailyLimit: 200,
    unitLabelAr: "طلب فعلي اليوم",
    realUnitNoteAr: "يرصد ترويسات المزود الحية أو 429 الحقيقي",
    defaultSource: "estimated",
  },
  {
    providerId: "anthropic",
    kind: "text",
    labelAr: "Anthropic Claude",
    defaultModel: "claude-sonnet-4-20250514",
    defaultDailyLimit: 100,
    unitLabelAr: "طلب/دقيقة",
    realUnitNoteAr: "ترويسات anthropic-ratelimit حيّة بعد أول طلب",
    defaultSource: "estimated",
  },
  {
    providerId: "ollama-local",
    kind: "text",
    labelAr: "Ollama محلي (بلا حد)",
    defaultModel: "qwen2.5:7b",
    defaultDailyLimit: 9999,
    unitLabelAr: "طلب محلي",
    realUnitNoteAr: "تشغيل محلي — بدون حصة سحابية",
    defaultSource: "unlimited",
  },
  // Image providers
  {
    providerId: "gemini-image",
    kind: "image",
    labelAr: "Gemini Image (الخادم)",
    defaultModel: "gemini-3.1-flash-lite-image",
    defaultDailyLimit: 40,
    unitLabelAr: "صورة فعلية اليوم",
    realUnitNoteAr: "عدّاد فعلي لصور اليوم (Google لا يوفّر API للرصيد المتبقي · يدعم المراجع · يرصد 429)",
    supportsImageRefs: true,
    defaultSource: "estimated",
  },
  {
    providerId: "cloudflare-ai",
    kind: "image",
    labelAr: "Cloudflare Flux (10K Neurons)",
    defaultModel: "@cf/black-forest-labs/flux-2-klein-4b",
    defaultDailyLimit: 80,
    unitLabelAr: "صورة فعلية اليوم",
    realUnitNoteAr: "10,000 Neurons/يوم — قراءة حيّة مع صلاحية Analytics Read، وإلا عدّاد فعلي + رصد 429",
    supportsImageRefs: true,
    defaultSource: "estimated",
  },
  {
    providerId: "pollinations-free",
    kind: "image",
    labelAr: "Pollinations AI",
    defaultModel: "flux",
    defaultDailyLimit: 60,
    unitLabelAr: "صورة فعلية اليوم",
    realUnitNoteAr: "عدّاد فعلي للصور (Pollen · نص فقط بدون صور مرجعية · يرصد 429)",
    supportsImageRefs: false,
    defaultSource: "estimated",
  },
  {
    providerId: "comfyui",
    kind: "image",
    labelAr: "ComfyUI (Modal / محلي)",
    defaultModel: "animagine-xl-4.0-opt.safetensors",
    defaultDailyLimit: 9999,
    unitLabelAr: "صورة",
    realUnitNoteAr: "خادمك الخاص — بدون حصة سحابية (يدعم IP-Adapter)",
    supportsImageRefs: true,
    defaultSource: "unlimited",
  },
  {
    providerId: "custom-image",
    kind: "image",
    labelAr: "مزود صور مخصص",
    defaultModel: "custom-image",
    defaultDailyLimit: 100,
    unitLabelAr: "صورة فعلية اليوم",
    realUnitNoteAr: "عدّاد فعلي للصور (يحاول /images/edits للمراجع · يرصد 429)",
    supportsImageRefs: true,
    defaultSource: "estimated",
  },
];

export function isImageRefCapableAdapter(
  adapter: string,
  modelOverride?: string,
): boolean {
  if (adapter === "gemini-image" || adapter === "comfyui" || adapter === "custom-image" || adapter === "openai-compatible") {
    return true;
  }
  if (adapter === "cloudflare-ai") {
    const m = (modelOverride || "@cf/black-forest-labs/flux-2-klein-4b").trim();
    return m === "@cf/black-forest-labs/flux-2-klein-4b";
  }
  return false;
}

export function isReferenceVisualMode(mode?: string): boolean {
  return (
    mode === "multimodal-ref" ||
    mode === "multi-ref-edit" ||
    mode === "ipadapter" ||
    mode === "image-edit"
  );
}

export function todayUtcIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createEmptyQuotaLedger(date = todayUtcIso()): QuotaLedgerState {
  const providers: QuotaLedgerState["providers"] = {};
  for (const spec of PROVIDER_QUOTA_SPECS) {
    providers[spec.providerId] = {
      usedToday: 0,
      dailyLimit: spec.defaultDailyLimit,
      customLimitSet: false,
      lastUsedAt: null,
      lastError: null,
      failoverOutCount: 0,
      model: spec.defaultModel,
      source: spec.defaultSource,
      liveLimitRequests: null,
      liveRemainingRequests: null,
      liveLimitTokens: null,
      liveRemainingTokens: null,
      liveBalanceText: null,
      liveResetAt: null,
      cooldownUntil: null,
    };
  }
  return {
    resetDate: date,
    providers,
    failoverEvents: [],
  };
}

export function ensureFreshDailyLedger(
  ledger: QuotaLedgerState,
  currentDate = todayUtcIso(),
): QuotaLedgerState {
  const base = createEmptyQuotaLedger(currentDate);
  const sameDay = ledger?.resetDate === currentDate;
  const nowMs = Date.now();
  const mergedProviders: QuotaLedgerState["providers"] = {};

  for (const spec of PROVIDER_QUOTA_SPECS) {
    const prev = ledger?.providers?.[spec.providerId];
    const limit =
      typeof prev?.dailyLimit === "number" && prev.dailyLimit > 0
        ? Math.round(prev.dailyLimit)
        : spec.defaultDailyLimit;
    const cooldownValid =
      prev?.cooldownUntil && new Date(prev.cooldownUntil).getTime() > nowMs
        ? prev.cooldownUntil
        : null;
    mergedProviders[spec.providerId] = {
      usedToday: sameDay && typeof prev?.usedToday === "number" ? Math.max(0, prev.usedToday) : 0,
      dailyLimit: limit,
      customLimitSet: Boolean(prev?.customLimitSet),
      lastUsedAt: sameDay ? prev?.lastUsedAt || null : null,
      lastError: sameDay ? prev?.lastError || null : null,
      failoverOutCount: sameDay && typeof prev?.failoverOutCount === "number" ? prev.failoverOutCount : 0,
      model: prev?.model || spec.defaultModel,
      source: prev?.source === "live" && sameDay ? "live" : spec.defaultSource,
      liveLimitRequests: sameDay ? prev?.liveLimitRequests ?? null : null,
      liveRemainingRequests: sameDay ? prev?.liveRemainingRequests ?? null : null,
      liveLimitTokens: sameDay ? prev?.liveLimitTokens ?? null : null,
      liveRemainingTokens: sameDay ? prev?.liveRemainingTokens ?? null : null,
      liveBalanceText: sameDay ? prev?.liveBalanceText ?? null : null,
      liveResetAt: sameDay ? prev?.liveResetAt ?? null : null,
      cooldownUntil: cooldownValid,
    };
  }

  return {
    resetDate: currentDate,
    providers: mergedProviders,
    failoverEvents: Array.isArray(ledger?.failoverEvents)
      ? ledger.failoverEvents.slice(0, 40)
      : base.failoverEvents,
  };
}

export function buildQuotaEntries(
  ledger: QuotaLedgerState,
  configuredMap: Record<string, boolean>,
  activeModels: Record<string, string | undefined> = {},
): ProviderQuotaEntry[] {
  const nowMs = Date.now();
  return PROVIDER_QUOTA_SPECS.map((spec) => {
    const raw: ProviderLedgerRecord = ledger.providers[spec.providerId] || {
      usedToday: 0,
      dailyLimit: spec.defaultDailyLimit,
      lastUsedAt: null,
      lastError: null,
      failoverOutCount: 0,
      model: spec.defaultModel,
      source: spec.defaultSource,
    };
    const configured = Boolean(configuredMap[spec.providerId]);
    const modelName = activeModels[spec.providerId] || raw.model || spec.defaultModel;
    const isLive =
      raw.source === "live" ||
      (typeof raw.liveRemainingRequests === "number" && typeof raw.liveLimitRequests === "number") ||
      Boolean(raw.liveBalanceText);
    const source: QuotaSourceKind =
      spec.defaultSource === "unlimited" ? "unlimited" : isLive ? "live" : "estimated";

    const hasLiveReq =
      typeof raw.liveLimitRequests === "number" &&
      raw.liveLimitRequests > 0 &&
      typeof raw.liveRemainingRequests === "number";
    const dailyLimit = hasLiveReq
      ? raw.liveLimitRequests!
      : Math.max(1, raw.dailyLimit || spec.defaultDailyLimit);
    const usedToday = Math.max(0, raw.usedToday || 0);
    const customLimitSet = Boolean(raw.customLimitSet);
    const remaining = hasLiveReq
      ? Math.max(0, raw.liveRemainingRequests!)
      : source === "unlimited"
        ? dailyLimit
        : Math.max(0, dailyLimit - usedToday);
    const percentUsed =
      source === "unlimited"
        ? 0
        : hasLiveReq
          ? Math.min(100, Math.round(((dailyLimit - remaining) / dailyLimit) * 100))
          : Math.min(100, Math.round((usedToday / dailyLimit) * 100));

    const inCooldown = Boolean(
      raw.cooldownUntil && new Date(raw.cooldownUntil).getTime() > nowMs,
    );

    let status: ProviderQuotaEntry["status"] = "ready";
    if (!configured) {
      status = "unconfigured";
    } else if (inCooldown) {
      status = "cooldown";
    } else if (hasLiveReq && remaining <= 0) {
      status = "exhausted";
    } else if (hasLiveReq && remaining <= Math.ceil(dailyLimit * 0.2)) {
      status = "low";
    }

    const supportsImageRefs =
      spec.kind === "image"
        ? isImageRefCapableAdapter(spec.providerId, modelName)
        : false;

    return {
      providerId: spec.providerId,
      kind: spec.kind,
      labelAr: spec.labelAr,
      model: modelName,
      configured,
      usedToday,
      dailyLimit,
      remaining,
      percentUsed,
      status,
      unitLabelAr: spec.unitLabelAr,
      realUnitNoteAr: spec.realUnitNoteAr,
      source,
      supportsImageRefs,
      liveLimitRequests: raw.liveLimitRequests ?? null,
      liveRemainingRequests: raw.liveRemainingRequests ?? null,
      liveLimitTokens: raw.liveLimitTokens ?? null,
      liveRemainingTokens: raw.liveRemainingTokens ?? null,
      liveBalanceText: raw.liveBalanceText ?? null,
      liveResetAt: raw.liveResetAt ?? null,
      cooldownUntil: inCooldown ? raw.cooldownUntil || null : null,
      customLimitSet,
      resetDate: ledger.resetDate,
      lastUsedAt: raw.lastUsedAt,
      lastError: raw.lastError,
      failoverOutCount: raw.failoverOutCount || 0,
    };
  });
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || "").toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("rate limit") ||
    msg.includes("ratelimit") ||
    msg.includes("too many requests") ||
    msg.includes("upstream_429") ||
    msg.includes("upstream_402") ||
    msg.includes("insufficient") ||
    msg.includes("neurons") ||
    msg.includes("credit") ||
    msg.includes("exceeded") ||
    msg.includes("provider_quota_exhausted")
  );
}

/**
 * Returns an ordered failover queue starting with preferredId (if configured & not in real 429 cooldown).
 * IMPORTANT: Never blocks a working provider based on hardcoded estimated local limits!
 * When strictImageRefs=true for image requests, excludes text-only adapters that drop character reference images.
 */
export function buildFailoverQueue(
  preferredId: string,
  kind: ProviderKind,
  configuredMap: Record<string, boolean>,
  ledger: QuotaLedgerState,
  options?: {
    strictImageRefs?: boolean;
    modelByProvider?: Record<string, string | undefined>;
  },
): { queue: string[]; skippedExhausted: string[]; skippedNoRefSupport: string[] } {
  const candidates = PROVIDER_QUOTA_SPECS.filter((s) => s.kind === kind).map((s) => s.providerId);
  const ordered = [
    preferredId,
    ...candidates.filter((id) => id !== preferredId),
  ].filter((id, idx, arr) => arr.indexOf(id) === idx && candidates.includes(id));

  const nowMs = Date.now();
  const queue: string[] = [];
  const skippedExhausted: string[] = [];
  const skippedNoRefSupport: string[] = [];

  for (const id of ordered) {
    if (!configuredMap[id]) continue;
    if (options?.strictImageRefs && kind === "image") {
      const m = options.modelByProvider?.[id] || ledger.providers[id]?.model;
      if (!isImageRefCapableAdapter(id, m)) {
        skippedNoRefSupport.push(id);
        continue;
      }
    }
    const rec = ledger.providers[id];
    const inRealCooldown = Boolean(
      rec?.cooldownUntil && new Date(rec.cooldownUntil).getTime() > nowMs,
    );
    const liveZero =
      rec?.source === "live" &&
      typeof rec.liveRemainingRequests === "number" &&
      typeof rec.liveLimitRequests === "number" &&
      rec.liveRemainingRequests <= 0;
    const userCapHit = Boolean(
      rec?.customLimitSet &&
      typeof rec.dailyLimit === "number" &&
      rec.usedToday >= rec.dailyLimit,
    );

    if (inRealCooldown || liveZero || userCapHit) {
      skippedExhausted.push(id);
      continue;
    }
    queue.push(id);
  }

  return { queue, skippedExhausted, skippedNoRefSupport };
}

export function summarizeQuotaTotals(entries: ProviderQuotaEntry[]): {
  textRemaining: number;
  textLimit: number;
  imageRemaining: number;
  imageLimit: number;
  textUsedToday: number;
  imageUsedToday: number;
  liveTextRemaining: number;
  liveTextLimit: number;
  liveImageRemaining: number;
  liveImageLimit: number;
  readyTextProviders: number;
  readyImageProviders: number;
  exhaustedCount: number;
  liveProvidersCount: number;
} {
  let textRemaining = 0;
  let textLimit = 0;
  let imageRemaining = 0;
  let imageLimit = 0;
  let textUsedToday = 0;
  let imageUsedToday = 0;
  let liveTextRemaining = 0;
  let liveTextLimit = 0;
  let liveImageRemaining = 0;
  let liveImageLimit = 0;
  let readyTextProviders = 0;
  let readyImageProviders = 0;
  let exhaustedCount = 0;
  let liveProvidersCount = 0;

  for (const e of entries) {
    if (!e.configured) continue;
    if (e.source === "live") liveProvidersCount += 1;
    if (e.status === "exhausted" || e.status === "cooldown") exhaustedCount += 1;
    if (e.kind === "text") {
      textUsedToday += e.usedToday;
      if (e.source !== "unlimited") {
        textRemaining += e.remaining;
        textLimit += e.dailyLimit;
      }
      if (e.source === "live" && typeof e.liveRemainingRequests === "number" && typeof e.liveLimitRequests === "number") {
        liveTextRemaining += e.liveRemainingRequests;
        liveTextLimit += e.liveLimitRequests;
      }
      if (e.status !== "exhausted" && e.status !== "cooldown") readyTextProviders += 1;
    } else {
      imageUsedToday += e.usedToday;
      if (e.source !== "unlimited") {
        imageRemaining += e.remaining;
        imageLimit += e.dailyLimit;
      }
      if (e.source === "live" && typeof e.liveRemainingRequests === "number" && typeof e.liveLimitRequests === "number") {
        liveImageRemaining += e.liveRemainingRequests;
        liveImageLimit += e.liveLimitRequests;
      }
      if (e.status !== "exhausted" && e.status !== "cooldown") readyImageProviders += 1;
    }
  }

  return {
    textRemaining,
    textLimit,
    imageRemaining,
    imageLimit,
    textUsedToday,
    imageUsedToday,
    liveTextRemaining,
    liveTextLimit,
    liveImageRemaining,
    liveImageLimit,
    readyTextProviders,
    readyImageProviders,
    exhaustedCount,
    liveProvidersCount,
  };
}

export function buildIdentityLockSummary(params: {
  styleName?: string;
  characterNames?: string[];
  environmentName?: string;
  seed?: number;
  hasCharacterRefs?: boolean;
  refMode?: string;
}): string {
  const parts: string[] = [];
  if (params.characterNames && params.characterNames.length > 0) {
    parts.push(`الشخصيات: ${params.characterNames.slice(0, 3).join("، ")}`);
  }
  if (params.environmentName) {
    parts.push(`المكان: ${params.environmentName}`);
  }
  if (params.styleName) {
    parts.push(`الأسلوب مقفل`);
  }
  if (typeof params.seed === "number" && Number.isFinite(params.seed)) {
    parts.push(`seed:${params.seed}`);
  }
  if (params.hasCharacterRefs) {
    parts.push(
      params.refMode && !isReferenceVisualMode(params.refMode)
        ? `وصف نصي فقط (${params.refMode})`
        : `مراجع بصرية مرفقة`,
    );
  }
  return parts.join(" · ") || "هوية الأسلوب والشخصيات مقفلة";
}
