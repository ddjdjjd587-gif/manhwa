import type {
  CharacterEntry,
  EnvironmentEntry,
  PropCategory,
  PropEntry,
  PropImportance,
  PropOriginKind,
  PropVisualSpec,
  ScreenOverlayTemplate,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";

export type StoryObjectRole =
  | "environment_landmark"
  | "personal_prop"
  | "scene_found_item"
  | "weather_fx";

export interface ClassifiedStoryObject {
  cleanName: string;
  role: StoryObjectRole;
  propOrigin: PropOriginKind;
  foundContextNote?: string;
  landmarkLabel?: string;
}

export interface ClassifiedPropMeta {
  name: string;
  category: PropCategory;
  propOrigin: PropOriginKind;
  importance: PropImportance;
  foundContextNote?: string;
  description: string;
  englishDesc: string;
  visualSpec: PropVisualSpec;
  illustratedQueryEn: string;
  photoQueryEn: string;
  requiredKeywordsEn: string[];
  hasSpecificMatch: boolean;
  defaultScreenTemplate: ScreenOverlayTemplate | null;
}

const PORTABLE_PROP_NOUN_RE =
  /ساعة\s*جيب|ساعة\s*يد|ساعة\s*منبه|ساعة\s*رملية|ساعة\s*رقمية|هاتف|موبايل|جوال|رسالة\s*هاتفية|إشعار\s*هاتف|كاميرا\s*مراقبة|شاشة\s*مراقبة|تذكرة|خريطة|مخطط\s*(?:ورقي|هندسي|مسار)|ملف|أرشيف|تقرير|وثيقة|سجل|دفتر|مذكرة|دبوس|شارة|ختم|خاتم|قلادة|كشاف|مصباح\s*يدوي|فانوس|مفتاح|مفاتيح|قفل\s*معدني|إسطرلاب|بوصلة|حقيبة|شنطة|معطف|سيف|خنجر|مسدس|قصاصة|صورة\s*أرشيفية|نظارة|قفاز|مسجل\s*صوت|pocket\s*watch|wristwatch|watch|phone|smartphone|ticket|map|blueprint|folder|dossier|document|ledger|notebook|badge|pin|flashlight|torch|lantern|key|astrolabe|compass|bag|satchel|briefcase|coat|dagger|sword|pistol|camera|cctv/i;

const AR_END = "(?=$|\\s|[،.;:!?()\\-])";

const ARCHITECTURE_HEAD_RE = new RegExp(
  `^(?:ال)?(?:نافذة|نوافذ|شباك|زجاج(?:\\s*ال)?|حاجز\\s*زجاجي|بوابة|حجرة|غرفة|رصيف|بلاط(?:ة)?|جدار|حائط|أرضية|ارضية|سقف|عمود|أعمدة|اعمدة|ممر|محطة|مبنى|شارع|سلالم|درج|سكة|قضبان|أساس|أسس|لوحة\\s*مواعيد|لافتة|برج)${AR_END}`,
  "i",
);

const ARCHITECTURAL_CLOCK_RE =
  /(?:ال)?ساعة\s*(?:ال)?(?:مركزية|محطة|برج|حائط|رصيف|ميدان|قاعة|مبنى|واجهة)|ساعة\s+(?:للمحطة|المحطة|البرج|الرصيف|الميدان|المبنى|الجدار|الحائط)|(?:^|\s)عقرب\s*الدقائق(?:\s*قبيل|\s*في\s*ساعة\s*(?:المحطة|المركزية|البرج))|(?:station|tower|wall|central|platform|facade)\s*clock/i;

const PORTABLE_TIMEPIECE_RE =
  /(?:ال)?ساعة\s*(?:ال)?(?:جيب|يد|منبه|رملية|رقمية)|pocket\s*watch|wristwatch|wrist\s*watch|stopwatch/i;

const WEATHER_OR_FX_RE = new RegExp(
  `(?:^|\\s)(?:ال)?(?:أبخرة|ابخرة|بخار|ضباب|دخان|مطر|أمطار|امطار|ريح|رياح|صقيع|رعد|برق|ظلام|عتمة|ظلال|سكون|صمت|صوت\\s*مكابح|دوي|صرير|قرع\\s*الساعة|اهتزاز|انقشاع|تلاشي|خطوات\\s*ممسوحة|انعكاس\\s*باهت|fog|steam|mist|rain|smoke|sound\\s*of)${AR_END}`,
  "i",
);

const STRUCTURAL_FLOOR_TRACE_RE =
  /(?:^|\s)(?:ال)?(?:ثلمة(?:\s*(?:ال)?معدنية)?|أثر\s*(?:ال)?بلاط|اثر\s*(?:ال)?بلاط|تشقق\s*(?:ال)?بلاط|حافة\s*(?:ال)?بلاط|حافة\s*(?:ال)?رصيف)/i;

const ARCH_ANYWHERE_RE =
  /نافذة\s*زجاج|زجاج\s*مغلق|حجرة\s*التذاكر|شباك\s*التذاكر|حاجز\s*زجاج|حافة\s*البلاط|حافة\s*الرصيف|أعمدة\s*حديد|البوابة\s*الجانبية|الزجاج\s*المعتم|الرصيف\s*الرابع|مبنى\s*المحطة|لوحة\s*القطارات/i;

const SCENE_FOUND_HINT_RE =
  /ساقط(?:ة)?|ملق(?:ى|اة)|على\s*(?:ال)?أرض|على\s*(?:ال)?بلاط|فوق\s*(?:ال)?طاولة|فوق\s*(?:ال)?مكتب|خلف\s*(?:ال)?زجاج|عند\s*(?:ال)?بوابة|تحت\s*(?:ال)?مقعد|متروك(?:ة)?|مهجور(?:ة)?|مخبأ(?:ة)?|مرمي(?:ة)?|مبعثر(?:ة)?|عثر\s*عليه|موجود(?:ة)?\s*(?:في|على|بالقرب|بجانب)|في\s*زاوية|على\s*الرصيف|بجانب\s*السكة|dropped|fallen|on\s*the\s*(?:ground|floor|tile|table|desk)|left\s*behind|found\s*(?:on|at|in)/i;

const PERSONAL_CARRY_HINT_RE =
  /هاتف|موبايل|جوال|حقيبة|شنطة|معطف|ساعة\s*يد|كشاف|مصباح\s*يدوي|نظارة|قفاز|دبوس|شارة|شخصي|بحوزة|في\s*(?:يده|جيب(?:ه|ها)|حقيبت(?:ه|ها))|يرتدي|يحمل|smartphone|phone|satchel|briefcase|coat|flashlight|badge|in\s*hand/i;

export function cleanPropDisplayName(raw: string): string {
  return raw
    .replace(/^[•\-*\d.)\s]+/, "")
    .replace(/[«»"'`]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
}

export function compactPropShortName(raw: string): string {
  const clean = cleanPropDisplayName(raw);
  const words = clean.split(/\s+/);
  return (words.length > 6 ? words.slice(0, 5).join(" ") : clean).slice(0, 48);
}

/**
 * Semantic 3-way (+ weather FX) story object classifier:
 * - environment_landmark: fixed architectural structures, station/tower/wall clocks, windows, tile chips -> routes to Environment.landmarks
 * - weather_fx: steam, fog, braking sound, shadows -> excluded from Props
 * - personal_prop: carried/worn/owned personal objects
 * - scene_found_item: physical objects found on the floor, dropped at scene, or resting in the environment
 */
export function classifyStoryObjectRole(
  rawName: string,
  options?: { characterNames?: string[]; description?: string },
): ClassifiedStoryObject {
  const clean = cleanPropDisplayName(rawName);
  const combined = `${clean} ${options?.description || ""}`.trim();

  if (!clean || clean.length < 2) {
    return { cleanName: clean, role: "weather_fx", propOrigin: "scene-found" };
  }

  // 1. Station / building / wall clocks are ALWAYS environment landmarks (unless explicitly pocket/wrist watch)
  if (ARCHITECTURAL_CLOCK_RE.test(combined) && !PORTABLE_TIMEPIECE_RE.test(combined)) {
    return {
      cleanName: clean,
      role: "environment_landmark",
      propOrigin: "scene-found",
      landmarkLabel: clean,
    };
  }

  // 2. Standalone clock mentions tied to station midnight chime or giant clock hand without pocket/wrist modifier
  if (
    /(?:^|\s)الساعة\s+(?:تشير|تقرع|00:00|المتوقفة\s+في\s+المحطة)/i.test(clean) &&
    !PORTABLE_TIMEPIECE_RE.test(clean)
  ) {
    return {
      cleanName: clean,
      role: "environment_landmark",
      propOrigin: "scene-found",
      landmarkLabel: clean,
    };
  }

  // 3. Structural floor traces (e.g. metal chip in platform tile) -> Environment Landmark
  if (STRUCTURAL_FLOOR_TRACE_RE.test(clean) && !PORTABLE_PROP_NOUN_RE.test(clean)) {
    return {
      cleanName: clean,
      role: "environment_landmark",
      propOrigin: "scene-found",
      landmarkLabel: clean,
    };
  }

  // 4. Head noun is architectural fixture (window, glass barrier, gate, platform, room, tile)
  if (ARCHITECTURE_HEAD_RE.test(clean)) {
    return {
      cleanName: clean,
      role: "environment_landmark",
      propOrigin: "scene-found",
      landmarkLabel: clean,
    };
  }

  // 5. Weather, steam, fog, audio cues without a portable device
  if (WEATHER_OR_FX_RE.test(clean) && !PORTABLE_PROP_NOUN_RE.test(clean)) {
    return {
      cleanName: clean,
      role: "weather_fx",
      propOrigin: "scene-found",
    };
  }

  // 6. Compound architectural phrase unless anchored to an explicit portable prop (e.g. "تذكرة مخرومة للبوابة الرابعة" or "ساعة جيب ساقطة على البلاط")
  if (
    ARCH_ANYWHERE_RE.test(clean) &&
    !/تذكرة\s*(?:قطار|القطار|مخرومة|ورقية)|هاتف|ساعة\s*جيب|كشاف|مصباح\s*يدوي|ملف|مفتاح|دفتر|وثيقة/i.test(clean)
  ) {
    return {
      cleanName: clean,
      role: "environment_landmark",
      propOrigin: "scene-found",
      landmarkLabel: clean,
    };
  }

  // 7. Determine portable PropOriginKind: "personal" vs "scene-found"
  const foundMatch = combined.match(SCENE_FOUND_HINT_RE);
  if (foundMatch) {
    const contextSnippet = clean
      .replace(/^.*?((?:ساقط|ملق|على|فوق|خلف|عند|تحت|متروك|موجود|في|dropped|fallen|on\s*the|left|found).*)$/i, "$1")
      .trim();
    return {
      cleanName: clean,
      role: "scene_found_item",
      propOrigin: "scene-found",
      foundContextNote: contextSnippet && contextSnippet.length >= 4 ? contextSnippet : "موجود في موقع المشهد / على الأرض",
    };
  }

  const mentionsCharacter =
    Array.isArray(options?.characterNames) &&
    options.characterNames.some((cName) => {
      const firstToken = (cName || "").trim().split(/\s+/)[0];
      return firstToken.length >= 2 && combined.includes(firstToken);
    });

  if (mentionsCharacter || PERSONAL_CARRY_HINT_RE.test(combined) || PORTABLE_TIMEPIECE_RE.test(combined)) {
    return {
      cleanName: clean,
      role: "personal_prop",
      propOrigin: "personal",
    };
  }

  // Documents / loose clues / keys without personal ownership cues lean scene-found when phrased as standalone clues
  if (/تذكرة|قصاصة|مفتاح|قفل|أرشيف|سجل|مخطط|دليل|بصمة/i.test(combined)) {
    return {
      cleanName: clean,
      role: "scene_found_item",
      propOrigin: "scene-found",
      foundContextNote: "عنصر مادي مرتبط بالموقع",
    };
  }

  return {
    cleanName: clean,
    role: "personal_prop",
    propOrigin: "personal",
  };
}

/**
 * Returns true if the candidate phrase describes an architectural structure,
 * static building fixture/clock, weather/smoke/steam effect, or floor defect
 * rather than a portable handheld prop or scene-found portable item.
 */
export function isNonPortablePropText(rawName: string): boolean {
  const classified = classifyStoryObjectRole(rawName);
  return classified.role === "environment_landmark" || classified.role === "weather_fx";
}

const RULES: Array<{
  re: RegExp;
  meta: Omit<ClassifiedPropMeta, "name" | "hasSpecificMatch" | "propOrigin" | "importance" | "visualSpec" | "foundContextNote">;
}> = [
  {
    re: /(?:ال)?ساعة\s*(?:ال)?(?:جيب|يد|منبه|متوقفة)|pocket\s*watch|wristwatch/i,
    meta: {
      category: "timepiece",
      description: "ساعة محورية متكررة عبر المشاهد — تُركَّب قراءتها بدقة عبر طبقة الكود.",
      englishDesc: "vintage brass pocket watch with clean blank dial face, zero numbers or text, crisp prop design",
      illustratedQueryEn: "pocket watch illustration drawing",
      photoQueryEn: "brass pocket watch",
      requiredKeywordsEn: ["watch", "pocket", "timepiece", "clock"],
      defaultScreenTemplate: "clock",
    },
  },
  {
    re: /هاتف|موبايل|جوال|رسالة\s*هاتف|إشعار\s*هاتف|phone|smartphone/i,
    meta: {
      category: "device",
      description: "هاتف شخصي يعرض الرسائل أو الإشعارات — يُرسم بسطح نظيف وتُركَّب الشاشة بالكود.",
      englishDesc: "sleek dark smartphone with completely blank matte dark screen, no text or icons",
      illustratedQueryEn: "smartphone icon vector line art",
      photoQueryEn: "smartphone device",
      requiredKeywordsEn: ["smartphone", "phone", "mobile", "iphone", "cellphone"],
      defaultScreenTemplate: "notification",
    },
  },
  {
    re: /كاميرا\s*مراقبة|شاشة\s*مراقبة|cctv|security\s*cam/i,
    meta: {
      category: "device",
      description: "كاميرا/شاشة مراقبة أمنية تُركَّب بياناتها والوقت بالكود.",
      englishDesc: "industrial CCTV security camera monitor, clean blank screen surface",
      illustratedQueryEn: "cctv security camera line art",
      photoQueryEn: "cctv security camera",
      requiredKeywordsEn: ["cctv", "camera", "surveillance", "monitor"],
      defaultScreenTemplate: "cctv",
    },
  },
  {
    re: /(?:^|\s)(?:ال)?تذكرة|صورة\s*(?:ال)?تذكرة|نسخة\s*(?:ال)?تذكرة|(?:ال)?تذكرة\s*(?:ال)?مخرومة|ticket/i,
    meta: {
      category: "document",
      description: "تذكرة ورقية مخرومة تُستخدم كدليل زمني ومكاني متكرر.",
      englishDesc: "punched vintage paper train ticket, weathered edges, clean blank surface without text",
      illustratedQueryEn: "vintage ticket vector illustration",
      photoQueryEn: "train ticket paper",
      requiredKeywordsEn: ["ticket", "pass", "stub", "voucher"],
      defaultScreenTemplate: "document",
    },
  },
  {
    re: /خريطة|مخطط\s*(?:ورقي|هندسي|مسار|سري)|blueprint|map/i,
    meta: {
      category: "document",
      description: "مخطط هندسي أو خريطة للموقع والمسارات السرية.",
      englishDesc: "folded architectural blueprint map on blank grid paper, zero readable labels",
      illustratedQueryEn: "blueprint map schematic drawing",
      photoQueryEn: "vintage blueprint map",
      requiredKeywordsEn: ["blueprint", "map", "plan", "chart", "schematic"],
      defaultScreenTemplate: "map",
    },
  },
  {
    re: /ملف|أرشيف|تقرير|وثيقة|سجل|دفتر|مذكرة|dossier|folder|document|ledger|notebook/i,
    meta: {
      category: "document",
      description: "ملف أو وثيقة ورقية يُركَّب نصها العربي/الإنجليزي بالكود ليكون مقروءًا تمامًا.",
      englishDesc: "worn manila investigation dossier folder with blank document sheets, no text",
      illustratedQueryEn: "folder document notebook line art",
      photoQueryEn: "manila folder dossier document",
      requiredKeywordsEn: ["folder", "document", "dossier", "notebook", "file", "paper", "ledger"],
      defaultScreenTemplate: "document",
    },
  },
  {
    re: /دبوس|شارة|ختم|خاتم|قلادة|badge|pin|seal|ring/i,
    meta: {
      category: "evidence",
      description: "قطعة معدنية صغيرة ثابتة التصميم تُستخدم كدليل بصري دقيق.",
      englishDesc: "small antique silver lapel pin badge, ornate metallic emblem, clean silhouette",
      illustratedQueryEn: "emblem badge pin line art",
      photoQueryEn: "silver lapel pin badge",
      requiredKeywordsEn: ["badge", "pin", "emblem", "brooch", "medal", "ring", "seal"],
      defaultScreenTemplate: null,
    },
  },
  {
    re: /كشاف|مصباح\s*يدوي|مصباح\s*الإضاءة|فانوس|flashlight|torch|lantern/i,
    meta: {
      category: "other",
      description: "مصباح أو كشاف معدني يظهر في مشاهد البحث الليلية.",
      englishDesc: "heavy duty dark metal flashlight torch, worn metallic grip",
      illustratedQueryEn: "flashlight torch illustration",
      photoQueryEn: "metal flashlight torch",
      requiredKeywordsEn: ["flashlight", "torch", "lantern", "lamp"],
      defaultScreenTemplate: null,
    },
  },
  {
    re: /مفتاح|مفاتيح|قفل|key\b/i,
    meta: {
      category: "evidence",
      description: "مفتاح معدني قديم مرتبط بالبوابات أو الغرف المغلقة.",
      englishDesc: "antique ornate brass key, weathered metallic texture",
      illustratedQueryEn: "antique key drawing illustration",
      photoQueryEn: "antique brass key",
      requiredKeywordsEn: ["key", "keys", "padlock", "lock"],
      defaultScreenTemplate: null,
    },
  },
  {
    re: /إسطرلاب|بوصلة|astrolabe|compass/i,
    meta: {
      category: "evidence",
      description: "أداة ملاحية أو فلكية نحاسية قديمة دقيقة التفاصيل.",
      englishDesc: "antique cracked brass astrolabe compass instrument, intricate mechanical rings",
      illustratedQueryEn: "compass astrolabe engraving drawing",
      photoQueryEn: "brass compass astrolabe",
      requiredKeywordsEn: ["compass", "astrolabe"],
      defaultScreenTemplate: null,
    },
  },
  {
    re: /حقيبة|شنطة|bag|satchel|briefcase/i,
    meta: {
      category: "bag",
      description: "حقيبة شخصية متكررة لحفظ الملفات والأدوات.",
      englishDesc: "worn dark leather messenger satchel bag with brass buckles",
      illustratedQueryEn: "leather satchel briefcase illustration",
      photoQueryEn: "leather satchel briefcase bag",
      requiredKeywordsEn: ["bag", "satchel", "briefcase", "case"],
      defaultScreenTemplate: null,
    },
  },
  {
    re: /سيف|خنجر|مسدس|سلاح|blade|sword|dagger|pistol|gun/i,
    meta: {
      category: "weapon",
      description: "سلاح أو أداة قتال ثابتة التصميم عبر الفصول.",
      englishDesc: "detailed weathered steel prop blade weapon with wrapped handle",
      illustratedQueryEn: "dagger sword illustration line art",
      photoQueryEn: "antique dagger steel",
      requiredKeywordsEn: ["sword", "dagger", "blade", "pistol", "revolver", "knife"],
      defaultScreenTemplate: null,
    },
  },
];

export function normalizePropKey(name: string): string {
  return compactPropShortName(name)
    .toLowerCase()
    .replace(/^ال/, "")
    .replace(/\s+ال/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة(?=$|[\s،.;:!?()\-/])/g, "ه")
    .replace(/ى(?=$|[\s،.;:!?()\-/])/g, "ي");
}

const DISTINCTIVE_MODIFIER_RE =
  /مخروم|مكسور|مشروخ|ملطخ|مخبأ|مخبا|سري|مشفر|مختوم|أثري|اثري|عتيق|قديم|منقوش|نحاسي|برونزي|فضي|ذهبي|دم|دليل|بصمة|بصمه|متوقف|ساقط|رقمي|مرصع|شخصي|محوري|مميز|خريطة|خريطه|مخطط|تذكرة|تذكره|ارشيف|أرشيف|جيب|شارة|شاره|دبوس|ختم|خاتم|إسطرلاب|اسطرلاب|بوصلة|بوصله|وثيقة|وثيقه|ملف|dossier|blueprint|punched|cracked|broken|bloodstained|sealed|antique|engraved|brass|bronze|silver|gold|secret|encrypted|clue|pocket\s*watch|badge|astrolabe|compass/i;

const GENERIC_SHARED_PROP_RE =
  /(?:^|\s)(?:ال)?(?:قلم(?:\s*رصاص|\s*حبر)?|أقلام|اقلام|ورقة|ورقه|أوراق|اوراق|كوب|كأس|كاس|فنجان|صحن|طبق|ملعقة|ملعقه|شوكة|شوكه|سكين\s*مائدة|منديل|مناديل|زجاجة\s*ماء|قارورة\s*ماء|ماء|قهوة|قهوه|شاي|طعام|وجبة|وجبه|كرسي|مقعد|طاولة\s*عادية|ملابس\s*عادية|قميص\s*عادي|بنطال|حذاء\s*عادي|جريدة|صحيفة|كتاب\s*عادي|دفتر\s*عادي|مظلة\s*عادية|شنطة\s*عادية|حقيبة\s*عادية|هاتف\s*عادي|هاتف\s*مشترك|جوال\s*عادي|generic\s*(?:pen|cup|paper|mug|chair|bag|phone|notebook)|ordinary\s*(?:pen|cup|paper|mug|chair|bag|phone)|everyday\s*(?:item|object))(?=$|\s|[،.;:!?()\-])/i;

const EXPLICIT_GENERIC_MARKER_RE =
  /عادي(?:ة)?|غير\s*مميز(?:ة)?|مشترك\s*عام|أداة\s*عادية|اداة\s*عادية|مألوف(?:ة)?|تقليدي\s*عادي|generic|unremarkable|ordinary|non-distinctive|common\s*shared/i;

export function isGenericSharedPropText(rawName: string, description?: string): boolean {
  const clean = cleanPropDisplayName(rawName);
  const desc = (description || "").trim();
  const combined = `${clean} ${desc}`.trim();
  if (!clean) return false;
  if (EXPLICIT_GENERIC_MARKER_RE.test(combined) && !DISTINCTIVE_MODIFIER_RE.test(clean)) {
    return true;
  }
  if (GENERIC_SHARED_PROP_RE.test(clean) && !DISTINCTIVE_MODIFIER_RE.test(clean)) {
    return true;
  }
  return false;
}

const KEY_FILLER_TOKENS = new Set([
  "صوره",
  "نسخه",
  "ظاهره",
  "ظاهر",
  "علي",
  "في",
  "من",
  "الي",
  "عن",
  "مع",
  "بيد",
  "يد",
  "شاشه",
  "نصيه",
  "رساله",
  "اشعار",
  "شخصيه",
  "اضاءه",
  "مكان",
  "مشهد",
  "عنصر",
  "مقتني",
  "خاص",
  "خاصه",
  "للبوابه",
  "بوابه",
  "رابعه",
  "اولي",
  "ثانيه",
  "ثالثه",
  "متوقفه",
  "ساقطه",
  "موجوده",
  "ملقاه",
  "متروكه",
  "بلاط",
  "ارض",
  "طاوله",
  "محطه",
  "فصل",
  "copy",
  "image",
  "photo",
  "visible",
  "held",
  "hand",
  "gate",
]);

function normalizeArabicToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة$/g, "ه")
    .replace(/ى$/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .replace(/^ال/, "")
    .trim();
}

const KEY_MODIFIER_WHITELIST = [
  "برونزي",
  "نحاسي",
  "فضي",
  "ذهبي",
  "حديدي",
  "حديد",
  "رقمي",
  "خزنه",
  "قديم",
  "عتيق",
  "مكسور",
  "مشروخ",
  "مختوم",
  "سري",
  "احمر",
  "ازرق",
  "اسود",
  "ابيض",
  "اخضر",
  "اصفر",
  "بنفسجي",
  "جلدي",
  "خشبي",
  "زجاجي",
  "معدني",
  "bronze",
  "brass",
  "silver",
  "gold",
  "iron",
  "digital",
  "safe",
  "old",
  "antique",
  "broken",
  "cracked",
  "red",
  "blue",
  "black",
  "white",
  "green",
  "leather",
  "wood",
];

/**
 * Computes a semantic canonical merge key for a prop name so phrasing duplicates
 * (e.g. "صورة/نسخة التذكرة المخرومة" & "نسخة التذكرة المخرومة للبوابة الرابعة")
 * collapse to ONE record while keeping genuinely distinct hero objects separate
 * (e.g. "مفتاح برونزي قديم" vs "مفتاح خزنة رقمي").
 */
export function computePropCoreKey(rawName: string): string {
  const cleaned = cleanPropDisplayName(rawName)
    .replace(/[/\\|()[\]«»"'،,;:.!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const norm = cleaned
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة(?=$|[\s،.;:!?()\-/])/g, "ه")
    .replace(/ى(?=$|[\s،.;:!?()\-/])/g, "ي");
  const rawTokens = cleaned.split(/\s+/).map(normalizeArabicToken).filter((t) => t.length >= 2);
  const stripFem = (t: string) =>
    t.length >= 4 && (t.endsWith("ه") || t.endsWith("ة")) ? t.slice(0, -1) : t;
  const distinctMods = rawTokens
    .map((t) => (KEY_MODIFIER_WHITELIST.includes(t) ? t : stripFem(t)))
    .filter((t) => KEY_MODIFIER_WHITELIST.includes(t))
    .sort()
    .slice(0, 3);

  // Canonical object families
  if (/تذكره|تذاكر|ticket/.test(norm)) {
    return /مخروم|punched/.test(norm) ? "ticket:punched" : distinctMods.length ? `ticket:${distinctMods.join("-")}` : "ticket";
  }
  if (/ساعه\s*(?:ال)?(?:جيب|متوقفه)|pocket\s*watch/.test(norm) || (/ساعه/.test(norm) && /متوقف|جيب/.test(norm))) {
    return distinctMods.length ? `timepiece:pocket-watch:${distinctMods.join("-")}` : "timepiece:pocket-watch";
  }
  if (/ساعه\s*(?:ال)?يد|wristwatch/.test(norm)) {
    return distinctMods.length ? `timepiece:wristwatch:${distinctMods.join("-")}` : "timepiece:wristwatch";
  }
  if (/ساعه\s*(?:ال)?منبه|alarm\s*clock/.test(norm)) {
    return "timepiece:alarm-clock";
  }
  if (/هاتف|موبايل|جوال|smartphone|phone/.test(norm)) {
    return distinctMods.length ? `device:phone:${distinctMods.join("-")}` : "device:phone";
  }
  if (/كاميرا\s*مراقب|شاشه\s*مراقب|cctv/.test(norm)) {
    return "device:cctv";
  }
  if (/كشاف|مصباح|flashlight|torch/.test(norm)) {
    return distinctMods.length ? `tool:flashlight:${distinctMods.join("-")}` : "tool:flashlight";
  }
  if (/فانوس|lantern/.test(norm)) {
    return distinctMods.length ? `tool:lantern:${distinctMods.join("-")}` : "tool:lantern";
  }
  if (/مخطط|خريطه|blueprint|map/.test(norm)) {
    return distinctMods.length ? `document:map:${distinctMods.join("-")}` : "document:map";
  }
  if (/دفتر|ملف|وثيقه|ارشيف|سجل|تقرير|مذكره|dossier|folder|ledger|notebook/.test(norm)) {
    return distinctMods.length ? `document:dossier:${distinctMods.join("-")}` : "document:dossier";
  }
  if (/دبوس|شاره|badge|pin/.test(norm)) {
    return distinctMods.length ? `evidence:badge:${distinctMods.join("-")}` : "evidence:badge";
  }
  if (/اسطرلاب|بوصله|astrolabe|compass/.test(norm)) {
    return distinctMods.length ? `evidence:compass:${distinctMods.join("-")}` : "evidence:compass";
  }
  if (/مفتاح|مفاتيح|key/.test(norm)) {
    return distinctMods.length ? `evidence:key:${distinctMods.join("-")}` : "evidence:key";
  }
  if (/حقيبه|شنطه|حافظه|satchel|briefcase|bag|purse/.test(norm)) {
    return distinctMods.length ? `bag:${distinctMods.join("-")}` : "bag:default";
  }
  if (/رساله|مكتوب|خطاب|letter|note/.test(norm)) {
    return distinctMods.length ? `document:letter:${distinctMods.join("-")}` : "document:letter";
  }
  if (/ظرف|مظروف|envelope/.test(norm)) {
    return distinctMods.length ? `document:envelope:${distinctMods.join("-")}` : "document:envelope";
  }
  if (/قصاص|جريد|صحيف|newspaper|clipping/.test(norm)) {
    return distinctMods.length ? `document:clipping:${distinctMods.join("-")}` : "document:clipping";
  }
  if (/قلاد|عقد|سلسل|سلاسل|necklace|pendant|locket|chain/.test(norm)) {
    return distinctMods.length ? `jewelry:necklace:${distinctMods.join("-")}` : "jewelry:necklace";
  }
  if (/خاتم|خواتم|ring/.test(norm)) {
    return distinctMods.length ? `jewelry:ring:${distinctMods.join("-")}` : "jewelry:ring";
  }
  if (/نظار|eyeglasses|glasses|spectacles/.test(norm)) {
    return distinctMods.length ? `accessory:glasses:${distinctMods.join("-")}` : "accessory:glasses";
  }
  if (/معطف|جاكيت|ستره|coat|jacket/.test(norm)) {
    return distinctMods.length ? `garment:coat:${distinctMods.join("-")}` : "garment:coat";
  }
  if (/كاميرا|اله\s*تصوير|camera/.test(norm)) {
    return distinctMods.length ? `device:camera:${distinctMods.join("-")}` : "device:camera";
  }
  if (/فلاش\s*ميموري|قرص|ذاكره|usb|flash\s*drive/.test(norm)) {
    return distinctMods.length ? `device:usb:${distinctMods.join("-")}` : "device:usb";
  }
  if (/كوب|فنجان|كاس|mug|cup/.test(norm)) {
    return distinctMods.length ? `item:cup:${distinctMods.join("-")}` : "item:cup";
  }
  if (/سيف|خنجر|مسدس|sword|dagger|pistol|revolver/.test(norm)) {
    const base = /خنجر|dagger/.test(norm)
      ? "weapon:dagger"
      : /مسدس|pistol|revolver/.test(norm)
        ? "weapon:pistol"
        : "weapon:sword";
    return distinctMods.length ? `${base}:${distinctMods.join("-")}` : base;
  }

  // Light Arabic plural stripping for fallback keys ("بطاقات" -> "بطاق", "مذكرات" -> "مذكر")
  const stemToken = (t: string) => {
    if (t.length >= 5 && t.endsWith("ات")) return t.slice(0, -2);
    if (t.length >= 5 && (t.endsWith("ون") || t.endsWith("ين"))) return t.slice(0, -2);
    return t;
  };
  const meaningful = Array.from(
    new Set(rawTokens.filter((t) => !KEY_FILLER_TOKENS.has(t)).map(stemToken)),
  ).sort();
  if (meaningful.length > 0) {
    return `other:${meaningful.slice(0, 4).join("-")}`;
  }
  return `other:${normalizePropKey(rawName)}`;
}

/**
 * Checks whether a candidate prop name duplicates or closely matches an existing prop
 * using both canonical semantic core keys and normalized token Jaccard similarity.
 */
export function findDuplicatePropMatch(
  candidateName: string,
  existingProps: PropEntry[],
): PropEntry | null {
  const cleanCand = candidateName.trim();
  if (!cleanCand || existingProps.length === 0) return null;
  const candKey = computePropCoreKey(cleanCand);

  const tokenize = (s: string) =>
    new Set(
      cleanPropDisplayName(s)
        .split(/\s+/)
        .map(normalizeArabicToken)
        .filter((t) => t.length >= 2 && !KEY_FILLER_TOKENS.has(t)),
    );
  const candTokens = tokenize(cleanCand);

  for (const existing of existingProps) {
    if (computePropCoreKey(existing.name) === candKey) {
      return existing;
    }
    if (candTokens.size > 0) {
      const exTokens = tokenize(existing.name);
      if (exTokens.size > 0) {
        let intersection = 0;
        for (const t of candTokens) {
          if (exTokens.has(t)) intersection++;
        }
        const union = candTokens.size + exTokens.size - intersection;
        if (union > 0 && intersection / union >= 0.65) {
          return existing;
        }
      }
    }
  }
  return null;
}

/**
 * Auto-resolves canonical prop IDs mentioned inside Arabic/English panel or scene text.
 */
export function resolveCanonicalPropIdsForText(
  text: string,
  props: PropEntry[],
): string[] {
  if (!text?.trim() || props.length === 0) return [];
  const normText = text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة(?=$|[\s،.;:!?()\-/])/g, "ه")
    .replace(/ى(?=$|[\s،.;:!?()\-/])/g, "ي");
  const matched: string[] = [];
  for (const p of props) {
    if (p.importance === "shared-generic") continue;
    const pTokens = cleanPropDisplayName(p.name)
      .split(/\s+/)
      .map(normalizeArabicToken)
      .filter((t) => t.length >= 3 && !KEY_FILLER_TOKENS.has(t));
    if (pTokens.length === 0) continue;
    const hits = pTokens.filter((t) => normText.includes(t)).length;
    if (hits >= Math.min(2, pTokens.length)) {
      matched.push(p.id);
    }
  }
  return matched;
}

export function hasRichVisualSpec(prop: Pick<PropEntry, "visualSpec">): boolean {
  const s = prop.visualSpec;
  if (!s) return false;
  return Boolean(
    s.materialAndFinish?.trim() &&
      s.colorPalette?.trim() &&
      s.scaleAndSize?.trim() &&
      s.shapeAndParts?.trim(),
  );
}

/**
 * Compiles structured Arabic/English visual spec fields into a crisp, zero-text English prompt
 * for both the Prop Reference Sheet and panel generation. Watch/clock dials explicitly forbid
 * hands, numbers, and tick marks so analog hands are composited accurately in code.
 */
export function compilePropVisualSpecToEnglish(
  prop: Pick<PropEntry, "name" | "category" | "defaultScreenTemplate" | "englishDesc">,
  spec: PropVisualSpec,
): string {
  const isClock =
    prop.defaultScreenTemplate === "clock" ||
    prop.category === "timepiece" ||
    PORTABLE_TIMEPIECE_RE.test(prop.name || "");
  const isDevice =
    prop.defaultScreenTemplate === "notification" ||
    prop.defaultScreenTemplate === "chat" ||
    prop.defaultScreenTemplate === "call" ||
    prop.defaultScreenTemplate === "cctv";
  const isDocument =
    prop.defaultScreenTemplate === "document" ||
    prop.defaultScreenTemplate === "map" ||
    prop.category === "document";

  const baseObj = (prop.englishDesc || prop.name || "portable prop object")
    .replace(/\s*\([^)]*overlay[^)]*\)/gi, "")
    .trim();

  const parts: string[] = [
    baseObj,
    spec.shapeAndParts ? `Structure & parts: ${spec.shapeAndParts}` : "",
    spec.materialAndFinish ? `Material & finish: ${spec.materialAndFinish}` : "",
    spec.colorPalette ? `Color palette: ${spec.colorPalette}` : "",
    spec.scaleAndSize ? `Scale: ${spec.scaleAndSize}` : "",
    spec.distinctiveMarks ? `Distinctive marks: ${spec.distinctiveMarks}` : "",
    spec.conditionAndWear ? `Condition & wear: ${spec.conditionAndWear}` : "",
    spec.sheetViewAngle ? `View angle: ${spec.sheetViewAngle}` : "",
  ].filter(Boolean);

  if (isClock) {
    parts.push(
      "CRITICAL: completely blank empty dial face with NO hands, NO numbers, NO hour ticks, NO letters — analog hands are composited accurately in code",
    );
  } else if (isDevice) {
    parts.push(
      "CRITICAL: completely blank dark matte glass screen with NO text, NO icons, NO numbers — UI overlay is composited in code",
    );
  } else if (isDocument) {
    parts.push(
      "CRITICAL: blank unprinted paper surface with zero readable letters, zero numbers, zero printed labels — text is composited in code",
    );
  } else {
    parts.push("Zero text, zero numbers, zero labels, zero watermarks");
  }

  return parts.join(". ");
}

/**
 * Generates a detailed deterministic Arabic + English PropVisualSpec template tailored to the
 * object's category and clues so every hero prop has exact consistency before AI enrichment or sheet generation.
 */
export function buildDefaultPropVisualSpec(
  prop: Pick<PropEntry, "name" | "category" | "propOrigin" | "defaultScreenTemplate" | "englishDesc" | "description">,
): PropVisualSpec {
  const combined = `${prop.name} ${prop.description || ""} ${prop.englishDesc || ""}`.toLowerCase();

  let spec: PropVisualSpec;
  if (
    prop.defaultScreenTemplate === "clock" ||
    prop.category === "timepiece" ||
    PORTABLE_TIMEPIECE_RE.test(prop.name || "")
  ) {
    spec = {
      materialAndFinish: "نحاس عتيق مصقول بحواف مطفأة، غطاء خلفي محفور بدقة، وزجاج أمامي صافٍ محدود اللمعان",
      colorPalette: "نحاسي دافئ معتّق (#A67C42)، ظلال برونزية داكنة (#4A351D)، وميناء عاجي فارغ تمامًا (#F3EFE4)",
      scaleAndSize: "بحجم كف اليد (قطر تقريبًا 5 سم) مع حلقة تعليق وسلسلة قصيرة نحيفة",
      shapeAndParts: "هيكل دائري بغطاء مفصلي علوي، تاج تدوير مخدّد في الأعلى، حلقة تعليق، وميناء دائري فارغ بلا عقارب ولا أرقام",
      distinctiveMarks: "خدش شعري دقيق على جانب الإطار النحاسي ونقش هندسي خفيف حول حافة الغطاء دون أي كتابة",
      conditionAndWear: prop.propOrigin === "scene-found" ? "آثار استخدام خفيفة وغبار ناعم على الزوايا مع بريق نحاسي باهت" : "مصان جيدًا مع تآكل طفيف حول التاج",
      sheetViewAngle: "لقطة أمامية مستقيمة 3/4 تُبرز الميناء الفارغ والغطاء المفتوح والسلسلة",
    };
  } else if (/تذكره|تذكرة|ticket/.test(combined)) {
    spec = {
      materialAndFinish: "ورق مقوّى سميك ذو ملمس حبيبي خشن قليلًا ومطفأ تمامًا دون لمعان",
      colorPalette: "ورقي بيج باهت (#DDD0B4)، شريط طرفي كحلي داكن باهت (#2C3E50)، وحواف سمراء متآكلة (#8C7A5B)",
      scaleAndSize: "مستطيل صغير بطول الإصبعين تقريبًا (10 × 5 سم) يسهل إمساكه بين الأصابع",
      shapeAndParts: "بطاقة ورقية مستطيلة بثقب دائري حاد في أحد الطرفين (تخريم بوابة)، خط تثقيب جانبي، وسطح فارغ تمامًا دون نص",
      distinctiveMarks: "ثقب تخريم نصف دائري مميز عند الزاوية العليا اليمنى وطيّة قطرية خفيفة قرب المنتصف",
      conditionAndWear: "حواف مهترئة قليلًا وتجعّد خفيف عند الثنية مع بقعة رطوبة باهتة على الطرف",
      sheetViewAngle: "لقطة مسطحة مائلة بزاوية طفيفة 3/4 تُظهر التخريم والسمك الورقي بوضوح",
    };
  } else if (prop.defaultScreenTemplate === "map" || /خريطه|خريطة|مخطط|blueprint|map/.test(combined)) {
    spec = {
      materialAndFinish: "ورق مخططات هندسية مطوي ذو نسيج شبكي خفيف غير لامع",
      colorPalette: "أزرق هندسي داكن (#1B3552) أو عاجي قديم (#E8DEC8) بخطوط تقسيم رمادية باهتة (#7D8B99)",
      scaleAndSize: "مطوي بحجم كفّين ويمتد بعرض الطاولة عند فتحه",
      shapeAndParts: "أوراق مطوية رباعية مع زوايا مدببة وسطح خالٍ من الكتابة المقروءة جاهز للتركيب البرمجي",
      distinctiveMarks: "طيات متقاطعة حادة في الوسط ومشبك معدني صغير على إحدى الحواف",
      conditionAndWear: "ثنيات واضحة متكررة وحواف لينة من كثرة الفتح والطي",
      sheetViewAngle: "لقطة علوية مائلة تُظهر الورقة نصف مطوية بوضوح",
    };
  } else if (prop.category === "document") {
    spec = {
      materialAndFinish: "ملف أو دفتر ورق مقوّى مطفأ مع أوراق داخلية ذات ملمس ليفي خفيف ومشبك معدني",
      colorPalette: "كرافت دافئ (#B89B72)، أوراق عاجية باهتة (#EFE8D8)، ومشبك رمادي معدني (#525A65)",
      scaleAndSize: "بحجم ملف A4 محمول باليد، بسُمك متوسط",
      shapeAndParts: "غلاف أمامي بسيط بثنية جانبية، صفحات داخلية غير مرقمة فارغة، وشريط تثبيت أو خيط ربط خفيف",
      distinctiveMarks: "زاوية سفلية مطوية ومشبك ورقي مائل على الطرف العلوي دون أي نصوص",
      conditionAndWear: "حواف مهترئة قليلًا وأثر استخدام يومي عند الكعب",
      sheetViewAngle: "لقطة أمامية 3/4 مفتوحة قليلًا لإظهار الغلاف والأوراق الفارغة",
    };
  } else if (prop.defaultScreenTemplate === "cctv") {
    spec = {
      materialAndFinish: "هيكل معدني صناعي مطفأ مع زجاج شاشة أو عدسة داكنة غير عاكسة",
      colorPalette: "رمادي فولاذي داكن (#2D343E)، إطار أسود مطفأ (#12151B)، وزجاج أسود عميق (#0B0F14)",
      scaleAndSize: "جهاز أمني مدمج بحجم راحة اليد أو صندوق مراقبة متوسط",
      shapeAndParts: "غطاء عدسة مربع الحواف، مفصلة تثبيت معدنية خلفية، وشاشة/عدسة فارغة تمامًا بلا أي أرقام أو نص",
      distinctiveMarks: "مؤشر دائري صغير منطفئ وبراغي زاوية أربعة ظاهرة",
      conditionAndWear: "خدوش سطحية خفيفة وأثر غبار عند الحواف السفلية",
      sheetViewAngle: "لقطة 3/4 جانبية أمامية تُبرز الهيكل والعدسة/الشاشة",
    };
  } else if (prop.category === "device") {
    spec = {
      materialAndFinish: "إطار ألمنيوم مطفأ بحواف مشطوفة وزجاج شاشة أمامي أسود غير لامع تمامًا",
      colorPalette: "رمادي أردوازي داكن (#1F242C)، حواف معدنية باردة (#4C5563)، وشاشة سوداء فارغة (#0C1016)",
      scaleAndSize: "هاتف ذكي قياسي بحجم كف اليد (15 × 7 سم تقريبًا)",
      shapeAndParts: "هيكل مستطيل نحيف بحواف دائرية، أزرار جانبية دقيقة، عدسة خلفية مزدوجة، وشاشة أمامية فارغة بلا أيقونات ولا نص",
      distinctiveMarks: "غلاف واقٍ رفيع بلون داكن مع أثر احتكاك طفيف عند الزاوية السفلية",
      conditionAndWear: "نظيف عمومًا مع خدش شعري صغير غير ملحوظ على الإطار",
      sheetViewAngle: "لقطة أمامية 3/4 تُظهر الشاشة الفارغة وحواف الجهاز المعدنية",
    };
  } else if (/كشاف|مصباح|فانوس|flashlight|torch|lantern/.test(combined)) {
    spec = {
      materialAndFinish: "معدن أنودايزد مضلّع مقاوم للانزلاق مع عدسة أمامية زجاجية غائرة وحلقة مطاطية",
      colorPalette: "أسود فحمي مطفأ (#1D2126)، حلقات معدنية رمادية (#5A626D)، وعدسة زجاجية شفافة مائلة للأزرق البارد (#D7E6F5)",
      scaleAndSize: "أسطوانة متوسطة بطول الساعد الصغير (تقريبًا 18 سم) مناسبة للإمساك بيد واحدة",
      shapeAndParts: "جسم أسطواني مخدّد للمسك، رأس عريض عاكس بعاكس داخلي أملس، زر تشغيل جانبي مرتفع، وحلقة حبل في المؤخرة",
      distinctiveMarks: "خدوش معدنية فضية عند حافة الرأس الأمامي وحزام معصم داكن قصير",
      conditionAndWear: "آثار احتكاك ميداني خفيفة على الأطراف المعدنية",
      sheetViewAngle: "لقطة جانبية 3/4 مائلة تُبرز الرأس والعاكس ومخدّدات القبضة",
    };
  } else if (/مفتاح|مفاتيح|قفل|key/.test(combined)) {
    spec = {
      materialAndFinish: "نحاس أو برونز عتيق مصبوب بلمسة مطفأة وحواف مصقولة من كثرة اللمس",
      colorPalette: "نحاسي داكن (#8D6B3C)، بريق حواف فاتح (#C7A46C)، وتجاويف مؤكسدة (#3A2B18)",
      scaleAndSize: "مفتاح بطول الإصبع تقريبًا (8–10 سم)",
      shapeAndParts: "رأس بيضاوي مزخرف بحلقة داخلية، ساق أسطوانية مستقيمة، وأسنان غير متماثلة بارزة في الطرف",
      distinctiveMarks: "سنّة واحدة أقصر قليلًا من البقية ونقش هندسي بسيط على الرأس",
      conditionAndWear: "تآكل لامع على الحواف التي تحتك بالقفل وأكسدة خفيفة في التجويف",
      sheetViewAngle: "لقطة أمامية مائلة قليلًا تُظهر الأسنان والرأس المزخرف بدقة",
    };
  } else if (/دبوس|شاره|شارة|ختم|خاتم|badge|pin|seal|ring/.test(combined)) {
    spec = {
      materialAndFinish: "معدن فضي أو نحاسي عتيق بحواف بارزة وتجاويف مؤكسدة مطفأة",
      colorPalette: "فضي عتيق (#9EA7B3)، ظلال معدنية داكنة (#3B414B)، ولمسة مينا داكنة اختيارية (#243247)",
      scaleAndSize: "قطعة صغيرة بحجم الإبهام (2.5–4 سم)",
      shapeAndParts: "درع أو دائرة معدنية متماثلة بنقش هندسي مجرد دون حروف، مع دبوس تثبيت خلفي",
      distinctiveMarks: "ثلم دقيق في الحافة السفلية يميّزها فورًا عن أي شارة أخرى",
      conditionAndWear: "تعتيق معدني لطيف حول النقوش البارزة",
      sheetViewAngle: "لقطة أمامية 3/4 قريبة تُظهر بروز النقش والسمك المعدني",
    };
  } else if (prop.category === "bag") {
    spec = {
      materialAndFinish: "جلد داكن سميك مطفأ الحبيبات مع إبزيمات معدنية نحاسية عتيقة وخياطة بارزة",
      colorPalette: "بني إسبريسو داكن (#3A261B)، خياطة كهرمانية خافتة (#7E5A3B)، وإبزيمات نحاسية (#9F7A44)",
      scaleAndSize: "حقيبة كتف متوسطة تتسع لملفات A4 ومقتنيات صغيرة",
      shapeAndParts: "غطاء أمامي بحزامين متوازيين، إبزيمان معدنيان، جيب جانبي ضيق، وحزام كتف قابل للتعديل",
      distinctiveMarks: "بقع احتكاك خفيفة عند الزوايا السفلية وحلقة نحاسية مضافة على الجانب",
      conditionAndWear: "مظهر عملي متقن بتجاعيد جلدية طبيعية عند الطيات",
      sheetViewAngle: "لقطة 3/4 أمامية تُبرز الإبزيمات والغطاء والحزام",
    };
  } else if (prop.category === "weapon") {
    spec = {
      materialAndFinish: "فولاذ مصقول باهت مع مقبض ملفوف بجلد داكن أو معدن محزّز غير لامع",
      colorPalette: "فولاذ بارد (#7A8594)، مقبض أسود مطفأ (#1C2026)، وحلقات نحاسية خافتة (#8A6D43)",
      scaleAndSize: "نسب عملية متوازنة للإمساك بيد واحدة بوضوح",
      shapeAndParts: "هيكل متكامل واضح الحدود بين النصل/السبطانة والمقبض والواقي مع تفاصيل ميكانيكية ثابتة",
      distinctiveMarks: "خدوش استخدام متوازية وحزّ مميز قرب الواقي",
      conditionAndWear: "أثر استخدام ميداني دون صدأ مفرط",
      sheetViewAngle: "لقطة جانبية مائلة 3/4 تُظهر كامل الطول والنسب بوضوح",
    };
  } else {
    spec = {
      materialAndFinish: "مادة صلبة واضحة الملمس بتشطيب مطفأ وحدود حادة تسهل تمييزها في اللوحات",
      colorPalette: "درجات متوازنة دافئة وباردة تتماشى مع لوحة ألوان المشروع دون بهرجة",
      scaleAndSize: "مقتنى محمول باليد بنسب واقعية مقارنة بكف الشخصية",
      shapeAndParts: `هيكل منفرد واضح المعالم لـ «${prop.name}» مع أجزائه الرئيسية المترابطة وتفاصيله المميزة دون أي كتابة`,
      distinctiveMarks: "علامة بصرية دقيقة ثابتة (خدش خفيف أو حافة بلون مميز) لتثبيت الاستمرارية عبر الفصول",
      conditionAndWear: prop.propOrigin === "scene-found" ? "آثار تواجد طبيعي في المكان مع غبار أو تآكل طفيف عند الحواف" : "حالة استخدام طبيعية متماسكة",
      sheetViewAngle: "لقطة 3/4 أمامية واضحة مع تباين ظلال نظيف يبرز الشكل ثلاثي الأبعاد",
    };
  }

  return {
    ...spec,
    compiledEnglishPrompt: compilePropVisualSpecToEnglish(prop, spec),
  };
}

function mergeVisualSpecs(primary?: PropVisualSpec, secondary?: PropVisualSpec): PropVisualSpec | undefined {
  if (!primary && !secondary) return undefined;
  if (!primary) return secondary;
  if (!secondary) return primary;
  const pick = (a?: string, b?: string) => {
    const ta = (a || "").trim();
    const tb = (b || "").trim();
    if (!ta) return tb;
    if (!tb) return ta;
    return ta.length >= tb.length ? ta : tb;
  };
  return {
    materialAndFinish: pick(primary.materialAndFinish, secondary.materialAndFinish),
    colorPalette: pick(primary.colorPalette, secondary.colorPalette),
    scaleAndSize: pick(primary.scaleAndSize, secondary.scaleAndSize),
    shapeAndParts: pick(primary.shapeAndParts, secondary.shapeAndParts),
    distinctiveMarks: pick(primary.distinctiveMarks, secondary.distinctiveMarks),
    conditionAndWear: pick(primary.conditionAndWear, secondary.conditionAndWear),
    sheetViewAngle: pick(primary.sheetViewAngle, secondary.sheetViewAngle) || undefined,
    compiledEnglishPrompt: pick(primary.compiledEnglishPrompt, secondary.compiledEnglishPrompt) || undefined,
  };
}

function propQualityScore(p: PropEntry): number {
  let score = 0;
  if (p.referenceUrl) score += 100;
  if (p.sourceKind === "prop-sheet" || p.sourceKind === "upload") score += 40;
  if ((p.importance || "hero") === "hero") score += 20;
  if (hasRichVisualSpec(p)) score += 15;
  if (p.defaultScreenTemplate) score += 8;
  score += Math.min(10, Math.floor((p.description || "").length / 15));
  score += Math.min(8, Math.floor((p.name || "").length / 6));
  return score;
}

/**
 * Semantically merges duplicate prop records referring to the same physical object
 * (e.g. "صورة/نسخة التذكرة المخرومة" and "نسخة التذكرة المخرومة للبوابة الرابعة")
 * into ONE canonical record while preserving richest metadata, images, and linked characters.
 */
export function deduplicatePropsSemantically(props: PropEntry[]): {
  deduped: PropEntry[];
  mergedCount: number;
  mergedPairs: Array<{ kept: string; mergedFrom: string[] }>;
} {
  const groups = new Map<string, PropEntry[]>();
  const order: string[] = [];

  for (const p of props) {
    const key = computePropCoreKey(p.name) || normalizePropKey(p.name) || p.id;
    const list = groups.get(key);
    if (list) {
      list.push(p);
    } else {
      groups.set(key, [p]);
      order.push(key);
    }
  }

  const deduped: PropEntry[] = [];
  const mergedPairs: Array<{ kept: string; mergedFrom: string[] }> = [];
  let mergedCount = 0;

  for (const key of order) {
    const list = groups.get(key)!;
    if (list.length === 1) {
      deduped.push(list[0]);
      continue;
    }

    const sorted = [...list].sort((a, b) => propQualityScore(b) - propQualityScore(a));
    const winner = sorted[0];
    const others = sorted.slice(1);
    mergedCount += others.length;

    const linkedSet = new Set<string>(winner.linkedCharacterIds || []);
    let bestRef = winner.referenceUrl;
    let bestRawRef = winner.rawReferenceUrl;
    let bestSourceKind = winner.sourceKind;
    let bestUpdatedAt = winner.referenceUpdatedAt;
    let bestTemplate = winner.defaultScreenTemplate || null;
    let bestFoundNote = winner.foundContextNote;
    let bestDesc = winner.description || "";
    let bestEnDesc = winner.englishDesc || "";
    let bestImportance: PropImportance = winner.importance === "shared-generic" ? "shared-generic" : "hero";
    let bestOrigin: PropOriginKind = winner.propOrigin || "personal";
    let mergedSpec = winner.visualSpec;

    for (const o of others) {
      for (const cid of o.linkedCharacterIds || []) linkedSet.add(cid);
      if (!bestRef && o.referenceUrl) {
        bestRef = o.referenceUrl;
        bestRawRef = o.rawReferenceUrl ?? null;
        bestSourceKind = o.sourceKind;
        bestUpdatedAt = o.referenceUpdatedAt;
      }
      if (!bestTemplate && o.defaultScreenTemplate) bestTemplate = o.defaultScreenTemplate;
      if (!bestFoundNote && o.foundContextNote) bestFoundNote = o.foundContextNote;
      if ((o.description || "").length > bestDesc.length) bestDesc = o.description;
      if ((o.englishDesc || "").length > bestEnDesc.length) bestEnDesc = o.englishDesc;
      if (o.importance === "hero" || (!o.importance && bestImportance === "shared-generic")) {
        bestImportance = "hero";
      }
      if (o.propOrigin === "scene-found" && !winner.propOrigin) bestOrigin = "scene-found";
      mergedSpec = mergeVisualSpecs(mergedSpec, o.visualSpec);
    }

    const mergedEntry: PropEntry = {
      ...winner,
      propOrigin: bestOrigin,
      importance: bestImportance,
      ...(bestFoundNote ? { foundContextNote: bestFoundNote } : {}),
      description: bestDesc,
      englishDesc: bestEnDesc,
      referenceUrl: bestRef,
      ...(bestRawRef !== undefined ? { rawReferenceUrl: bestRawRef } : {}),
      ...(bestSourceKind ? { sourceKind: bestSourceKind } : {}),
      ...(bestUpdatedAt ? { referenceUpdatedAt: bestUpdatedAt } : {}),
      defaultScreenTemplate: bestTemplate,
      ...(mergedSpec ? { visualSpec: mergedSpec } : {}),
      ...(linkedSet.size > 0 ? { linkedCharacterIds: Array.from(linkedSet) } : {}),
    };

    deduped.push(mergedEntry);
    mergedPairs.push({
      kept: mergedEntry.name,
      mergedFrom: others.map((o) => o.name),
    });
  }

  return { deduped, mergedCount, mergedPairs };
}

export function classifyPropText(
  rawName: string,
  options?: { characterNames?: string[]; description?: string },
): ClassifiedPropMeta {
  const name = compactPropShortName(rawName);
  const roleInfo = classifyStoryObjectRole(rawName, options);
  const importance: PropImportance = isGenericSharedPropText(rawName, options?.description)
    ? "shared-generic"
    : "hero";

  for (const r of RULES) {
    if (r.re.test(rawName)) {
      const visualSpec = buildDefaultPropVisualSpec({
        name,
        category: r.meta.category,
        propOrigin: roleInfo.propOrigin,
        defaultScreenTemplate: r.meta.defaultScreenTemplate,
        englishDesc: r.meta.englishDesc,
        description: r.meta.description,
      });
      return {
        name,
        hasSpecificMatch: true,
        propOrigin: roleInfo.propOrigin,
        importance,
        foundContextNote: roleInfo.foundContextNote,
        visualSpec,
        ...r.meta,
      };
    }
  }
  const baseMeta = {
    category: "other" as PropCategory,
    description:
      roleInfo.propOrigin === "scene-found"
        ? "غرض مادي عُثر عليه أو وُضع في المكان — متاح ضمن ورقة المقتنيات المجمّعة."
        : "مقتنى شخصي محوري مستخلص تلقائيًا من خطة الفصل.",
    englishDesc: `${name} — portable storytelling prop object, clean silhouette, zero text`,
    defaultScreenTemplate: null as ScreenOverlayTemplate | null,
  };
  return {
    name,
    ...baseMeta,
    propOrigin: roleInfo.propOrigin,
    importance,
    foundContextNote: roleInfo.foundContextNote,
    visualSpec: buildDefaultPropVisualSpec({ name, ...baseMeta, propOrigin: roleInfo.propOrigin }),
    illustratedQueryEn: "",
    photoQueryEn: "",
    requiredKeywordsEn: [],
    hasSpecificMatch: false,
  };
}

function matchLinkedCharacters(text: string, characters: CharacterEntry[] = []): string[] {
  const linked: string[] = [];
  for (const ch of characters) {
    const tokens = [ch.canonicalName, ...(ch.aliases || [])]
      .map((s) => (s || "").trim())
      .filter((s) => s.length >= 2);
    const hit = tokens.some((tok) => {
      const first = tok.split(/\s+/)[0];
      return text.includes(tok) || (first.length >= 3 && text.includes(first));
    });
    if (hit) linked.push(ch.id);
  }
  return linked;
}

/**
 * Pure, zero-LLM sync converting chapter plan `requiredProps[]` strings into non-duplicated
 * portable PropEntry records (classified as personal vs scene-found and hero vs shared-generic),
 * while routing architectural landmarks to EnvironmentEntry.landmarks and skipping generic shared items.
 */
export function buildPropsFromRequiredPropsList(
  existingProps: PropEntry[],
  requiredProps: string[],
  chapterNumber?: number,
  characters: CharacterEntry[] = [],
): {
  nextProps: PropEntry[];
  added: PropEntry[];
  rejectedNonPortable: string[];
  skippedGeneric: string[];
  routedLandmarkLabels: string[];
  metaById: Map<string, ClassifiedPropMeta>;
} {
  const nextProps = [...existingProps];
  const added: PropEntry[] = [];
  const rejectedNonPortable: string[] = [];
  const skippedGeneric: string[] = [];
  const routedLandmarkLabels: string[] = [];
  const metaById = new Map<string, ClassifiedPropMeta>();
  const characterNames = characters.map((c) => c.canonicalName);

  const existingKeys = new Set(
    existingProps.flatMap((p) => [normalizePropKey(p.name), computePropCoreKey(p.name)].filter(Boolean)),
  );
  for (const raw of requiredProps) {
    const clean = cleanPropDisplayName(raw);
    if (clean.length < 3) continue;

    const roleInfo = classifyStoryObjectRole(clean, { characterNames });
    if (roleInfo.role === "environment_landmark") {
      rejectedNonPortable.push(clean);
      routedLandmarkLabels.push(roleInfo.landmarkLabel || clean);
      continue;
    }
    if (roleInfo.role === "weather_fx") {
      rejectedNonPortable.push(clean);
      continue;
    }

    if (isGenericSharedPropText(clean)) {
      skippedGeneric.push(clean);
      continue;
    }

    const shortName = compactPropShortName(clean);
    const normKey = normalizePropKey(shortName);
    const coreKey = computePropCoreKey(shortName);
    if (!normKey || existingKeys.has(normKey) || existingKeys.has(coreKey)) continue;

    const meta = classifyPropText(clean, { characterNames });
    const linkedIds = matchLinkedCharacters(clean, characters);
    const id = `prop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: PropEntry = {
      id,
      name: shortName,
      category: meta.category,
      propOrigin: meta.propOrigin,
      importance: meta.importance,
      ...(meta.foundContextNote ? { foundContextNote: meta.foundContextNote } : {}),
      description: meta.description,
      englishDesc: meta.englishDesc,
      visualSpec: meta.visualSpec,
      referenceUrl: null,
      sourceKind: "manual",
      defaultScreenTemplate: meta.defaultScreenTemplate,
      ...(linkedIds.length > 0 ? { linkedCharacterIds: linkedIds } : {}),
      stateNote: chapterNumber ? `مستخلص من خطة الفصل ${chapterNumber}` : undefined,
    };
    existingKeys.add(normKey);
    existingKeys.add(coreKey);
    nextProps.push(entry);
    added.push(entry);
    metaById.set(id, meta);
  }

  return { nextProps, added, rejectedNonPortable, skippedGeneric, routedLandmarkLabels, metaById };
}

/**
 * Removes auto-extracted entries that actually belong to Environment/Weather (windows, station clocks, steam, fog, etc.)
 * while preserving user-uploaded props (`sourceKind === "upload"`) or prop-sheet art.
 */
export function pruneNonPortableProps(props: PropEntry[]): {
  cleaned: PropEntry[];
  removed: PropEntry[];
  landmarksToRoute: PropEntry[];
} {
  const cleaned: PropEntry[] = [];
  const removed: PropEntry[] = [];
  const landmarksToRoute: PropEntry[] = [];
  for (const p of props) {
    const isUserCustom = p.sourceKind === "upload" || p.sourceKind === "prop-sheet";
    if (!isUserCustom) {
      const roleInfo = classifyStoryObjectRole(p.name, { description: p.description });
      if (roleInfo.role === "environment_landmark") {
        removed.push(p);
        landmarksToRoute.push(p);
        continue;
      }
      if (roleInfo.role === "weather_fx") {
        removed.push(p);
        continue;
      }
    }
    cleaned.push(p);
  }
  return { cleaned, removed, landmarksToRoute };
}

function appendLandmarkToEnvironment(env: EnvironmentEntry, label: string): { env: EnvironmentEntry; added: boolean } {
  const cleanLabel = cleanPropDisplayName(label);
  if (!cleanLabel) return { env, added: false };
  const current = (env.landmarks || "").trim();
  const normNew = normalizePropKey(cleanLabel);
  const existingSegments = current
    .split(/[،,؛;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    existingSegments.some((seg) => {
      const nk = normalizePropKey(seg);
      return nk === normNew || (normNew.length >= 6 && (nk.includes(normNew) || normNew.includes(nk)));
    })
  ) {
    return { env, added: false };
  }
  const nextLandmarks = current ? `${current}، ${cleanLabel}` : cleanLabel;
  return {
    env: { ...env, landmarks: nextLandmarks },
    added: true,
  };
}

function findBestTargetEnvironmentIndex(environments: EnvironmentEntry[], locationHint?: string): number {
  if (environments.length === 0) return -1;
  const hint = normalizePropKey(locationHint || "");
  if (hint.length >= 2) {
    const idx = environments.findIndex((e) => {
      const en = normalizePropKey(e.name);
      return en === hint || en.includes(hint) || hint.includes(en);
    });
    if (idx >= 0) return idx;
  }
  return 0;
}

/**
 * Full project-wide migration & live reconciliation:
 * 1. Scans existing `chapters[].plan.scenes[].requiredProps` AND `project.props[]`
 * 2. Routes any architectural landmarks (station central clock, glass booth window, tile chip)
 *    into the matching `EnvironmentEntry.landmarks` (without duplicating)
 * 3. Strips weather/FX noise and upgrades remaining `PropEntry` items with semantic `propOrigin`
 *    ("personal" vs "scene-found"), `foundContextNote`, and `linkedCharacterIds`.
 */
export function reconcileProjectPropsAndLandmarks(project: StudioProject): {
  project: StudioProject;
  changed: boolean;
  routedLandmarks: Array<{ label: string; envName: string }>;
  removedPropsCount: number;
  mergedDuplicatesCount: number;
  genericSkippedCount: number;
} {
  const environments: EnvironmentEntry[] = Array.isArray(project.environments)
    ? project.environments.map((e) => ({ ...e }))
    : [];
  const characters: CharacterEntry[] = Array.isArray(project.characters) ? project.characters : [];
  const characterNames = characters.map((c) => c.canonicalName);

  const routedLandmarks: Array<{ label: string; envName: string }> = [];
  let changed = false;

  const routeLandmark = (label: string, locationHint?: string) => {
    if (environments.length === 0) return;
    const targetIdx = findBestTargetEnvironmentIndex(environments, locationHint);
    if (targetIdx < 0) return;
    const res = appendLandmarkToEnvironment(environments[targetIdx], label);
    if (res.added) {
      environments[targetIdx] = res.env;
      routedLandmarks.push({ label: cleanPropDisplayName(label), envName: res.env.name });
      changed = true;
    }
  };

  // 1. Clean saved chapter plans (`scenes[].requiredProps`) and route embedded landmarks
  const updatedChapters = (project.chapters || []).map((ch) => {
    if (!ch.plan || !Array.isArray(ch.plan.scenes)) return ch;
    let chapterTouched = false;
    const nextScenes = ch.plan.scenes.map((sc) => {
      if (!Array.isArray(sc.requiredProps) || sc.requiredProps.length === 0) return sc;
      const keptProps: string[] = [];
      for (const rawItem of sc.requiredProps) {
        const clean = cleanPropDisplayName(String(rawItem || ""));
        if (!clean) {
          chapterTouched = true;
          continue;
        }
        const roleInfo = classifyStoryObjectRole(clean, { characterNames });
        if (roleInfo.role === "environment_landmark") {
          routeLandmark(roleInfo.landmarkLabel || clean, sc.locationName);
          chapterTouched = true;
          continue;
        }
        if (roleInfo.role === "weather_fx") {
          chapterTouched = true;
          continue;
        }
        keptProps.push(String(rawItem).trim());
      }
      if (keptProps.length !== sc.requiredProps.length) {
        return { ...sc, requiredProps: keptProps };
      }
      return sc;
    });
    if (!chapterTouched) return ch;
    changed = true;
    return {
      ...ch,
      plan: {
        ...ch.plan,
        scenes: nextScenes,
      },
    };
  });

  // 2. Clean saved `project.props`, deduplicate semantically, classify importance, & ensure default visualSpec
  const originalProps = Array.isArray(project.props) ? project.props : [];
  const { cleaned, removed, landmarksToRoute } = pruneNonPortableProps(originalProps);
  for (const lm of landmarksToRoute) {
    routeLandmark(lm.name);
  }
  if (removed.length > 0) changed = true;

  const { deduped, mergedCount } = deduplicatePropsSemantically(cleaned);
  if (mergedCount > 0) changed = true;

  let genericSkippedCount = 0;
  const enrichedProps = deduped.map((prop) => {
    const isUserCustom = prop.sourceKind === "upload" || prop.sourceKind === "prop-sheet";
    const roleInfo = classifyStoryObjectRole(prop.name, {
      characterNames,
      description: prop.description,
    });
    const textMeta = classifyPropText(prop.name, {
      characterNames,
      description: prop.description,
    });
    const nextCategory: PropCategory =
      prop.category === "other" && textMeta.hasSpecificMatch && textMeta.category !== "other"
        ? textMeta.category
        : prop.category;
    const nextScreenTemplate: ScreenOverlayTemplate | null =
      prop.defaultScreenTemplate ?? textMeta.defaultScreenTemplate ?? null;

    const nextOrigin: PropOriginKind = prop.propOrigin || roleInfo.propOrigin;
    const nextFoundNote = prop.foundContextNote || (nextOrigin === "scene-found" ? roleInfo.foundContextNote : undefined);
    const linked = prop.linkedCharacterIds?.length
      ? prop.linkedCharacterIds
      : matchLinkedCharacters(`${prop.name} ${prop.description}`, characters);

    const detectedImportance: PropImportance =
      prop.importance ||
      (!isUserCustom && isGenericSharedPropText(prop.name, prop.description) ? "shared-generic" : "hero");
    if (detectedImportance === "shared-generic") genericSkippedCount += 1;

    const isGenericPlaceholderSpec = Boolean(
      prop.visualSpec?.materialAndFinish?.includes("مادة صلبة واضحة الملمس") &&
        textMeta.hasSpecificMatch,
    );
    const isWatchMissingNoHands = Boolean(
      (nextCategory === "timepiece" || nextScreenTemplate === "clock") &&
        prop.visualSpec?.compiledEnglishPrompt &&
        !/no\s*hands/i.test(prop.visualSpec.compiledEnglishPrompt),
    );
    const needsSpec = !hasRichVisualSpec(prop) || isGenericPlaceholderSpec || isWatchMissingNoHands;
    const upgradedBase = {
      ...prop,
      category: nextCategory,
      propOrigin: nextOrigin,
      defaultScreenTemplate: nextScreenTemplate,
    };
    const nextVisualSpec = needsSpec
      ? buildDefaultPropVisualSpec(upgradedBase)
      : prop.visualSpec;

    const nextEnglishDesc =
      needsSpec && textMeta.hasSpecificMatch && /portable storytelling prop object/i.test(prop.englishDesc || "")
        ? textMeta.englishDesc
        : prop.englishDesc;

    if (
      prop.category !== nextCategory ||
      (prop.defaultScreenTemplate ?? null) !== nextScreenTemplate ||
      prop.propOrigin !== nextOrigin ||
      prop.importance !== detectedImportance ||
      prop.englishDesc !== nextEnglishDesc ||
      needsSpec ||
      (nextFoundNote && prop.foundContextNote !== nextFoundNote) ||
      ((!prop.linkedCharacterIds || prop.linkedCharacterIds.length === 0) && linked.length > 0)
    ) {
      changed = true;
      return {
        ...prop,
        category: nextCategory,
        defaultScreenTemplate: nextScreenTemplate,
        propOrigin: nextOrigin,
        importance: detectedImportance,
        englishDesc: nextEnglishDesc,
        ...(nextVisualSpec ? { visualSpec: nextVisualSpec } : {}),
        ...(nextFoundNote ? { foundContextNote: nextFoundNote } : {}),
        ...(linked.length > 0 ? { linkedCharacterIds: linked } : {}),
      };
    }
    return prop;
  });

  if (!changed) {
    return {
      project,
      changed: false,
      routedLandmarks: [],
      removedPropsCount: 0,
      mergedDuplicatesCount: 0,
      genericSkippedCount,
    };
  }

  return {
    project: {
      ...project,
      environments,
      chapters: updatedChapters,
      props: enrichedProps,
    },
    changed: true,
    routedLandmarks,
    removedPropsCount: removed.length,
    mergedDuplicatesCount: mergedCount,
    genericSkippedCount,
  };
}

/**
 * Checks whether a stock search candidate title/tags truly match the prop's required English keywords
 * and do not represent buildings, storefronts, streets, or landscapes.
 */
const EXCLUDED_STOCK_TITLE_RE =
  /\b(storefront|shop\b|store\b|boutique|grocery|bakery|restaurant|cafe|supermarket|facade|architecture|real\s*estate|interior\s*design|street\s*view|downtown|village|landscape|cityscape|skyline|railway\s*station|train\s*station|foggy\s*forest)\b/i;

export function isStockResultRelevantToProp(
  candidateTitle: string,
  requiredKeywordsEn: string[] = [],
  candidateTags: string[] = [],
): boolean {
  const title = (candidateTitle || "").trim();
  const combined = [title, ...candidateTags].join(" ").toLowerCase();
  if (!combined) return false;
  if (EXCLUDED_STOCK_TITLE_RE.test(combined)) return false;

  const keywords = requiredKeywordsEn.map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (keywords.length === 0) return true;

  return keywords.some((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(combined));
}

/**
 * Smart reference-slot budget rule: ALWAYS inject text `englishDesc` (zero slot cost),
 * but attach the prop image reference ONLY when there is a spare ref slot OR the shot is CU/ECU.
 */
export function shouldSendPropImageRef(
  panel: Pick<StoryboardPanel, "shotType" | "action">,
  usedRefSlots: number,
  maxRefSlots: number,
): boolean {
  const isCloseEvidence = /ecu|cu|close|macro|قريب|ماكرو|دليل|ساعة|هاتف|تذكرة|شاشة/i.test(
    `${panel.shotType || ""} ${panel.action || ""}`,
  );
  if (usedRefSlots < maxRefSlots) return true;
  return isCloseEvidence && usedRefSlots <= maxRefSlots;
}

const EXTERNAL_STOCK_SOURCE_KINDS = new Set([
  "openverse",
  "wikimedia",
  "met",
  "cleveland",
  "archive",
]);

export function isExternalStockPropImage(prop: PropEntry): boolean {
  return Boolean(prop.referenceUrl && prop.sourceKind && EXTERNAL_STOCK_SOURCE_KINDS.has(prop.sourceKind));
}

export function clearPropImageFields(prop: PropEntry): PropEntry {
  return {
    ...prop,
    referenceUrl: null,
    rawReferenceUrl: null,
    referenceUpdatedAt: undefined,
    sourceKind: "manual",
    sourceUrl: undefined,
    licenseName: undefined,
    attribution: undefined,
    isStylizedInk: false,
    isIllustratedRef: false,
  };
}

export function stripExternalStockPropImages(props: PropEntry[]): {
  cleaned: PropEntry[];
  clearedCount: number;
} {
  let clearedCount = 0;
  const cleaned = props.map((prop) => {
    if (isExternalStockPropImage(prop)) {
      clearedCount += 1;
      return clearPropImageFields(prop);
    }
    return prop;
  });
  return { cleaned, clearedCount };
}
