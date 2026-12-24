import type {
  DetectedPanelObject,
  GraspArchetypeId,
  PanelQualityAudit,
  PropCategory,
  PropEntry,
  ScreenOverlaySpec,
  StoryboardPanel,
} from "../types/studio";

export interface GraspArchetypeSpec {
  id: GraspArchetypeId;
  labelAr: string;
  shortDescAr: string;
  directiveEn: string;
  contactShadowCueEn: string;
  safeAngleHintEn: string;
  keywords: RegExp;
}

/**
 * 6 research-backed physical Hand-Object Interaction (HOI) grasp archetypes
 * inspired by GraspDiffusion / HOIDiffusion / GraspDiff / GRIP:
 * specifying ONE clear contact mode & wrist orientation slashes extra-finger and
 * floating/melted prop artifacts compared to vague "holding" prompts.
 */
export const GRASP_ARCHETYPES: GraspArchetypeSpec[] = [
  {
    id: "pinch",
    labelAr: "قرص دقيق (إبهام وسبابة)",
    shortDescAr: "لساعة الجيب، التذكرة، المفتاح، أو العملة.",
    directiveEn: "thumb and index fingertip pinching object rim cleanly, remaining fingers loosely curled inward",
    contactShadowCueEn: "crisp contact shadow between fingertips and object edge",
    safeAngleHintEn: "3/4 side wrist view avoiding flat palm-toward-camera",
    keywords: /ساعة\s*جيب|تذكرة|مفتاح|عملة|دبوس|شارة|بطاقة|ختم|خاتم|pocket\s*watch|ticket|key|coin|badge|pin|card|ring/i,
  },
  {
    id: "palm-cradle",
    labelAr: "احتضان الكف",
    shortDescAr: "للهاتف المضيء، البوصلة، أو الدفتر الصغير.",
    directiveEn: "open palm cradling underside of device, thumb along side edge, screen clear of fingers",
    contactShadowCueEn: "tight contact shadow across palm crease and device back",
    safeAngleHintEn: "slight upward 3/4 tilt revealing clean edge silhouette",
    keywords: /هاتف|موبايل|جوال|شاشة|بوصلة|دفتر|مذكرة|جهاز|phone|smartphone|screen|compass|notebook|journal|device/i,
  },
  {
    id: "power-grip",
    labelAr: "قبضة كاملة محكمة",
    shortDescAr: "للكشاف اليدوي، الحقيبة، السلاح، أو المقبض.",
    directiveEn: "four fingers wrapped cleanly around cylindrical handle with thumb locked over top knuckle",
    contactShadowCueEn: "firm indentation and dark AO crease along wrapped knuckles",
    safeAngleHintEn: "side-diagonal angle hiding complex palm seams",
    keywords: /كشاف|مصباح|فانوس|حقيبة|سيف|خنجر|مسدس|مقبض|عصا|flashlight|torch|lantern|bag|sword|dagger|handle|grip/i,
  },
  {
    id: "flat-brace",
    labelAr: "إسناد مستوٍ على سطح",
    shortDescAr: "لوضع اليد على حافة خرسانية أو جدار أو طاولة.",
    directiveEn: "relaxed palm planted flat against solid edge/surface for balance, fingers gently spaced",
    contactShadowCueEn: "dark contact shadow directly beneath palm heel and fingertips",
    safeAngleHintEn: "low-oblique contact angle showing flush plane meeting",
    keywords: /يستند|حافة|جدار|طاولة|مكتب|بلاط|زجاج|باب|brace|lean|wall|ledge|desk|table|glass|door|concrete/i,
  },
  {
    id: "paper-edge",
    labelAr: "حافة الورق السفلية",
    shortDescAr: "للملف الورقي، الخريطة، أو الوثيقة الرسمية.",
    directiveEn: "hand holding lower corner/edge of paper file lightly without covering printed surface",
    contactShadowCueEn: "subtle paper bend and thin thumb shadow on corner margin",
    safeAngleHintEn: "angled chest-height view separating thumb from torso folds",
    keywords: /ملف|ورق|وثيقة|تقرير|خريطة|مخطط|رسالة|صورة|file|dossier|paper|document|report|map|photo|letter/i,
  },
  {
    id: "rest",
    labelAr: "سكون طبيعي (بلا حمل)",
    shortDescAr: "تبقى اليد فارغة مسترخية بجانب الجسم أو في الجيب.",
    directiveEn: "empty relaxed hand resting naturally at side or tucked inside coat pocket",
    contactShadowCueEn: "clean silhouette separated from coat folds",
    safeAngleHintEn: "relaxed asymmetrical arm drop",
    keywords: /بدون|فارغ|سكون|جيب|relax|empty|rest|pocket/i,
  },
];

export function getGraspArchetypeById(id?: GraspArchetypeId): GraspArchetypeSpec | undefined {
  if (!id) return undefined;
  return GRASP_ARCHETYPES.find((g) => g.id === id);
}

export function inferGraspArchetypeForPropOrAction(
  text: string,
  propCategory?: PropCategory,
): GraspArchetypeSpec {
  const clean = (text || "").trim();
  for (const g of GRASP_ARCHETYPES) {
    if (g.id !== "rest" && g.keywords.test(clean)) return g;
  }
  if (propCategory === "timepiece") return getGraspArchetypeById("pinch")!;
  if (propCategory === "device") return getGraspArchetypeById("palm-cradle")!;
  if (propCategory === "document" || propCategory === "evidence") {
    return getGraspArchetypeById("paper-edge")!;
  }
  if (propCategory === "weapon" || propCategory === "bag") {
    return getGraspArchetypeById("power-grip")!;
  }
  return getGraspArchetypeById("rest")!;
}

/**
 * Produces a lean 12–18 word canonical text specification for a prop
 * (Size + Material + Color + Distinctive Mark) so secondary props do NOT burn
 * image reference slots needed for face, outfit, environment, and previous panel.
 */
export function formatCompactCanonicalPropSpec(prop: PropEntry): string {
  if (prop.compactSpec?.trim()) {
    return prop.compactSpec.trim().split(/\s+/).slice(0, 18).join(" ");
  }
  const vs = prop.visualSpec;
  const parts = [
    vs?.scaleAndSize,
    vs?.materialAndFinish,
    vs?.colorPalette,
    vs?.distinctiveMarks,
    vs?.shapeAndParts,
  ]
    .map((x) => (x || "").trim())
    .filter((x) => x.length >= 2);

  if (parts.length > 0) {
    return parts.join(", ").split(/\s+/).slice(0, 18).join(" ");
  }
  const fallback = (prop.englishDesc || prop.description || prop.name || "").trim();
  return fallback.split(/\s+/).slice(0, 18).join(" ");
}

/**
 * Text-only by default! Attaches a prop image reference ONLY when:
 * - the prop actually has a visual ref AND
 * - either it is explicitly pinned for every panel (`useVisualRefInHeroOnly === false`)
 * - or the current panel is a hero close-up focusing on the prop/detail.
 */
export function shouldAttachPropVisualRef(
  prop: PropEntry,
  panel: Pick<StoryboardPanel, "shotType" | "action">,
): boolean {
  if (!prop.referenceUrl) return false;
  if (prop.useVisualRefInHeroOnly === false) return true;
  if (prop.importance === "shared-generic") return false;
  const shotAndAction = `${panel.shotType || ""} ${panel.action || ""}`.toLowerCase();
  const isHeroCloseUp =
    /extreme[-_\s]?close|ecu|macro|close[-_\s]?up|\bcu\b|مقربة|قريبة جد|تفصيل|أرضية|يد/.test(
      shotAndAction,
    );
  const propMentioned = prop.name
    ? shotAndAction.includes(prop.name.toLowerCase()) ||
      prop.name
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length >= 4 && shotAndAction.includes(w))
    : false;
  return isHeroCloseUp && propMentioned;
}

/**
 * Concise "human artist & writer" anti-AI visual craft directive:
 * tapered ink lineweight hierarchy, hard-edge cel block shadows, dual-source colored
 * rim light, and subtle foreground occlusion depth — keeping text crisp & ultra-short.
 */
export function buildHumanArtistCraftCue(options?: {
  hasNightOrNoir?: boolean;
  isFlashback?: boolean;
}): string {
  const lightCue = options?.isFlashback
    ? "warm amber key light, soft dust haze, crisp memory vignette"
    : options?.hasNightOrNoir
      ? "hard-edge cel block shadows, dual-source lighting (cool blue back-rim + warm practical key)"
      : "hard-edge 2-tone cel shadows, crisp directional key light + subtle secondary rim";

  return `tapered ink lineweight (bold foreground contour, fine inner folds), ${lightCue}, foreground occlusion depth plane, clean simplified background perspective, zero plastic airbrush`;
}

export interface PrecisionPromptParts {
  subject: string;
  action: string;
  context: string;
  style: string;
  prompt: string;
  charCount: number;
}

/**
 * Builds a research-backed concise structured image prompt (~450–700 chars)
 * following SUBJECT + ACTION(HOI) + CONTEXT(compact props + landmarks) + STYLE
 * to cut cross-attention noise, raise multi-model fidelity, and save token cost.
 */
export function buildPrecisionPanelPrompt(params: {
  framingEn: string;
  subjectEn: string;
  actionEn: string;
  grasp?: GraspArchetypeSpec;
  compactPropsText?: string;
  landmarksEn?: string;
  lightingEn?: string;
  envNameEn?: string;
  styleLineEn?: string;
  retryBoostEn?: string;
  hasBlankScreenOrClock?: boolean;
}): PrecisionPromptParts {
  const trimTo = (s: string, max: number) => {
    const clean = s.replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    const cut = clean.slice(0, max);
    const sp = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf(" "));
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;\s]+$/, "").trim();
  };

  const subject = trimTo(params.subjectEn || "Lead character matching face/outfit ref", 320);
  const graspChunk =
    params.grasp && params.grasp.id !== "rest"
      ? `${params.grasp.directiveEn}; ${params.grasp.contactShadowCueEn}`
      : "one calm simple gesture, relaxed free second hand";
  const action = trimTo(
    `${params.framingEn}. ${params.actionEn}. Hands (2 arms, 5 fingers): ${graspChunk}`,
    255,
  );
  const contextParts = [
    params.hasBlankScreenOrClock ? "Blank clean dial/screen surface for overlay" : "",
    params.envNameEn ? `Setting: ${params.envNameEn}` : "",
    params.landmarksEn ? `Landmarks: ${params.landmarksEn}` : "",
    params.compactPropsText ? `Prop: ${params.compactPropsText}` : "",
    params.lightingEn ? `Light: ${params.lightingEn}` : "",
    params.retryBoostEn ? `Fix: ${params.retryBoostEn}` : "",
  ].filter(Boolean);
  const context = trimTo(contextParts.join(". "), 265);

  const isNight = /night|noir|dark|cold|blue|twilight|midnight|rain|ليل|ظلام|بارد|كحلي/i.test(
    `${params.lightingEn || ""} ${params.envNameEn || ""}`,
  );
  const baseCraft = buildHumanArtistCraftCue({ hasNightOrNoir: isNight });
  const style = trimTo(
    `${params.styleLineEn ? `${params.styleLineEn}; ` : ""}${baseCraft}, silent textless borderless illustration, clean uncluttered upper negative space`,
    190,
  );

  const prompt = [subject, action, context, style]
    .filter(Boolean)
    .join(". ")
    .replace(/\.\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

  return {
    subject,
    action,
    context,
    style,
    prompt,
    charCount: prompt.length,
  };
}

/**
 * Converts normalized Gemini spatial bounding box [ymin, xmin, ymax, xmax] (0..1000)
 * into safe CSS percentage coordinates.
 */
export function convertBox2dToPercent(
  box2d: [number, number, number, number],
): { xPercent: number; yPercent: number; widthPercent: number; heightPercent: number } {
  const clamp = (v: number) => Math.max(0, Math.min(1000, Number.isFinite(v) ? v : 0));
  const ymin = clamp(box2d[0]);
  const xmin = clamp(box2d[1]);
  const ymax = clamp(box2d[2]);
  const xmax = clamp(box2d[3]);
  const left = Math.min(xmin, xmax) / 10;
  const top = Math.min(ymin, ymax) / 10;
  const width = Math.max(4, Math.abs(xmax - xmin) / 10);
  const height = Math.max(4, Math.abs(ymax - ymin) / 10);
  return {
    xPercent: Number(Math.max(0, Math.min(96, left)).toFixed(2)),
    yPercent: Number(Math.max(0, Math.min(96, top)).toFixed(2)),
    widthPercent: Number(Math.max(4, Math.min(96 - Math.min(96, left), width)).toFixed(2)),
    heightPercent: Number(Math.max(4, Math.min(96 - Math.min(96, top), height)).toFixed(2)),
  };
}

/**
 * Snaps existing code-rendered screen/clock overlays onto matching auto-grounded
 * bounding boxes without mutating surrounding panel artwork.
 */
export function snapOverlaysToDetectedObjects(
  overlays: ScreenOverlaySpec[],
  detected: DetectedPanelObject[],
): { updated: ScreenOverlaySpec[]; snappedCount: number } {
  if (!overlays.length || !detected.length) {
    return { updated: overlays, snappedCount: 0 };
  }
  let snappedCount = 0;
  const usedIds = new Set<string>();

  const matchKindsForTemplate = (t: ScreenOverlaySpec["template"]): DetectedPanelObject["kind"][] => {
    if (t === "clock") return ["clock_dial"];
    if (t === "chat" || t === "call" || t === "notification") return ["phone_screen", "monitor_screen"];
    if (t === "document") return ["document_page", "signboard"];
    if (t === "cctv" || t === "map") return ["monitor_screen", "phone_screen", "signboard"];
    return ["phone_screen", "monitor_screen", "clock_dial", "document_page"];
  };

  const updated = overlays.map((ov) => {
    const allowed = matchKindsForTemplate(ov.template);
    const best = detected
      .filter((d) => allowed.includes(d.kind) && !usedIds.has(d.id) && d.confidence >= 0.45)
      .sort((a, b) => b.confidence - a.confidence)[0];
    if (!best) return ov;
    usedIds.add(best.id);
    snappedCount += 1;
    const widthPct = Math.max(12, Math.min(88, best.widthPercent));
    return {
      ...ov,
      xPercent: best.xPercent,
      yPercent: best.yPercent,
      widthPercent: Number(widthPct.toFixed(1)),
      ...(ov.template !== "clock" ? { heightPercent: Number(best.heightPercent.toFixed(1)) } : {}),
    };
  });

  return { updated, snappedCount };
}

export interface EconomicalQcDecision {
  status: "accept" | "review" | "auto-retry";
  reasonAr: string;
  correctiveHintEn?: string;
}

/**
 * Smart economical QC policy:
 * - pass (>= 80): Accept immediately (zero extra image calls)
 * - warn (60–79): Keep image & flag quietly for user choice (saves cost)
 * - fail (< 60 or high-severity hands/grasp/outfit defect): Auto-retry MAX 1 time
 */
export function evaluateEconomicalQcPolicy(
  audit: PanelQualityAudit,
  autoRetryCount = 0,
): EconomicalQcDecision {
  const hasHighSeverityCritical = (audit.issues || []).some(
    (iss) =>
      iss.severity === "high" &&
      (iss.category === "hands" || iss.category === "outfit" || iss.category === "face"),
  );
  const badGrasp = audit.counts?.graspRealistic === false;
  const extraArms = Number(audit.counts?.armsPerPerson) > 2;
  const hasBakedBubble = audit.counts?.bakedForeignTextOrBubble === true;

  const isHardFail =
    audit.verdict === "fail" ||
    audit.score < 60 ||
    extraArms ||
    hasBakedBubble ||
    hasHighSeverityCritical ||
    (badGrasp && audit.score < 72);

  if (isHardFail && autoRetryCount < 1) {
    return {
      status: "auto-retry",
      reasonAr: hasBakedBubble
        ? "رُصدت فقاعة أو حروف مخبوزة داخل الصورة — جارٍ إعادة الرسم مرة واحدة بلا أي نصوص."
        : "رُصد عيب واضح — جارٍ إعادة المحاولة تلقائيًا مرة واحدة بتوجيه مصحَّح.",
      correctiveHintEn: hasBakedBubble
        ? "Pure textless artwork with ZERO speech bubbles, ZERO dialogue boxes, ZERO embedded letters or Korean/Chinese characters, clean empty sky/ceiling space."
        : audit.retryBoostHint?.trim() ||
          "Simplify pose to ONE active hand with clear physical grip & contact shadow, keep exactly 2 arms and 5 fingers, lock exact outfit colors from reference.",
    };
  }

  if (audit.verdict === "pass" && audit.score >= 80 && !hasHighSeverityCritical && !extraArms && !hasBakedBubble) {
    return {
      status: "accept",
      reasonAr: "لوحة سليمة ومعتمدة مباشرة.",
    };
  }

  return {
    status: "review",
    reasonAr:
      autoRetryCount >= 1 && isHardFail
        ? "استُنفدت الإعادة التلقائية الواحدة — يمكنك مراجعة اللوحة أو طلب إعادة يدوية موجهة."
        : "ملاحظات بسيطة — أُبقيت اللوحة لتوفير التكلفة ويمكنك قرار الإعادة يدويًا.",
  };
}
