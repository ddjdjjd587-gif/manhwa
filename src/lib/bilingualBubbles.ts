import type {
  ArabicStylePreset,
  BubbleRegister,
  CharacterEntry,
  DialogueBubble,
  LanguageMode,
} from "../types/studio";

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

/**
 * Determines natural reading direction for a piece of text so English or mixed
 * AR/EN lines (like "ERROR: SIGNAL LOST" or "#402-B") never get scrambled by hardcoded RTL.
 */
export function detectTextDirection(text: string): "rtl" | "ltr" | "auto" {
  const sample = (text || "").trim();
  if (!sample) return "rtl";
  const arabicMatches = sample.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g)?.length || 0;
  const latinMatches = sample.match(/[A-Za-z]/g)?.length || 0;
  if (latinMatches > 0 && arabicMatches === 0) return "ltr";
  if (arabicMatches > 0 && latinMatches === 0) return "rtl";
  if (latinMatches > arabicMatches * 2) return "ltr";
  if (arabicMatches > latinMatches * 2) return "rtl";
  return "auto";
}

export function getBubbleDirection(
  bubble: Pick<DialogueBubble, "text" | "textEn" | "direction">,
  activeLang: LanguageMode = "ar",
): "rtl" | "ltr" | "auto" {
  if (bubble.direction === "ltr" || bubble.direction === "rtl") {
    return bubble.direction;
  }
  if (activeLang === "en") {
    const en = (bubble.textEn || "").trim();
    if (en) return detectTextDirection(en);
  }
  const primary = (bubble.text || "").trim();
  if (!primary && bubble.textEn) return detectTextDirection(bubble.textEn);
  if (ARABIC_CHAR_RE.test(primary) && LATIN_CHAR_RE.test(primary)) return "auto";
  return detectTextDirection(primary);
}

export function getBubbleDisplayText(
  bubble: Pick<DialogueBubble, "text" | "textEn">,
  activeLang: LanguageMode = "ar",
): { primary: string; secondary?: string; isRtl: boolean; dir: "rtl" | "ltr" | "auto" } {
  const ar = (bubble.text || "").trim();
  const en = (bubble.textEn || "").trim();
  if (activeLang === "en") {
    const chosen = en || ar;
    const dir = en ? "ltr" : detectTextDirection(chosen);
    return { primary: chosen, isRtl: dir === "rtl", dir };
  }
  if (activeLang === "both") {
    if (ar && en) {
      const dir = detectTextDirection(ar);
      return { primary: ar, secondary: en, isRtl: dir === "rtl", dir };
    }
    const chosen = ar || en;
    const dir = detectTextDirection(chosen);
    return { primary: chosen, isRtl: dir === "rtl", dir };
  }
  const chosen = ar || en;
  const dir = detectTextDirection(chosen);
  return { primary: chosen, isRtl: dir === "rtl", dir };
}

export function getRegisterLabelAr(register?: BubbleRegister): string {
  switch (register) {
    case "speech-sharp":
      return "حوار حاد";
    case "inner-monologue":
      return "مونولوج داخلي";
    case "cold-narrator":
      return "راوٍ بارد";
    case "shout-impact":
      return "صرخة / انفجار";
    case "system-electronic":
      return "إشعار / شاشة";
    case "sfx":
      return "مؤثر صوتي";
    default:
      return "حوار تلقائي";
  }
}

export function getArabicStylePresetLabel(preset?: ArabicStylePreset): string {
  switch (preset) {
    case "cinematic-noir":
      return "فصحى سينمائية داكنة (للتحقيق والإثارة)";
    case "light-neutral":
      return "عامية بيضاء خفيفة (حوار يومي دافئ)";
    case "manhwa-msa":
    default:
      return "فصحى مانهوا معاصرة (الأقرب للترجمات الرسمية)";
  }
}

export function getBubbleFontFamilyCss(
  fontFamily: DialogueBubble["fontFamily"],
  register: BubbleRegister | undefined,
  lang: "ar" | "en",
): string {
  if (fontFamily === "sfx" || register === "sfx") {
    return lang === "en"
      ? '"Bangers", "Plus Jakarta Sans", sans-serif'
      : '"Lalezar", "Alexandria", sans-serif';
  }
  if (register === "system-electronic") {
    return lang === "en"
      ? '"IBM Plex Mono", "Plus Jakarta Sans", monospace'
      : '"IBM Plex Sans Arabic", "Alexandria", sans-serif';
  }
  if (register === "shout-impact") {
    return lang === "en"
      ? '"Bangers", "Plus Jakarta Sans", sans-serif'
      : '"Alexandria", "Lalezar", sans-serif';
  }
  if (fontFamily === "serif" || register === "cold-narrator" || register === "inner-monologue") {
    return lang === "en"
      ? '"Cormorant Garamond", "Amiri", Georgia, serif'
      : '"Amiri", "IBM Plex Sans Arabic", serif';
  }
  return lang === "en"
    ? '"Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif'
    : '"Alexandria", "IBM Plex Sans Arabic", sans-serif';
}

export function buildManhwaDialogueRulesPrompt(
  preset: ArabicStylePreset = "manhwa-msa",
  characters: Pick<CharacterEntry, "canonicalName" | "voiceNotes" | "voiceProfile">[] = [],
): string {
  const styleLine =
    preset === "cinematic-noir"
      ? "الأسلوب العربي المعتمد: فصحى سينمائية داكنة مقتضبة — جمل قصيرة، جافة، مشحونة بالتوتر (بدون مجاز مدرسي أو إنشاء طويل)."
      : preset === "light-neutral"
        ? "الأسلوب العربي المعتمد: عربية بيضاء طبيعية سلسة ومحايدة إقليميًا (بدون ألفاظ محلية مفرطة تُنفّر القارئ العربي العام)."
        : "الأسلوب العربي المعتمد: فصحى مانهوا معاصرة رشيقة تشبه الترجمات الرسمية الاحترافية للويبتون (مختصرة، طبيعية، خالية من التقعّر).";

  const voiceLines = characters
    .filter((c) => c.voiceProfile || c.voiceNotes)
    .slice(0, 6)
    .map((c) => {
      const vp = c.voiceProfile;
      if (vp) {
        return `- ${c.canonicalName}: النبرة (${vp.formality})، الحد الأقصى ${vp.maxWords} كلمات/فقاعة${vp.toneSummary ? ` — ${vp.toneSummary}` : ""}${vp.forbiddenHabits ? ` | ممنوع: ${vp.forbiddenHabits}` : ""}`;
      }
      return `- ${c.canonicalName}: ${c.voiceNotes.slice(0, 90)}`;
    });

  return [
    `## دليل أسلوب الحوار والسرد الاحترافي للمانهوا (ثنائي اللغة AR + EN):`,
    styleLine,
    `لكل فقاعة أنشئ حقل text (عربي مانهوا أصيل) وحقل textEn (إنجليزي ويبتون أصلي ومقتضب — تكييف إبداعي طبيعي Transcreation وليس ترجمة حرفية خشبية!) وحقل register من أحد الأنواع الـ 6:`,
    `- "speech-sharp": حوار مباشر حاد (2–8 كلمات). مثال مرفوض: «أنا أشعر بالقلق الشديد لأن هذا الباب قد فُتح في وقت متأخر». مثال مقبول: "لم يفتح الباب... منذ الأمس." / "Nobody touched that door."`,
    `- "inner-monologue": تفكير داخلي هامس ومقطوع (2–6 كلمات). مثال: "ليست مصادفة." / "Not a coincidence."`,
    `- "cold-narrator": صندوق راوٍ بارد كالكاميرا (زمن/مكان/حدث مقتضب). مثال: "المحطة ٤ — 23:49." / "Platform 4. 23:49."`,
    `- "shout-impact": صرخة أو أمر قاطع (1–4 كلمات). مثال: "توقّف الآن!" / "STOP!"`,
    `- "system-electronic": نص هاتف/ساعة/وثيقة — اكتب النص في screenOverlays بالكود ولا تطلب من مولّد الصور كتابته!`,
    `- "sfx": مؤثر صوتي موجز ("كـرااك!" / "CRACK!").`,
    `القاعدة الذهبية: فقاعتان كحد أقصى للوحة، واترك لوحات صامتة للتنفس والتوتر.`,
    ...(voiceLines.length > 0 ? [`بطاقات نبرة الشخصيات:`, ...voiceLines] : []),
  ].join("\n");
}
