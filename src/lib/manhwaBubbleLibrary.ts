import type {
  BubbleRegister,
  BubbleStylePresetId,
  DialogueBubble,
  TimelineMode,
} from "../types/studio";

export interface BubbleStylePresetSpec {
  id: BubbleStylePresetId;
  nameAr: string;
  shortLabelAr: string;
  category: "dialogue" | "emotion" | "dramatic" | "caption" | "hud" | "signature";
  descriptionAr: string;
  bestForAr: string;
  fill: string;
  stroke: string;
  text: string;
  accent?: string;
  glowShadow: string;
  strokeWidth: number;
  strokeDasharray?: string;
  fontAr: string;
  fontEn: string;
  fontWeight: number;
  ornament:
    | "none"
    | "linked-bridge"
    | "ominous-spikes"
    | "abyss-vortex"
    | "golden-sunburst"
    | "glass-hud"
    | "double-rule"
    | "petal-bokeh"
    | "impact-burst"
    | "void-scrim"
    | "dossier-stamp"
    | "clockwork-ticks";
  defaultKind?: DialogueBubble["kind"];
  defaultTail?: DialogueBubble["tail"];
  isDarkSurface: boolean;
  isSignature?: boolean;
}

export const MANHWA_BUBBLE_PRESETS: BubbleStylePresetSpec[] = [
  {
    id: "classic-oval",
    nameAr: "البيضاوي الكلاسيكي",
    shortLabelAr: "كلاسيكي",
    category: "dialogue",
    descriptionAr: "تعبئة بيضاء نقية وحد حبري رفيع مع ذيل منحني مدبب للحوار اليومي المتدفق.",
    bestForAr: "الحوار الطبيعي",
    fill: "#ffffff",
    stroke: "#181d27",
    text: "#141820",
    glowShadow: "0 3px 10px rgba(10,15,28,0.18)",
    strokeWidth: 1.65,
    fontAr: '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
    fontEn: '"Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif',
    fontWeight: 600,
    ornament: "none",
    defaultKind: "speech",
    isDarkSurface: false,
  },
  {
    id: "linked-sequence",
    nameAr: "السلسلة المترابطة",
    shortLabelAr: "مترابطة",
    category: "dialogue",
    descriptionAr: "فقاعة بيضاوية رشيقة متصلة بجسر ناعم للردود المتلاحقة والجمل المتتابعة.",
    bestForAr: "حوار متتابع",
    fill: "#fbfcff",
    stroke: "#1e293b",
    text: "#0f172a",
    accent: "#64748b",
    glowShadow: "0 3px 10px rgba(15,23,42,0.18)",
    strokeWidth: 1.55,
    fontAr: '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
    fontEn: '"Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif',
    fontWeight: 600,
    ornament: "linked-bridge",
    defaultKind: "speech",
    isDarkSurface: false,
  },
  {
    id: "ominous-spikes",
    nameAr: "هالة الأشواك المهددة",
    shortLabelAr: "أشواك رعب",
    category: "dramatic",
    descriptionAr: "قلب أبيض ناصع محاط بأشواك حبرية سوداء شعاعية كثيفة للصدمة والرهبة.",
    bestForAr: "صدمة / توتر",
    fill: "#ffffff",
    stroke: "#09090b",
    text: "#09090b",
    accent: "#111827",
    glowShadow: "0 4px 18px rgba(0,0,0,0.48)",
    strokeWidth: 1.5,
    fontAr: '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
    fontEn: '"Plus Jakarta Sans", sans-serif',
    fontWeight: 700,
    ornament: "ominous-spikes",
    defaultKind: "thought",
    defaultTail: "none",
    isDarkSurface: false,
  },
  {
    id: "noir-abyss",
    nameAr: "الدوامة المظلمة",
    shortLabelAr: "هاوية داكنة",
    category: "dramatic",
    descriptionAr: "تعبئة نيلية فحمية مع هالة متموجة وتوهج خافت ونص مضيء للتهديد الثقيل.",
    bestForAr: "تهديد / شرير",
    fill: "#0b0f1c",
    stroke: "#3b82f6",
    text: "#f1f5f9",
    accent: "#60a5fa",
    glowShadow: "0 0 22px rgba(37,99,235,0.42), 0 6px 18px rgba(0,0,0,0.72)",
    strokeWidth: 1.8,
    fontAr: '"Lalezar", "Alexandria", sans-serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 700,
    ornament: "abyss-vortex",
    defaultKind: "speech",
    defaultTail: "none",
    isDarkSurface: true,
  },
  {
    id: "golden-sunburst",
    nameAr: "الإشراقة الذهبية",
    shortLabelAr: "إشراقة ذهبية",
    category: "emotion",
    descriptionAr: "بيضاوي كريمي بإطار ذهبي مزدوج وأشعة شمسية ناعمة وبريق ماسي خفيف.",
    bestForAr: "رومانسي / ملكي",
    fill: "#fffcf3",
    stroke: "#c08d3c",
    text: "#422c0d",
    accent: "#eab308",
    glowShadow: "0 0 22px rgba(234,179,8,0.3), 0 3px 10px rgba(66,44,13,0.16)",
    strokeWidth: 1.45,
    fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 700,
    ornament: "golden-sunburst",
    defaultKind: "thought",
    defaultTail: "none",
    isDarkSurface: false,
  },
  {
    id: "glass-hud",
    nameAr: "بطاقة النظام والزجاج",
    shortLabelAr: "زجاج HUD",
    category: "hud",
    descriptionAr: "نافذة شفافة متوهجة بحواف زجاجية دقيقة وزوايا تقنية للرسائل والأدلة الرقمية.",
    bestForAr: "رسائل / نظام",
    fill: "rgba(9, 25, 48, 0.88)",
    stroke: "#38bdf8",
    text: "#e0f2fe",
    accent: "#7dd3fc",
    glowShadow: "0 0 20px rgba(56,189,248,0.32), 0 6px 20px rgba(0,0,0,0.45)",
    strokeWidth: 1.4,
    fontAr: '"IBM Plex Sans Arabic", "Alexandria", sans-serif',
    fontEn: '"IBM Plex Mono", monospace',
    fontWeight: 600,
    ornament: "glass-hud",
    defaultKind: "speech",
    defaultTail: "none",
    isDarkSurface: true,
  },
  {
    id: "editorial-caption",
    nameAr: "إطار المخطوطة التحريري",
    shortLabelAr: "مخطوطة سرد",
    category: "caption",
    descriptionAr: "صندوق سرد مستطيل بإطار مزدوج رفيع ولمسات زوايا كلاسيكية على ورق دافئ.",
    bestForAr: "سرد / فلاشباك",
    fill: "#faf4e6",
    stroke: "#523a24",
    text: "#241910",
    accent: "#a17c4c",
    glowShadow: "0 4px 12px rgba(24,16,8,0.22)",
    strokeWidth: 1.35,
    fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 700,
    ornament: "double-rule",
    defaultKind: "narration",
    defaultTail: "none",
    isDarkSurface: false,
  },
  {
    id: "dream-petal",
    nameAr: "غيمة البتلات والهمس",
    shortLabelAr: "بتلات ناعمة",
    category: "emotion",
    descriptionAr: "هالة لونية باستيل ناعمة ونقاط ضوئية خفيفة للمشاعر الداخلية والذكريات.",
    bestForAr: "همس / ذكرى",
    fill: "#fff5f7",
    stroke: "#e18ea7",
    text: "#5e2138",
    accent: "#f9a8d4",
    glowShadow: "0 0 18px rgba(244,114,182,0.3), 0 2px 8px rgba(94,33,56,0.12)",
    strokeWidth: 1.25,
    fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 600,
    ornament: "petal-bokeh",
    defaultKind: "thought",
    defaultTail: "none",
    isDarkSurface: false,
  },
  {
    id: "impact-burst",
    nameAr: "انفجار الصيحة",
    shortLabelAr: "انفجار حركة",
    category: "dramatic",
    descriptionAr: "نجمة حادة بخطوط سرعة شعاعية بارزة وخط عريض للصراخ والذروة الحركية.",
    bestForAr: "صرخة / ذروة",
    fill: "#fffdf5",
    stroke: "#c2410c",
    text: "#7c2d12",
    accent: "#f97316",
    glowShadow: "0 0 20px rgba(249,115,22,0.38), 0 4px 12px rgba(0,0,0,0.42)",
    strokeWidth: 2.0,
    fontAr: '"Lalezar", "Alexandria", sans-serif',
    fontEn: '"Bangers", "Plus Jakarta Sans", sans-serif',
    fontWeight: 800,
    ornament: "impact-burst",
    defaultKind: "speech",
    defaultTail: "none",
    isDarkSurface: false,
  },
  {
    id: "silent-void",
    nameAr: "الصمت الأسود العائم",
    shortLabelAr: "صمت عائم",
    category: "caption",
    descriptionAr: "نص عائم بلا إطار فوق تظليل جوي متدرج لنهايات التعليق والوقفات الثقيلة.",
    bestForAr: "نهاية مشدودة",
    fill: "transparent",
    stroke: "transparent",
    text: "#f8f6f0",
    accent: "#cbd5e1",
    glowShadow: "0 2px 12px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.85)",
    strokeWidth: 0,
    fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 600,
    ornament: "void-scrim",
    defaultKind: "narration",
    defaultTail: "none",
    isDarkSurface: true,
  },
  {
    id: "sifr-dossier",
    nameAr: "ملف التحقيق — خاص",
    shortLabelAr: "ملف تحقيق",
    category: "signature",
    descriptionAr: "ستايل الاستوديو الحصري: طابع رمادي داكن بلمسة كهرمانية مخصص للأدلة والغموض.",
    bestForAr: "تحقيق / دليل",
    fill: "rgba(22, 24, 29, 0.94)",
    stroke: "#d9a043",
    text: "#f7eedc",
    accent: "#f59e0b",
    glowShadow: "0 6px 20px rgba(0,0,0,0.48), inset 0 1px 0 rgba(217,160,67,0.25)",
    strokeWidth: 1.45,
    fontAr: '"IBM Plex Sans Arabic", "Alexandria", sans-serif',
    fontEn: '"IBM Plex Mono", monospace',
    fontWeight: 600,
    ornament: "dossier-stamp",
    defaultKind: "narration",
    defaultTail: "none",
    isDarkSurface: true,
    isSignature: true,
  },
  {
    id: "sifr-clockwork",
    nameAr: "همس التروس — خاص",
    shortLabelAr: "همس التروس",
    category: "signature",
    descriptionAr: "ستايل الاستوديو الحصري: بيضاوي فضي متقطع بحواف نحاسية دقيقة للتوتر الزمني.",
    bestForAr: "زمن / تلميح",
    fill: "rgba(241, 245, 249, 0.95)",
    stroke: "#475569",
    text: "#0f172a",
    accent: "#b45309",
    glowShadow: "0 0 16px rgba(148,163,184,0.3), 0 3px 10px rgba(15,23,42,0.18)",
    strokeWidth: 1.4,
    strokeDasharray: "5 3",
    fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
    fontEn: '"Cormorant Garamond", Georgia, serif',
    fontWeight: 600,
    ornament: "clockwork-ticks",
    defaultKind: "thought",
    defaultTail: "none",
    isDarkSurface: false,
    isSignature: true,
  },
];

export function getBubblePresetById(id?: BubbleStylePresetId): BubbleStylePresetSpec | undefined {
  if (!id) return undefined;
  return MANHWA_BUBBLE_PRESETS.find((p) => p.id === id);
}

/**
 * Recommends the most harmonious bubble preset for a given story context & dialogue cue
 * so bubble style, fill, text color, and ornaments match the tone automatically.
 */
export function suggestBubblePresetForContext(params: {
  kind: DialogueBubble["kind"];
  register?: BubbleRegister;
  text?: string;
  colorMood?: string;
  lighting?: string;
  timelineMode?: TimelineMode;
  genre?: string;
}): BubbleStylePresetSpec {
  const signal = `${params.text || ""} ${params.colorMood || ""} ${params.lighting || ""} ${params.genre || ""}`.toLowerCase();
  const byId = (id: BubbleStylePresetId) => MANHWA_BUBBLE_PRESETS.find((p) => p.id === id)!;

  if (
    params.register === "system-electronic" ||
    /رسالة|إشعار|هاتف|شاشة|نظام|كاميرا|تحديث|بيانات|message|alert|system|hud|phone|cctv/.test(params.text || "")
  ) {
    return byId("glass-hud");
  }
  if (params.register === "shout-impact" || /!{2,}|(?:^|\s)(?:صرخ|اهرب|توقف|اللعنة)(?:[!\s]|$)|go away|stop!/i.test(signal)) {
    return byId("impact-burst");
  }
  if (
    /ساعة|عقرب|منتصف الليل|23:|00:|دقيقة|تروس|زمن|clock|midnight|tick|gear/.test(params.text || "") &&
    (params.kind === "thought" || params.kind === "narration")
  ) {
    return byId("sifr-clockwork");
  }
  if (
    /تحقيق|ملف|دليل|تقرير|بلاط|ثلمة|جريمة|غموض|لغز|محقق|mystery|detective|noir|case|clue|evidence/.test(signal) &&
    params.kind === "narration"
  ) {
    return byId("sifr-dossier");
  }
  if (
    /تهديد|شيطان|هاوية|سأقتلك|ظلام حالك|devil|abyss|menace|dread|kill|ominous/.test(signal)
  ) {
    return /صدم|رعب|مستحيل|ماذا|ominous|shock|what is/.test(params.text || "")
      ? byId("ominous-spikes")
      : byId("noir-abyss");
  }
  if (/رومان|حب|قصر|ملك|ذهب|أمل|حلم|romance|royal|palace|gold|wish|dream/.test(signal)) {
    return params.kind === "thought" && /حلم|ذكرى|همس|dream|memory|whisper/.test(signal)
      ? byId("dream-petal")
      : byId("golden-sunburst");
  }
  if (params.timelineMode === "flashback" && params.kind === "narration") {
    return byId("editorial-caption");
  }
  if (params.kind === "narration") {
    return /صمت|فراغ|ظلام|نهاية|silence|void|dark|cliffhanger/.test(signal)
      ? byId("silent-void")
      : byId("editorial-caption");
  }
  if (params.kind === "thought" || params.register === "inner-monologue") {
    return /خوف|صدم|توتر|رعب|fear|shock|tension|panic/.test(signal)
      ? byId("ominous-spikes")
      : byId("dream-petal");
  }
  return byId("classic-oval");
}

function inferDynamicRegister(b: DialogueBubble): BubbleRegister {
  if (b.register) return b.register;
  const txt = `${b.speaker || ""} ${b.text || ""}`.trim();
  if (b.kind === "sfx") return "sfx";
  if (b.kind === "narration") return "cold-narrator";
  if (b.kind === "thought") return "inner-monologue";
  if (
    /رسالة|إشعار|هاتف|شاشة|نظام|كاميرا|تحديث|بيانات|message|alert|system|hud|phone|cctv/i.test(
      txt,
    )
  ) {
    return "system-electronic";
  }
  if (/!{2,}|(?:^|\s)(?:صرخ|اهرب|توقف|اللعنة|تراجع|احذر|نجدة|مستحيل)(?:[!؟\s]|$)|stop!|run!/i.test(txt)) {
    return "shout-impact";
  }
  return "speech-sharp";
}

function normalizeSpeakerKey(speaker: string): string {
  return (speaker || "")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .trim()
    .toLowerCase();
}

/**
 * Dynamically orchestrates manhwa speech/thought/narration/SFX bubbles for a panel:
 * - Selects event- and text-aware preset (respecting manual styleLocked bubbles)
 * - Links consecutive same-speaker bubbles with subtle bridges
 * - Adapts fontSize & width to word count and dramatic intensity
 * - Alternates left/right tails & curved tails across speakers
 * - Spaces vertical positions cleanly to minimize overlap over character faces
 */
export function assignDynamicBubbleStylesForPanel(params: {
  bubbles: DialogueBubble[];
  action?: string;
  colorMood?: string;
  lighting?: string;
  shotType?: string;
  timelineMode?: TimelineMode;
  genre?: string;
  forceReassign?: boolean;
}): DialogueBubble[] {
  const { bubbles } = params;
  if (!Array.isArray(bubbles) || bubbles.length === 0) return [];

  const signalAll = `${params.action || ""} ${params.colorMood || ""} ${params.lighting || ""} ${params.genre || ""}`.toLowerCase();
  const isTenseOrNoir = /ليل|ظلام|بارد|نوير|غموض|تحقيق|صدم|توتر|خطر|noir|night|dark|cold|mystery|tension/.test(
    signalAll,
  );
  const count = bubbles.length;
  let lastSpeakerSide: "left" | "right" = "left";
  let lastSpeakerKey = "";

  const firstPass: DialogueBubble[] = bubbles.map((b, idx): DialogueBubble => {
    if (b.styleLocked && !params.forceReassign) {
      return b;
    }

    const words = (b.text || "").trim().split(/\s+/).filter(Boolean).length;
    const register = inferDynamicRegister(b);
    let preset = suggestBubblePresetForContext({
      kind: b.kind,
      register,
      text: b.text,
      colorMood: params.colorMood || params.action,
      lighting: params.lighting,
      timelineMode: params.timelineMode,
      genre: params.genre,
    });

    // Dynamic contextual variation so consecutive/moody bubbles never look flat & identical
    if (b.kind === "speech" && preset.id === "classic-oval") {
      if (/همس|بصوت خافت|سراً|خفت صوته|whisper|hushed/i.test(`${b.text} ${params.action || ""}`)) {
        preset = MANHWA_BUBBLE_PRESETS.find((p) => p.id === "dream-petal") || preset;
      } else if (
        isTenseOrNoir &&
        /تهديد|احذر|إياك|خطأ|ميت|اختفى|جثة|انطفأ|threat|warning|dead|vanish/i.test(b.text)
      ) {
        preset = MANHWA_BUBBLE_PRESETS.find((p) => p.id === "noir-abyss") || preset;
      }
    }
    if (b.kind === "narration" && idx === count - 1 && count >= 2 && words <= 10 && isTenseOrNoir) {
      preset = MANHWA_BUBBLE_PRESETS.find((p) => p.id === "silent-void") || preset;
    }
    if (b.kind === "thought" && isTenseOrNoir && preset.id === "dream-petal") {
      if (/ساعة|دقيقة|23:|00:|عقرب|زمن|تأخر/.test(b.text)) {
        preset = MANHWA_BUBBLE_PRESETS.find((p) => p.id === "sifr-clockwork") || preset;
      } else if (/ريب|خوف|غريب|ماذا|مستحيل|فجأة|قلق|خطر/.test(b.text)) {
        preset = MANHWA_BUBBLE_PRESETS.find((p) => p.id === "sifr-clockwork") || preset;
      }
    }

    // Speaker tail alternation & consecutive same-speaker linking
    const speakerKey = normalizeSpeakerKey(b.speaker);
    const sameSpeakerAsPrev = Boolean(speakerKey && speakerKey === lastSpeakerKey && b.kind === "speech");
    if (!sameSpeakerAsPrev) {
      lastSpeakerSide = lastSpeakerSide === "right" ? "left" : "right";
    }
    if (speakerKey) lastSpeakerKey = speakerKey;

    const isRectOrnament =
      preset.ornament === "double-rule" ||
      preset.ornament === "glass-hud" ||
      preset.ornament === "dossier-stamp" ||
      preset.ornament === "void-scrim";
    const noTailOrnament =
      isRectOrnament ||
      preset.ornament === "ominous-spikes" ||
      preset.ornament === "impact-burst" ||
      preset.ornament === "golden-sunburst" ||
      preset.ornament === "abyss-vortex";

    const nextTail: DialogueBubble["tail"] =
      b.kind === "sfx" || b.kind === "narration" || noTailOrnament
        ? "none"
        : b.kind === "thought"
          ? "center"
          : lastSpeakerSide;

    const fontSize: DialogueBubble["fontSize"] =
      b.kind === "sfx" || preset.id === "impact-burst" || (words <= 4 && /!/.test(b.text))
        ? "lg"
        : words >= 14
          ? "sm"
          : "md";

    const widthPercent =
      b.kind === "narration"
        ? Math.min(86, Math.max(66, 62 + words * 1.4))
        : b.kind === "sfx"
          ? 40
          : words <= 4
            ? 38
            : words <= 10
              ? 48
              : 58;

    // Smart vertical band distribution (keeps upper zone + lower zone clean around central hero portrait)
    const yBandSlots =
      count === 1
        ? [b.kind === "narration" ? 6 : 8]
        : count === 2
          ? [6, 70]
          : count === 3
            ? [5, 36, 72]
            : [4, 26, 54, 76];
    const yPercent = yBandSlots[Math.min(idx, yBandSlots.length - 1)] ?? Math.min(78, 8 + idx * 22);

    const xPercent =
      b.kind === "narration"
        ? Math.round((100 - widthPercent) / 2)
        : b.kind === "sfx"
          ? lastSpeakerSide === "right"
            ? 48
            : 10
          : nextTail === "right"
            ? Math.max(8, Math.min(54, 92 - widthPercent - (sameSpeakerAsPrev ? 4 : 0)))
            : Math.min(44, 6 + (sameSpeakerAsPrev ? 6 : 0));

    const rotation =
      b.kind === "sfx"
        ? idx % 2 === 0
          ? -7
          : 5
        : preset.id === "impact-burst"
          ? idx % 2 === 0
            ? -2
            : 2
          : 0;

    return {
      ...b,
      register,
      stylePresetId: preset.id,
      bubbleFill: preset.isDarkSurface ? "dark" : b.bubbleFill === "ivory" ? "ivory" : "paper",
      fontFamily:
        b.fontFamily ||
        (preset.id === "impact-burst" || b.kind === "sfx"
          ? "sfx"
          : preset.id === "editorial-caption" || preset.id === "golden-sunburst" || preset.id === "dream-petal"
            ? "serif"
            : "comic"),
      fontSize,
      widthPercent: Math.round(widthPercent),
      xPercent: Math.round(xPercent),
      yPercent: Math.round(yPercent),
      tail: nextTail,
      tailCurve: nextTail === "right" ? 0.28 : nextTail === "left" ? -0.28 : 0,
      rotation,
      bubbleStyle: (preset.id === "impact-burst"
        ? "shout"
        : preset.id === "glass-hud"
          ? "electronic"
          : preset.id === "noir-abyss"
            ? "dark"
            : preset.id === "dream-petal"
              ? "whisper"
              : "classic") as DialogueBubble["bubbleStyle"],
      palette: (preset.isDarkSurface
        ? preset.id === "glass-hud"
          ? "ice"
          : preset.id === "sifr-dossier"
            ? "amber"
            : "ink"
        : preset.id === "golden-sunburst"
          ? "amber"
          : "auto") as DialogueBubble["palette"],
    };
  });

  // Second pass: upgrade consecutive same-speaker speech pairs into `linked-sequence`
  return firstPass.map((b, idx) => {
    if (b.styleLocked && !params.forceReassign) return b;
    const next = firstPass[idx + 1];
    const spk = normalizeSpeakerKey(b.speaker);
    if (
      next &&
      spk &&
      spk === normalizeSpeakerKey(next.speaker) &&
      b.kind === "speech" &&
      next.kind === "speech" &&
      (b.stylePresetId === "classic-oval" || b.stylePresetId === "linked-sequence")
    ) {
      return {
        ...b,
        stylePresetId: "linked-sequence" as BubbleStylePresetId,
        linkedToNext: true,
        tail: "none" as const,
      };
    }
    return {
      ...b,
      linkedToNext: false,
    };
  });
}

function hashSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 97) * 0.41;
}

/**
 * Generates dense radial black brush spikes surrounding a crisp white inner oval
 * (matching the iconic menacing/shock Korean manhwa intro balloon).
 */
export function buildOminousSpikeRingPaths(
  w: number,
  h: number,
  idSeed = "spk",
): { innerOval: string; spikePaths: string[] } {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(16, w / 2 - 12);
  const ry = Math.max(14, h / 2 - 12);
  const seed = hashSeed(idSeed);
  const spikeCount = 54;
  const spikePaths: string[] = [];

  for (let i = 0; i < spikeCount; i++) {
    const a = (i / spikeCount) * Math.PI * 2;
    const da = (Math.PI * 2) / spikeCount;
    const lenFactor = 1.07 + Math.abs(Math.sin(i * 3.7 + seed)) * 0.16;
    const baseSpread = da * (0.42 + (i % 2) * 0.08);
    const ix1 = cx + Math.cos(a - baseSpread) * rx * 0.96;
    const iy1 = cy + Math.sin(a - baseSpread) * ry * 0.96;
    const ix2 = cx + Math.cos(a + baseSpread) * rx * 0.96;
    const iy2 = cy + Math.sin(a + baseSpread) * ry * 0.96;
    const ox = cx + Math.cos(a) * rx * lenFactor;
    const oy = cy + Math.sin(a) * ry * lenFactor;
    spikePaths.push(
      `M ${ix1.toFixed(1)},${iy1.toFixed(1)} L ${ox.toFixed(1)},${oy.toFixed(1)} L ${ix2.toFixed(1)},${iy2.toFixed(1)} Z`,
    );
  }

  const innerOval = `M ${(cx - rx).toFixed(1)},${cy.toFixed(1)} a ${rx.toFixed(1)},${ry.toFixed(1)} 0 1,0 ${(rx * 2).toFixed(1)},0 a ${rx.toFixed(1)},${ry.toFixed(1)} 0 1,0 -${(rx * 2).toFixed(1)},0 Z`;
  return { innerOval, spikePaths };
}

/**
 * Generates golden radiant rays and delicate diamond sparkles for RoFan sunburst ovals.
 */
export function buildSunburstHaloPaths(
  w: number,
  h: number,
): { rays: string[]; sparkles: Array<{ cx: number; cy: number; r: number }> } {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(18, w / 2 - 4);
  const ry = Math.max(16, h / 2 - 4);
  const rays: string[] = [];
  const rayCount = 24;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const isMajor = i % 2 === 0;
    const x1 = cx + Math.cos(a) * rx * 0.97;
    const y1 = cy + Math.sin(a) * ry * 0.97;
    const x2 = cx + Math.cos(a) * rx * (isMajor ? 1.18 : 1.09);
    const y2 = cy + Math.sin(a) * ry * (isMajor ? 1.18 : 1.09);
    rays.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} L ${x2.toFixed(1)},${y2.toFixed(1)}`);
  }
  const sparkles = [
    { cx: cx - rx * 0.92, cy: cy - ry * 0.56, r: 4.2 },
    { cx: cx + rx * 0.9, cy: cy - ry * 0.44, r: 3.4 },
    { cx: cx + rx * 0.72, cy: cy + ry * 0.76, r: 4.0 },
    { cx: cx - rx * 0.76, cy: cy + ry * 0.68, r: 2.8 },
  ];
  return { rays, sparkles };
}

/**
 * Generates a swirling dark jagged aura oval for ominous/villainous manhwa lines.
 */
export function buildAbyssVortexPath(w: number, h: number, idSeed = "abyss"): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(16, w / 2 - 5);
  const ry = Math.max(14, h / 2 - 5);
  const seed = hashSeed(idSeed);
  const steps = 32;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wave = 0.94 + Math.sin(i * 3.4 + seed) * 0.065;
    pts.push([cx + Math.cos(a) * rx * wave, cy + Math.sin(a) * ry * wave]);
  }
  const parts = [
    `M ${((pts[steps - 1][0] + pts[0][0]) / 2).toFixed(1)},${((pts[steps - 1][1] + pts[0][1]) / 2).toFixed(1)}`,
  ];
  for (let i = 0; i < steps; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % steps];
    parts.push(
      `Q ${curr[0].toFixed(1)},${curr[1].toFixed(1)} ${((curr[0] + next[0]) / 2).toFixed(1)},${((curr[1] + next[1]) / 2).toFixed(1)}`,
    );
  }
  parts.push("Z");
  return parts.join(" ");
}

/**
 * Generates dynamic jagged starburst polygon + speed-line ticks for action shouts.
 */
export function buildImpactBurstPath(
  w: number,
  h: number,
  idSeed = "burst",
): { burstPath: string; speedTicks: string[] } {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(18, w / 2 - 4);
  const ry = Math.max(16, h / 2 - 4);
  const seed = hashSeed(idSeed);
  const spikes = 20;
  const total = spikes * 2;
  const pts: string[] = [];
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 - Math.PI / 2;
    const outer = i % 2 === 0;
    const jitter = Math.sin(i * 5.1 + seed) * 0.07;
    const mul = outer ? 1.04 + jitter : 0.72 + jitter * 0.4;
    pts.push(
      `${i === 0 ? "M" : "L"} ${(cx + Math.cos(a) * rx * mul).toFixed(1)},${(cy + Math.sin(a) * ry * mul).toFixed(1)}`,
    );
  }
  pts.push("Z");

  const speedTicks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.14;
    speedTicks.push(
      `M ${(cx + Math.cos(a) * rx * 1.02).toFixed(1)},${(cy + Math.sin(a) * ry * 1.02).toFixed(1)} L ${(cx + Math.cos(a) * rx * 1.18).toFixed(1)},${(cy + Math.sin(a) * ry * 1.18).toFixed(1)}`,
    );
  }
  return { burstPath: pts.join(" "), speedTicks };
}

/**
 * Generates soft pastel bokeh/petal halo dots around emotional/whisper ovals.
 */
export function buildPetalBokehDots(
  w: number,
  h: number,
  idSeed = "petal",
): Array<{ cx: number; cy: number; r: number; o: number }> {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(16, w / 2 - 4);
  const ry = Math.max(14, h / 2 - 4);
  const seed = hashSeed(idSeed);
  const dots: Array<{ cx: number; cy: number; r: number; o: number }> = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + seed * 0.1;
    const dist = 0.96 + (i % 3) * 0.08;
    dots.push({
      cx: cx + Math.cos(a) * rx * dist,
      cy: cy + Math.sin(a) * ry * dist,
      r: 2.2 + (i % 4) * 1.15,
      o: 0.35 + (i % 3) * 0.18,
    });
  }
  return dots;
}

/**
 * Generates crisp subtle brass clockwork tick marks around the perimeter of the
 * Sifr signature Clockwork Whisper balloon.
 */
export function buildClockworkTicks(w: number, h: number): string[] {
  const cx = w / 2;
  const cy = h / 2;
  const rx = Math.max(16, w / 2 - 3);
  const ry = Math.max(14, h / 2 - 3);
  const ticks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const x1 = cx + Math.cos(a) * (rx - 1);
    const y1 = cy + Math.sin(a) * (ry - 1);
    const x2 = cx + Math.cos(a) * (rx + (i % 3 === 0 ? 5.5 : 3.2));
    const y2 = cy + Math.sin(a) * (ry + (i % 3 === 0 ? 5.5 : 3.2));
    ticks.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} L ${x2.toFixed(1)},${y2.toFixed(1)}`);
  }
  return ticks;
}
