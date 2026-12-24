import type { KnowledgeWork } from "../types/studio";
import { buildManhwaCraftRagPack } from "./manhwaCraftRag";
import { buildMegaLegalCorpus } from "./megaLegalCorpus";

export interface RagSnippet {
  workId: string;
  title: string;
  licenseName: string;
  assetType: KnowledgeWork["assetType"];
  yearAndOrigin: string;
  text: string;
  imageDataUrl?: string | null;
  score: number;
}

const CROSS_LINGUAL_CONCEPTS: [string[], string[]][] = [
  [
    ["ستايل", "أسلوب", "رسم", "نوتان", "تحبير", "ألوان", "تناسق", "style", "notan", "palette", "cel", "anti-plastic"],
    ["style_guide", "style", "notan", "value", "chroma", "lineart", "cel shading", "palette", "munsell", "dow", "speed"],
  ],
  [
    ["قالب", "قوالب", "صفحة", "بناء صفحة", "خطوات", "تخطيط", "انتقال", "ربط", "منظور", "template", "layout", "page", "perspective", "gutter"],
    ["page_templates", "template", "layout", "page", "steps", "transition", "perspective", "framing", "headroom", "cole", "crane"],
  ],
  [
    ["نجاح", "قصة نجاح", "صعود", "عصامي", "من الصفر", "بناء", "بقاء", "مخترع", "success", "self made", "survival", "base building", "inventor", "rise"],
    ["success", "survival", "base building", "self made", "discipline", "engineering", "crafting", "robinson crusoe", "franklin", "mysterious island", "hayy"],
  ],
  [
    ["رعب", "كابوس", "أشباح", "قوطي", "جنون", "لعنة", "دراكولا", "شبح", "horror", "gothic", "cosmic dread", "cursed", "phantom", "nightmare", "vampire"],
    ["horror", "gothic", "cosmic dread", "nightmare", "vampire", "ghost", "dracula", "poe", "carmilla", "jekyll", "king in yellow", "phantom"],
  ],
  [["انتقام", "ثأر", "revenge", "vengeance", "betrayal", "خيانة"], ["revenge", "vengeance", "betray", "monte cristo", "tragedy", "wrath", "drama"]],
  [["عودة بالزمن", "تراجع", "زمن", "regression", "time", "loop", "second chance", "past"], ["regression", "time", "loop", "second chance", "fate", "memory"]],
  [["صياد", "بوابة", "زنزانة", "وحش", "غارة", "hunter", "dungeon", "gate", "raid", "boss", "monster"], ["hunter", "dungeon", "gate", "raid", "boss", "survival", "rank", "beowulf"]],
  [["موريم", "فنون قتال", "طائفة", "معلم", "تشي", "murim", "martial", "sect", "qi", "kung fu"], ["murim", "martial", "sword", "qi", "sect", "master", "duel", "cultivation", "journey to the west", "water margin"]],
  [["ظلام", "داكن", "ليل", "رماد", "رعب", "dark", "gothic", "shadow", "ash", "night", "horror"], ["dark", "gothic", "shadow", "night", "horror", "macabre", "poe", "crypt", "gloom", "dread"]],
  [["غموض", "لغز", "سر", "تحقيق", "دليل", "ذكاء", "عبقرية", "لصوصية", "mystery", "suspense", "secret", "detective", "clue", "genius", "heist", "lupin"], ["mystery", "suspense", "secret", "thriller", "detective", "enigma", "conspiracy", "clue", "dread", "genius", "heist", "arsene lupin", "moonstone"]],
  [["فانتازيا", "سحر", "أسطورة", "تراث", "فولكلور", "قدرة", "قوة", "fantasy", "myth", "folklore", "magic", "power", "ability"], ["fantasy", "myth", "folklore", "legend", "magic", "power", "cost", "supernatural", "volsunga", "antarah"]],
  [["قلعة", "مرصد", "برج", "مدينة", "معمار", "castle", "citadel", "tower", "observatory", "architecture"], ["castle", "citadel", "tower", "cathedral", "fortress", "palace", "architecture", "ruins", "gate", "perspective"]],
  [["قتال", "سيف", "معركة", "ساموراي", "حرب", "حروب", "ضربة", "أكشن", "battle", "sword", "fight", "action", "warrior", "samurai", "impact", "war"], ["battle", "sword", "warrior", "samurai", "armor", "combat", "duel", "action", "speed lines", "impact", "choreography", "war", "siege", "three kingdoms", "clausewitz"]],
  [["درامي", "مأساة", "صراع", "حزن", "عاطفة", "drama", "tragedy", "conflict", "emotion"], ["drama", "tragedy", "conflict", "fate", "sorrow", "honor", "sacrifice", "emotion", "subtext"]],
  [["حبر", "تظليل", "لوحة", "منظور", "ink", "engraving", "woodblock", "painting", "illustration", "lineart"], ["ink", "engraving", "woodblock", "etching", "illustration", "lineart", "cel shading", "chiaroscuro", "rim light", "hokusai"]],
  [["شخصية", "زوايا", "ورقة", "تصميم", "بورتريه", "تشريح", "character", "turnaround", "silhouette", "sheet", "design", "anatomy"], ["character", "turnaround", "silhouette", "design", "sheet", "model sheet", "voice", "anatomy", "bridgman", "vanderpoel"]],
  [["وجه", "تعبير", "عيون", "نظرة", "غضب", "صدمة", "ابتسامة", "face", "expression", "eyes", "acting", "shock", "angry"], ["face", "expression", "eyes", "emotion", "acting", "micro-expressions", "vanderpoel"]],
  [["حوار", "مونولوج", "فقاعة", "صمت", "إيقاع", "تكوين", "فراغ", "dialogue", "monologue", "pacing", "framing", "composition", "bubble"], ["dialogue", "monologue", "subtext", "pacing", "vertical", "framing", "composition", "headroom", "negative space", "dow"]],
  [["بداية", "افتتاحية", "خطاف", "نهاية", "تشويق", "فصل", "hook", "cold open", "cliffhanger", "ending"], ["cold open", "hook", "cliffhanger", "ending", "pacing"]],
  [["حركة", "مطاردة", "قفز", "سرعة", "زخم", "ارتداد", "motion", "chase", "parkour", "momentum", "kinetic"], ["motion", "kinetic", "chase", "momentum", "follow-through", "anticipation", "vertical", "speed", "hokusai", "bridgman"]],
  [["إضاءة", "ضوء", "ظلام", "ظل", "ضباب", "رمبرانت", "lighting", "chiaroscuro", "rembrandt", "fog", "rim", "shadow"], ["lighting", "chiaroscuro", "rembrandt", "rim light", "fog", "backlit", "contrast", "color", "notan"]],
  [["علم", "فيزياء", "بصريات", "عدسة", "تشريح", "ميكانيكا", "هندسة", "طبيعة", "science", "physics", "optics", "anatomy", "engineering"], ["science", "physics", "optics", "refraction", "anatomy", "biomechanics", "engineering", "biology", "ecology", "newton"]],
  [["خداع", "مكر", "تضليل", "جاسوس", "فخ", "حرب نفسية", "مناورة", "تلاعب", "deception", "trap", "bluff", "spy", "strategy", "sun tzu"], ["deception", "strategy", "misdirection", "trap", "bluff", "spy", "intrigue", "psychology", "unreliable", "sun tzu", "kalila", "lupin"]],
  [["مال", "اقتصاد", "ثروة", "دين", "تجارة", "سوق", "بنك", "عملة", "احتكار", "ندرة", "money", "economics", "debt", "trade", "wealth", "market"], ["economics", "money", "debt", "trade", "wealth", "market", "scarcity", "monopoly", "ledger", "coins", "ibn khaldun", "smith"]],
  [["دراسة", "بحث", "مكتبة", "أرشيف", "استنتاج", "تحقيق", "تعلم", "تدريب", "study", "research", "deduction", "archive", "holmes"], ["study", "research", "deduction", "clue", "detective", "archive", "mastery", "interrogation", "holmes", "musashi"]],
  [["خيال علمي", "آلة", "تكنولوجيا", "مداري", "زمن", "scifi", "technology", "paradox", "future"], ["scifi", "technology", "paradox", "time", "architecture", "verne", "wells"]],
  [["تنين", "مخلوق", "وحش", "أجنحة", "حراشف", "dragon", "beast", "creature", "wings", "scales"], ["dragon", "beast", "creature", "monster", "ecology", "wings", "scales", "fantasy", "biomechanics", "gilgamesh"]],
  [["هجين", "دمج", "مبتكر", "fusion", "hybrid", "cross-domain"], ["fusion", "hybrid", "هجين", "دمج", "قسم جديد"]],
];

export function isLegacyNasaWork(work: Pick<KnowledgeWork, "sourceKind" | "title" | "creator" | "sourceUrl" | "licenseUrl" | "tags">): boolean {
  const hay = `${work.sourceKind || ""} ${work.title || ""} ${work.creator || ""} ${work.sourceUrl || ""} ${work.licenseUrl || ""} ${(work.tags || []).join(" ")}`.toLowerCase();
  return hay.includes("nasa");
}

const KNOWN_FAKE_SHA_PREFIXES = [
  "a1c0de11",
  "b2d0fe22",
  "c3e1aa33",
  "f0510a00",
  "7b21c44e",
  "3d90a17c",
  "99a1e30b",
  "0000000000000000",
];

const DUPLICATE_LEGACY_IDS = new Set(["kw-book-odyssey-variations"]);

const QUARANTINED_PERMISSIONS: KnowledgeWork["permissions"] = {
  storeFull: false,
  analyze: false,
  retrieveInGeneration: false,
  derivatives: false,
  republish: false,
};

export function isValidRealSha256(hash: string | undefined | null): boolean {
  const clean = (hash || "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(clean)) return false;
  if (KNOWN_FAKE_SHA_PREFIXES.some((prefix) => clean.startsWith(prefix))) return false;
  if (/0{20,}/.test(clean)) return false;
  if (/^(.)\1{15,}/.test(clean)) return false;
  return true;
}

export function isDirectSourceUrl(rawUrl: string | undefined | null): boolean {
  const clean = (rawUrl || "").trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    const p = parsed.pathname.toLowerCase();
    if (host === "example.org" || host.endsWith(".example.org")) return false;
    if (host.includes("archive.org") && (p === "/search" || p.startsWith("/search/"))) return false;
    if (
      host.includes("creativecommons.org") &&
      (p.startsWith("/licenses") || p.startsWith("/publicdomain") || p.startsWith("/share-your-work"))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function canonicalizeSourceUrl(rawUrl: string | undefined | null): string {
  const clean = (rawUrl || "").trim();
  if (!isDirectSourceUrl(clean)) return "";
  try {
    const parsed = new URL(clean);
    parsed.hash = "";
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${pathname}`;
  } catch {
    return "";
  }
}

export function getApprovalBlockers(w: KnowledgeWork): string[] {
  const blockers: string[] = [];
  if (w.revokedAt || w.rightsStatus === "revoked") {
    blockers.push("تم سحب أو إزالة الترخيص");
    return blockers;
  }
  if (w.ocrNeedsReview) {
    blockers.push("ملف مصوّر/ممسوح ضوئيًا (OCR) يحتاج مراجعة يدوية للنص قبل الفهرسة والاسترجاع");
  }
  if (isLegacyNasaWork(w)) {
    blockers.push("مصدر NASA قديم مستبعد");
  }
  if (w.verificationStatus === "mismatch") {
    blockers.push("تعارض مع رابط المصدر (العنوان/المؤلف لا يطابق السجل)");
  } else if (w.verificationStatus === "copyrighted") {
    blockers.push("مادة محمية بحقوق نشر نشطة");
  }

  const isInternalOrSeries =
    w.originType === "internal_authored" || w.originType === "series_bible";

  if (!isInternalOrSeries) {
    if (w.verificationStatus !== "verified") {
      blockers.push("المصدر غير متحقق منه بعد");
    }
    if (!isDirectSourceUrl(w.sourceUrl)) {
      blockers.push("رابط المصدر مفقود أو رابط بحث/رخصة غير مباشر");
    }
    if (!w.licenseUrl || !w.licenseUrl.trim()) {
      blockers.push("رابط نص الرخصة مفقود");
    }
    if (/\bcc\s*by\b/i.test(w.licenseName || "") && !w.requiredAttribution?.trim()) {
      blockers.push("نص النسبة المطلوب لترخيص CC BY مفقود");
    }
    if (w.usPublicDomainStatus === "copyrighted" || w.jordanPublicDomainStatus === "copyrighted") {
      blockers.push("محمي بحقوق النشر في الأردن أو الولايات المتحدة");
    } else if (
      w.usPublicDomainStatus === "uncertain" ||
      w.jordanPublicDomainStatus === "uncertain"
    ) {
      blockers.push("حالة الملك العام غير مؤكدة في الأردن أو الولايات المتحدة");
    }
  }

  if (!w.hasFullText && !w.imageDataUrl) {
    blockers.push("لا يوجد ملف نصي كامل أو صورة مخزّنة محليًا (وصف فقط)");
  }
  if (!isValidRealSha256(w.sha256)) {
    blockers.push("لا توجد بصمة SHA-256 حقيقية محسوبة من بايتات ملف محلي");
  }
  return blockers;
}

export interface KnowledgeLibraryStats {
  total: number;
  approvedEligible: number;
  pending: number;
  restricted: number;
  rejected: number;
  revoked: number;
  unverified: number;
  mismatchOrCopyrighted: number;
  withFullText: number;
  withRealHash: number;
  withImage: number;
  activeRagText: number;
  activeRagVisual: number;
  activeFusion: number;
}

export function computeKnowledgeStats(library: KnowledgeWork[]): KnowledgeLibraryStats {
  const list = Array.isArray(library) ? library : [];
  let approvedEligible = 0;
  let pending = 0;
  let restricted = 0;
  let rejected = 0;
  let revoked = 0;
  let unverified = 0;
  let mismatchOrCopyrighted = 0;
  let withFullText = 0;
  let withRealHash = 0;
  let withImage = 0;
  let activeRagText = 0;
  let activeRagVisual = 0;
  let activeFusion = 0;

  for (const k of list) {
    const eligible = isEligibleForRag(k);
    if (eligible) approvedEligible += 1;
    if (k.rightsStatus === "pending") pending += 1;
    if (k.rightsStatus === "restricted") restricted += 1;
    if (k.rightsStatus === "rejected") rejected += 1;
    if (k.rightsStatus === "revoked" || Boolean(k.revokedAt)) revoked += 1;
    if (k.verificationStatus !== "verified") unverified += 1;
    if (k.verificationStatus === "mismatch" || k.verificationStatus === "copyrighted") {
      mismatchOrCopyrighted += 1;
    }
    if (k.hasFullText === true) withFullText += 1;
    if (isValidRealSha256(k.sha256)) withRealHash += 1;
    if (Boolean(k.imageDataUrl)) withImage += 1;
    if (eligible) {
      if (k.assetType === "text" || k.assetType === "metadata" || k.assetType === "reference" || k.assetType === "fusion") {
        activeRagText += 1;
      }
      if (k.assetType === "image" || k.assetType === "reference" || (k.assetType === "fusion" && Boolean(k.imageDataUrl))) {
        activeRagVisual += 1;
      }
      if (k.assetType === "fusion") activeFusion += 1;
    }
  }

  return {
    total: list.length,
    approvedEligible,
    pending,
    restricted,
    rejected,
    revoked,
    unverified,
    mismatchOrCopyrighted,
    withFullText,
    withRealHash,
    withImage,
    activeRagText,
    activeRagVisual,
    activeFusion,
  };
}

function enforceStrictStatus(item: KnowledgeWork): KnowledgeWork {
  const cleanedSha = isValidRealSha256(item.sha256) ? item.sha256.trim().toLowerCase() : "";
  const hasFullText = Boolean(item.hasFullText) && Boolean(cleanedSha);
  const normalized: KnowledgeWork = {
    ...item,
    sha256: cleanedSha,
    hasFullText,
  };

  if (normalized.revokedAt || normalized.rightsStatus === "revoked") {
    return {
      ...normalized,
      rightsStatus: "revoked",
      permissions: { ...QUARANTINED_PERMISSIONS },
      excerptOrNotes: "",
    };
  }
  if (normalized.verificationStatus === "mismatch" || normalized.verificationStatus === "copyrighted") {
    return {
      ...normalized,
      rightsStatus: "rejected",
      permissions: { ...QUARANTINED_PERMISSIONS },
    };
  }
  if (normalized.rightsStatus === "rejected" || normalized.rightsStatus === "restricted") {
    return {
      ...normalized,
      permissions: { ...QUARANTINED_PERMISSIONS },
    };
  }
  const blockers = getApprovalBlockers(normalized);
  if (normalized.rightsStatus === "approved" && blockers.length > 0) {
    return {
      ...normalized,
      rightsStatus: "pending",
      permissions: { ...QUARANTINED_PERMISSIONS },
      verificationIssues: Array.from(new Set([...(normalized.verificationIssues || []), ...blockers])),
    };
  }
  if (normalized.rightsStatus !== "approved") {
    return {
      ...normalized,
      permissions: { ...QUARANTINED_PERMISSIONS },
    };
  }
  return normalized;
}

/**
 * Cleans legacy NASA entries, drops duplicate records (by ID and canonical source URL),
 * strips fake placeholder SHA-256 hashes, refreshes built-in audit metadata, and
 * quarantines any entry that fails strict verification checks.
 */
export function sanitizeAndUpgradeKnowledgeLibrary(library: KnowledgeWork[]): KnowledgeWork[] {
  const cleanedInput = (Array.isArray(library) ? library : []).filter(
    (item) => item && !isLegacyNasaWork(item) && !DUPLICATE_LEGACY_IDS.has(item.id),
  );

  const canonicalPack = [...buildManhwaCraftRagPack(), ...buildMegaLegalCorpus()];
  const canonicalById = new Map<string, KnowledgeWork>();
  for (const c of canonicalPack) canonicalById.set(c.id, c);

  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const deduped: KnowledgeWork[] = [];

  for (let idx = 0; idx < cleanedInput.length; idx++) {
    const raw = cleanedInput[idx];
    const id = raw.id || `kw-${idx}`;
    if (seenIds.has(id)) continue;

    const canonical = canonicalById.get(id);
    const hasRealBackedFile = Boolean(raw.hasFullText && isValidRealSha256(raw.sha256));
    const hasRealBackedImage = Boolean(raw.imageDataUrl && isValidRealSha256(raw.sha256));
    const canonicalBlocked =
      canonical?.rightsStatus === "rejected" ||
      canonical?.verificationStatus === "mismatch" ||
      canonical?.verificationStatus === "copyrighted";
    const preserveUserApproved = Boolean(
      canonical &&
        !canonicalBlocked &&
        raw.rightsStatus === "approved" &&
        !raw.revokedAt &&
        (hasRealBackedFile || hasRealBackedImage),
    );
    const merged: KnowledgeWork = canonical
      ? {
          ...canonical,
          // Keep downloaded real file/hash, indexing metadata, and user approval/revocation if valid
          sha256: isValidRealSha256(raw.sha256) ? raw.sha256 : canonical.sha256,
          hasFullText: hasRealBackedFile ? true : canonical.hasFullText,
          filePath: hasRealBackedFile ? raw.filePath : canonical.filePath,
          byteSize: hasRealBackedFile ? raw.byteSize : canonical.byteSize,
          chunksCount:
            hasRealBackedFile && typeof raw.chunksCount === "number"
              ? raw.chunksCount
              : canonical.chunksCount,
          indexedModel: hasRealBackedFile ? raw.indexedModel || canonical.indexedModel : canonical.indexedModel,
          indexedAt: hasRealBackedFile ? raw.indexedAt || canonical.indexedAt : canonical.indexedAt,
          imageDataUrl: raw.imageDataUrl ?? canonical.imageDataUrl,
          rightsStatus:
            raw.rightsStatus === "revoked" || raw.rightsStatus === "rejected" || raw.rightsStatus === "restricted"
              ? raw.rightsStatus
              : preserveUserApproved
                ? "approved"
                : canonical.rightsStatus,
          verificationStatus: preserveUserApproved && raw.verificationStatus === "verified"
            ? "verified"
            : canonical.verificationStatus,
          usPublicDomainStatus:
            preserveUserApproved &&
            canonical.usPublicDomainStatus !== "copyrighted" &&
            raw.usPublicDomainStatus
              ? raw.usPublicDomainStatus
              : canonical.usPublicDomainStatus,
          jordanPublicDomainStatus:
            preserveUserApproved &&
            canonical.jordanPublicDomainStatus !== "copyrighted" &&
            raw.jordanPublicDomainStatus
              ? raw.jordanPublicDomainStatus
              : canonical.jordanPublicDomainStatus,
          verificationIssues: preserveUserApproved ? raw.verificationIssues || [] : canonical.verificationIssues,
          reviewedAt: preserveUserApproved ? raw.reviewedAt || canonical.reviewedAt : canonical.reviewedAt,
          reviewerName: preserveUserApproved ? raw.reviewerName || canonical.reviewerName : canonical.reviewerName,
          revokedAt: raw.revokedAt || canonical.revokedAt,
          excerptOrNotes: raw.rightsStatus === "revoked" || raw.revokedAt ? "" : canonical.excerptOrNotes,
          permissions: preserveUserApproved
            ? raw.permissions
            : canonical.permissions,
        }
      : raw;

    const canonUrl = canonicalizeSourceUrl(merged.sourceUrl);
    if (canonUrl && seenUrls.has(canonUrl)) continue;

    seenIds.add(id);
    if (canonUrl) seenUrls.add(canonUrl);
    deduped.push(enforceStrictStatus(merged));
  }

  const additions: KnowledgeWork[] = [];
  for (const canonical of canonicalPack) {
    if (seenIds.has(canonical.id)) continue;
    const canonUrl = canonicalizeSourceUrl(canonical.sourceUrl);
    if (canonUrl && seenUrls.has(canonUrl)) continue;
    seenIds.add(canonical.id);
    if (canonUrl) seenUrls.add(canonUrl);
    additions.push(enforceStrictStatus(canonical));
  }

  return [...additions, ...deduped];
}

function expandTokens(rawText: string): string[] {
  const base = rawText
    .toLowerCase()
    .split(/[\s،,.;:!?()«»"'\-_/|\\[\]]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const expanded = new Set<string>(base);
  for (const [triggers, synonyms] of CROSS_LINGUAL_CONCEPTS) {
    if (triggers.some((tr) => base.some((b) => b.includes(tr)) || rawText.toLowerCase().includes(tr))) {
      for (const s of synonyms) expanded.add(s);
    }
  }
  return [...expanded];
}

export function isEligibleForRag(w: KnowledgeWork): boolean {
  if (!w) return false;
  if (w.rightsStatus !== "approved") return false;
  if (w.permissions?.retrieveInGeneration !== true) return false;
  if (w.revokedAt) return false;
  if (isLegacyNasaWork(w)) return false;
  if (getApprovalBlockers(w).length > 0) return false;
  return w.excerptOrNotes.trim().length > 0 || Boolean(w.imageDataUrl);
}

/**
 * Smart bilingual (Arabic/English) retrieval STRICTLY from verified, approved,
 * non-revoked knowledge entries with real downloaded file SHA-256 and explicit
 * `retrieveInGeneration: true`. Quarantined (pending/restricted/rejected/revoked/unverified/no-file)
 * works never leak into prompts.
 */
export function retrieveApprovedContext(
  library: KnowledgeWork[],
  queryText: string,
  maxItems = 4,
  kind: "all" | "text" | "visual" | "fusion" = "all",
): RagSnippet[] {
  const eligible = (Array.isArray(library) ? library : []).filter((w) => {
    if (!isEligibleForRag(w)) return false;
    if (kind === "visual") {
      return w.assetType === "image" || w.assetType === "reference" || (w.assetType === "fusion" && Boolean(w.imageDataUrl));
    }
    if (kind === "text") {
      return w.assetType === "text" || w.assetType === "metadata" || w.assetType === "reference" || w.assetType === "fusion";
    }
    if (kind === "fusion") {
      return w.assetType === "fusion";
    }
    return true;
  });

  if (eligible.length === 0) return [];

  const tokens = expandTokens(queryText);

  const scored = eligible.map((work) => {
    const tagStr = (work.tags || []).join(" ");
    const domainStr = work.domain || "";
    const haystack = `${work.title} ${work.creator} ${domainStr} ${work.yearAndOrigin} ${tagStr} ${work.excerptOrNotes}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (tok.length >= 3 && haystack.includes(tok)) {
        score += 1;
        if (work.title.toLowerCase().includes(tok) || tagStr.toLowerCase().includes(tok)) {
          score += 0.6;
        }
        if (domainStr && (domainStr === tok || domainStr.includes(tok))) {
          score += domainStr === tok ? 2.0 : 0.75;
        }
      }
    }
    // Slight preference for style guides, page templates, rich visual refs, and hybrid fusions
    if (work.domain === "style_guide" || work.domain === "page_templates") score += 0.55;
    if (work.assetType === "fusion") score += 0.65;
    if (work.imageDataUrl) score += 0.45;
    if (work.autoDiscovered) score += 0.25;
    if (work.excerptOrNotes.trim().length > 40) score += 0.2;

    return {
      workId: work.id,
      title: work.title,
      licenseName: work.licenseName,
      assetType: work.assetType,
      yearAndOrigin: work.yearAndOrigin,
      text: work.excerptOrNotes.slice(0, 520),
      imageDataUrl: work.imageDataUrl || null,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxItems);
}

export function retrieveApprovedVisualContext(
  library: KnowledgeWork[],
  queryText: string,
  maxItems = 2,
): RagSnippet[] {
  return retrieveApprovedContext(library, queryText, maxItems, "visual");
}

export interface CompressedImageResult {
  compressedDataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  mimeType: string;
}

function estimateBase64Bytes(dataUrl: string): number {
  const idx = dataUrl.indexOf(",");
  if (idx === -1) return 0;
  const b64 = dataUrl.slice(idx + 1);
  return Math.floor((b64.length * 3) / 4);
}

/**
 * Compresses any fetched or uploaded reference image via HTML5 Canvas into a
 * compact WebP (or JPEG fallback) data URL to keep project storage fast & lean.
 */
export async function compressImageDataUrl(
  rawDataUrl: string,
  maxDim = 512,
  quality = 0.72,
): Promise<CompressedImageResult> {
  const originalBytes = estimateBase64Bytes(rawDataUrl);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
    el.src = rawDataUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("CANVAS_UNAVAILABLE");
  }
  ctx.drawImage(img, 0, 0, width, height);

  let mimeType = "image/webp";
  let compressedDataUrl = canvas.toDataURL("image/webp", quality);
  if (!compressedDataUrl.startsWith("data:image/webp")) {
    mimeType = "image/jpeg";
    compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  const compressedBytes = estimateBase64Bytes(compressedDataUrl);

  // If compression unexpectedly grew a tiny image, keep original
  if (originalBytes > 0 && compressedBytes >= originalBytes) {
    const origMime = rawDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);/)?.[1] || mimeType;
    return {
      compressedDataUrl: rawDataUrl,
      originalBytes,
      compressedBytes: originalBytes,
      width: img.naturalWidth || width,
      height: img.naturalHeight || height,
      mimeType: origMime,
    };
  }

  return {
    compressedDataUrl,
    originalBytes: originalBytes || compressedBytes,
    compressedBytes,
    width,
    height,
    mimeType,
  };
}
