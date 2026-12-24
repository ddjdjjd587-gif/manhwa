import { parseComicScript } from "./comicScriptEngine";
import type {
  BackgroundExtras,
  ChapterEntry,
  CharacterEntityType,
  CharacterEntry,
  CharacterGender,
  EnvironmentEntry,
  ModelRun,
  OutfitVersion,
  ShotMotionRule,
  StudioProject,
  WorldFact,
} from "../types/studio";

export interface ExtractedKnowledgeRuleInput {
  secretOrFact: string;
  knownFromChapter?: number | null;
  forbiddenPhraseHint?: string;
}

export interface ExtractedCharacterInput {
  canonicalName: string;
  aliases?: string[];
  entityType?: CharacterEntityType;
  gender?: CharacterGender;
  role?: string;
  externalGoal?: string;
  internalNeed?: string;
  flaw?: string;
  voiceNotes?: string;
  visualFixed?: Partial<CharacterEntry["visualFixed"]>;
  exclusions?: string[];
  currentItems?: string;
  knowledgeRules?: ExtractedKnowledgeRuleInput[];
}

export interface ExtractedOutfitInput {
  characterName: string;
  label: string;
  validFromChapter?: number;
  garmentCategory?: string;
  primaryColorHex?: string;
  frontDesc?: string;
  backDesc?: string;
  materialsAndColors?: string;
  conditionState?: string;
}

export interface ExtractedEnvironmentInput {
  name: string;
  compassLayout?: string;
  landmarks?: string;
  lightingDefault?: string;
  weatherAndTime?: string;
  materialsAndPalette?: string;
  stateChanges?: string;
  spatialZones?: {
    foreground?: string;
    midground?: string;
    background?: string;
  };
  movementPaths?: string;
  elevationAndScale?: string;
  sheetMode?: "single-establishing" | "multi-angle-sheet";
  sheetModeReason?: string;
  defaultExtras?: BackgroundExtras;
  englishDesc?: string;
}

export interface ExtractedMotionRuleInput {
  shotName: string;
  framingCode?: string;
  cameraAngle?: string;
  narrativeUse?: string;
  axisRule?: string;
  bodyMechanics?: string;
  lensAndDepth?: string;
  continuityRule?: string;
}

export interface ExtractedFactInput {
  category: string;
  fact: string;
  validFromChapter?: number;
  sourceNote?: string;
}

export interface ExtractedBiblePayload {
  characters: ExtractedCharacterInput[];
  outfits: ExtractedOutfitInput[];
  environments: ExtractedEnvironmentInput[];
  motionRules?: ExtractedMotionRuleInput[];
  worldFacts: ExtractedFactInput[];
}

export interface BibleMergeStats {
  addedCharacters: number;
  updatedCharacters: number;
  addedOutfits: number;
  addedEnvironments: number;
  addedMotionRules: number;
  addedFacts: number;
}

const NON_CHARACTER_SPEAKERS = new Set([
  "الراوي",
  "راوي",
  "راو",
  "سرد",
  "صوت",
  "مؤثر",
  "المشهد",
  "الشخصية",
  "النظام",
  "ملاحظة",
  "narrator",
  "sfx",
  "system",
  "scene",
]);

const PLACEHOLDER_VISUAL_TOKENS = new Set([
  "",
  "unspecified age",
  "average build",
  "distinctive eyes",
  "dark hair",
  "none yet",
  "neutral earth and slate",
]);

export function normalizeArabicEntityKey(raw: string): string {
  return (raw || "")
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isUsefulVisualValue(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return trimmed.length > 0 && !PLACEHOLDER_VISUAL_TOKENS.has(trimmed.toLowerCase());
}

function findMatchingCharacter(
  characters: CharacterEntry[],
  candidateName: string,
): CharacterEntry | undefined {
  const key = normalizeArabicEntityKey(candidateName);
  if (!key) return undefined;

  const exact = characters.find(
    (c) =>
      normalizeArabicEntityKey(c.canonicalName) === key ||
      c.aliases.some((a) => normalizeArabicEntityKey(a) === key),
  );
  if (exact) return exact;

  // Allow safe first-token matching when unique (e.g., "طارق" vs "طارق المنصور")
  const firstToken = key.split(" ")[0];
  if (firstToken.length >= 2) {
    const partialMatches = characters.filter((c) => {
      const cFirst = normalizeArabicEntityKey(c.canonicalName).split(" ")[0];
      return cFirst === firstToken;
    });
    if (partialMatches.length === 1) return partialMatches[0];
  }
  return undefined;
}

export function inferEntityType(
  name: string,
  roleHint?: string,
  existingType?: CharacterEntityType,
  visualHint?: string,
): CharacterEntityType {
  if (existingType && ["human", "dragon", "creature", "spirit"].includes(existingType)) {
    return existingType;
  }
  const cleanName = (name || "").toLowerCase();
  const cleanRole = (roleHint || "")
    .toLowerCase()
    .replace(/(?:قاتل|صياد|صائده?|صائد|مروض|عدو|قاهر|سلالة|ضد)\s*(?:ال)?تنانين|dragon[-_\s]?slayer|dragon[-_\s]?hunter/gi, "");
  const cleanVis = (visualHint || "").toLowerCase();

  // Check canonical name first (strongest signal)
  if (/^تنين|تنين\s|فرخ\s*(?:ال)?تنين|التنين\s|wyvern|drake|dragon/.test(cleanName)) {
    return "dragon";
  }
  if (/الهمس\s*المظلم|همس\s*مظلم|^طيف|^شبح|^روح|wraith|spirit|ghost|phantom|shadow entity/.test(cleanName)) {
    return "spirit";
  }
  if (/^وحش|^مخلوق|^كائن|^غول|^عفريت|beast|monster|creature|mutant|hound/.test(cleanName)) {
    return "creature";
  }

  // Fallback to role/anatomy ONLY when unambiguous creature terms remain (never human-role phrases)
  if (/\b(?:ancient|colossal|massive|winged)\b.*\bdragon\b|آخر التنانين|تنين قديم|تنين أسود|تنين اسود|reptilian|wingspan|dragon skull/.test(`${cleanRole} ${cleanVis}`)) {
    return "dragon";
  }
  if (/كيان ظلي|طيف غير بشري|spectral apparition|amorphous shadow/.test(`${cleanRole} ${cleanVis}`)) {
    return "spirit";
  }
  if (/وحش غير بشري|مخلوق غير بشري|non-humanoid monster|quadrupedal beast/.test(`${cleanRole} ${cleanVis}`)) {
    return "creature";
  }
  return "human";
}

export function isNonHumanEntity(char: {
  canonicalName: string;
  role?: string;
  entityType?: CharacterEntityType;
  visualFixed?: Partial<CharacterEntry["visualFixed"]>;
}): boolean {
  const t = inferEntityType(
    char.canonicalName,
    char.role,
    char.entityType,
    `${char.visualFixed?.ageLook || ""} ${char.visualFixed?.build || ""}`,
  );
  return t !== "human";
}

const FEMALE_NAMES_HINT = [
  "ليلى", "ندى", "سلمى", "مريم", "نور", "سارة", "ساره", "آية", "اية", "هبة", "فاطمة",
  "عائشة", "أمل", "امل", "دينا", "رنا", "ياسمين", "هند", "زهراء", "زينب", "حسناء",
  "أمينة", "امينة", "مي", "لينا", "تالا", "جنى", "ريم", "شيرين", "هناء", "هدى",
  "إيمان", "سميرة", "نورة", "منى", "أروى", "شهد", "لجين", "سعاد", "عبير", "ربى",
  "layla", "leila", "nada", "salma", "maryam", "noor", "sara", "sarah", "aya", "heba",
  "fatima", "aisha", "amal", "dina", "rana", "yasmin", "hend", "zahra", "zainab",
  "amina", "lina", "reem", "hana", "huda", "mona", "arwa", "elena", "maya", "claire",
];

export function inferCharacterGender(
  name: string,
  roleHint?: string,
  explicitGender?: CharacterGender | string | null,
): CharacterGender {
  if (explicitGender === "female" || explicitGender === "male") return explicitGender;
  const hayRaw = `${name || ""} ${roleHint || ""}`.toLowerCase();
  if (/\bfemale\b|\bwoman\b|\bgirl\b|\bheroine\b|\blady\b|\bqueen\b|\bprincess\b/.test(hayRaw)) {
    return "female";
  }
  if (/\bmale\b|\bman\b|\bboy\b|\bhero\b|\bking\b|\bprince\b/.test(hayRaw)) {
    return "male";
  }
  const firstToken = (name || "").trim().split(/\s+/)[0]?.toLowerCase() || "";
  if (FEMALE_NAMES_HINT.some((fn) => firstToken === fn || firstToken.startsWith(fn))) {
    return "female";
  }
  if (/بطلة|صحفية|الصحفية|أمينة|امينة|محققة|مهندسة|طبيبة|أستاذة|باحثة|مراسلة|محاسبة|ملكة|أميرة|امرأة|فتاة|أخت|زوجة|ابنة/.test(hayRaw)) {
    return "female";
  }
  return "male";
}

export interface CastPalettePreset {
  id: string;
  labelAr: string;
  colorNameEn: string;
  hex: string;
  accentEn: string;
}

export const DISTINCT_CAST_PALETTES: CastPalettePreset[] = [
  { id: "deep-navy", labelAr: "كحلي داكن مع فضي", colorNameEn: "deep navy", hex: "#1F3557", accentEn: "cool silver clasps" },
  { id: "muted-burgundy", labelAr: "عنابي هادئ مع كريمي", colorNameEn: "muted burgundy", hex: "#6B2D3D", accentEn: "warm cream inner layer" },
  { id: "dusty-teal", labelAr: "أزرق مخضّر مغبّر مع رمادي", colorNameEn: "dusty teal", hex: "#2D5F66", accentEn: "pale stone buttons" },
  { id: "olive-green", labelAr: "زيتي عسكري مع نحاسي", colorNameEn: "olive green", hex: "#4B5939", accentEn: "brushed brass trim" },
  { id: "warm-taupe", labelAr: "بيج رمادي دافئ مع شوكولاتة", colorNameEn: "warm taupe", hex: "#7A6B58", accentEn: "dark espresso leather" },
  { id: "charcoal-obsidian", labelAr: "فحمي داكن مع لؤلؤي", colorNameEn: "charcoal obsidian", hex: "#26282E", accentEn: "pearl-gray piping" },
  { id: "ochre-camel", labelAr: "جملي دافئ مع أردوازي", colorNameEn: "warm camel ochre", hex: "#9E7038", accentEn: "slate wool trim" },
  { id: "rust-terracotta", labelAr: "قرميدي محروق مع كحلي", colorNameEn: "rust terracotta", hex: "#8A4632", accentEn: "matte iron buckles" },
  { id: "forest-pine", labelAr: "أخضر صنوبري مع عاجي", colorNameEn: "forest pine", hex: "#24473A", accentEn: "muted ivory collar" },
  { id: "slate-plum", labelAr: "برقوقي رمادي مع ذهبي مطفأ", colorNameEn: "slate plum", hex: "#4E3A54", accentEn: "aged bronze accents" },
  { id: "steel-blue", labelAr: "أزرق فولاذي مع أبيض مائل للرمادي", colorNameEn: "steel blue", hex: "#456380", accentEn: "off-white ribbed knit" },
  { id: "ash-cream", labelAr: "كريمي رمادي مع جرافيت", colorNameEn: "ash cream", hex: "#B9B2A3", accentEn: "graphite seams" },
];

export interface WardrobeTemplate {
  category: string;
  labelAr: string;
  genderFit: "male" | "female" | "any";
  roleKeywords: string[];
  frontTemplate: (colorEn: string, accentEn: string, modestSuffix: string) => string;
  backTemplate: (colorEn: string, accentEn: string) => string;
  materialsAr: (labelAr: string) => string;
}

export const ROLE_WARDROBE_CATALOG: WardrobeTemplate[] = [
  {
    category: "trench-coat",
    labelAr: "معطف تحقيق طويل",
    genderFit: "male",
    roleKeywords: ["محقق", "تحقيق", "بطل", "ضابط", "رئيسي"],
    frontTemplate: (c, a, m) => `Tailored double-breasted ${c} wool trench coat with storm flap and ${a}, worn over a high-neck dark knit shirt, straight trousers, lace-up leather boots${m}`,
    backTemplate: (c, a) => `Long ${c} trench coat rear with inverted center vent, belted waist tab with ${a}, structured shoulder yoke`,
    materialsAr: (l) => `صوف سميك ${l}، أزرار مطفأة، وحذاء جلدي عملي`,
  },
  {
    category: "three-piece-suit",
    labelAr: "بدلة رسمية ثلاثية القطع",
    genderFit: "male",
    roleKeywords: ["منسق", "مدير", "رجل أعمال", "دبلوماسي", "مستشار", "وزير", "هيئة", "تاجر"],
    frontTemplate: (c, a, m) => `Crisp ${c} three-piece tailored suit with fitted waistcoat, structured lapels, crisp pale collar shirt, silk tie and ${a}, dress shoes${m}`,
    backTemplate: (c, a) => `Sharp tailored ${c} suit jacket rear with twin side vents and tapered trousers, clean shoulder seams with ${a}`,
    materialsAr: (l) => `قماش صوفي مفصّل ${l}، قميص قطني ناعم، وحزام جلدي`,
  },
  {
    category: "tweed-jacket",
    labelAr: "سترة تويد أكاديمية",
    genderFit: "male",
    roleKeywords: ["محاسب", "أستاذ", "باحث", "كاتب", "أرشيف", "طبيب", "عالم", "مؤرخ"],
    frontTemplate: (c, a, m) => `Textured ${c} tweed blazer with suede elbow patches, buttoned waistcoat over pale shirt, rolled cuff detail, relaxed chinos and ${a}${m}`,
    backTemplate: (c) => `Structured ${c} tweed jacket back showing woven herringbone grain and central pleat, simple trouser silhouette`,
    materialsAr: (l) => `صوف تويد محبوك ${l}، رقع مرفق جلدية، وقميص كتان`,
  },
  {
    category: "work-shirt",
    labelAr: "قميص عمل ميداني عملي",
    genderFit: "male",
    roleKeywords: ["عامل", "مهندس", "فني", "حرفي", "حداد", "ميكانيكي", "متقاعد", "صياد"],
    frontTemplate: (c, a, m) => `Sturdy ${c} heavy-cotton button work shirt with chest utility pockets, rolled sleeves over ribbed undershirt, reinforced canvas trousers, heavy work boots and ${a}${m}`,
    backTemplate: (c) => `Simple practical ${c} work shirt back with shoulder gusset pleats and utility loop, rugged canvas trouser seat`,
    materialsAr: (l) => `قطن متين ${l}، جيوب أدوات، وأحذية عمل سميكة`,
  },
  {
    category: "bomber-jacket",
    labelAr: "سترة طيار / ميدان قصيرة",
    genderFit: "male",
    roleKeywords: ["سائق", "كشاف", "لص", "مقاتل", "طيار", "مراس", "شاب"],
    frontTemplate: (c, a, m) => `Cropped ${c} canvas field bomber jacket with stand-up ribbed collar and ${a}, layered over grey crewneck tee, tactical cargo pants, sturdy high-top boots${m}`,
    backTemplate: (c) => `Compact ${c} bomber jacket rear with gathered ribbed hem and articulated shoulder seams, utility cargo legs`,
    materialsAr: (l) => `قماش قنب معالج ${l}، ياقة محبوكة، وبنطال عملي متعدد الجيوب`,
  },
  {
    category: "field-parka",
    labelAr: "سترة باركا بقبعة عملية",
    genderFit: "male",
    roleKeywords: ["مراقب", "جندي", "حارس", "كشاف", "رحالة", "استطلاع"],
    frontTemplate: (c, a, m) => `Weatherproof ${c} hip-length field parka with drawstring waist, matte zip placket and ${a}, layered wool sweater underneath, dark insulated boots${m}`,
    backTemplate: (c) => `Clean ${c} hooded parka rear with flat folded hood, fishtail hem split and reinforced seams`,
    materialsAr: (l) => `قماش مقاوم للمطر ${l}، بطانة داخلية دافئة، وحبال شد قطنية`,
  },
  {
    category: "blazer-coat",
    labelAr: "بليزر طويل مفصّل للنساء",
    genderFit: "female",
    roleKeywords: ["صحفية", "مراسلة", "محامية", "محققة", "قائدة", "بطلة", "مديرة"],
    frontTemplate: (c, a, m) => `Modest longline ${c} structured blazer coat worn open over a high-neck blouse and ${a}, belted high-waist wide trousers, practical low-heel ankle boots${m}`,
    backTemplate: (c, a) => `Streamlined long ${c} tailored blazer back falling to mid-thigh with center vent and subtle waist darting, ${a}`,
    materialsAr: (l) => `كريب صوفي متماسك ${l}، بلوزة قطنية ساترة، وحقيبة كتف جلدية`,
  },
  {
    category: "long-cardigan",
    labelAr: "كارديغان طويل بأزرار وطبقات",
    genderFit: "female",
    roleKeywords: ["أمينة", "أرشيف", "باحثة", "كاتبة", "طبيبة", "معلمة", "أستاذة", "محاسبة"],
    frontTemplate: (c, a, m) => `Modest knee-length ${c} knitted trench cardigan layered over a crisp tucked high-collar shirt and ${a}, pleated midi skirt or relaxed wide-leg trousers, flat oxford shoes${m}`,
    backTemplate: (c) => `Softly draped ${c} knit cardigan rear with ribbed cuffs, waist sash tie, and flowing modest lower silhouette`,
    materialsAr: (l) => `صوف ناعم محبوك ${l}، قميص قطني فاتح، وأزرار خشبية مطفأة`,
  },
  {
    category: "tunic-vest",
    labelAr: "صديرية عملية فوق تونيك طويل",
    genderFit: "female",
    roleKeywords: ["مهندسة", "حرفية", "مقاتلة", "صانعة", "فنية", "رحالة", "استطلاع"],
    frontTemplate: (c, a, m) => `Modest mid-thigh ${c} structured vest worn over a loose long-sleeve linen tunic with ${a}, leather utility crossbody strap, full-length tapered cargo trousers, sturdy boots${m}`,
    backTemplate: (c, a) => `Practical ${c} utility vest back with small buckle cinch over flowing tunic hem, ${a}`,
    materialsAr: (l) => `كتان ثقيل وقماش متين ${l}، حزام جلدي عملي، وحذاء ميداني`,
  },
  {
    category: "flowing-overcoat",
    labelAr: "معطف كلاسيكي ناعم بحزام",
    genderFit: "female",
    roleKeywords: ["سيدة", "أميرة", "دبلوماسية", "مستشارة", "مريضة", "شخصية"],
    frontTemplate: (c, a, m) => `Elegant modest calf-length ${c} belted wool overcoat with rounded shawl collar and ${a}, long sleeves covering wrists, full-length tailored trousers, modest leather boots${m}`,
    backTemplate: (c) => `Graceful ${c} wrap overcoat rear with wide waist tie sash and flared modest pleated hem`,
    materialsAr: (l) => `جوخ صوفي ناعم ${l}، حزام قماشي عريض، وحواف مطرزة بهدوء`,
  },
  {
    category: "scholar-robe",
    labelAr: "رداء باحث/أكاديمي بطبقات",
    genderFit: "any",
    roleKeywords: ["عالم", "فيلسوف", "قاض", "حكيم", "مكتبي", "أرشيف", "كيميائي"],
    frontTemplate: (c, a, m) => `Layered modest ${c} scholar coat-robe with wide mandarin collar and ${a}, woven sash belt holding notebook satchel, full-length straight trousers, soft leather shoes${m}`,
    backTemplate: (c) => `Flowing ${c} scholar robe rear with double box-pleat along shoulder yoke and clean long hem`,
    materialsAr: (l) => `كتان منسوج ثقيل ${l}، ياقة مرتفعة، وحزام قماشي`,
  },
  {
    category: "hooded-cloak",
    labelAr: "عباءة سفر عملية بقبعة",
    genderFit: "any",
    roleKeywords: ["مسافر", "منفي", "هارب", "ساحر", "متجول", "حارس", "مخادع"],
    frontTemplate: (c, a, m) => `Layered travel outfit featuring a practical ${c} short hooded shoulder cloak clasped with ${a} over a high-neck long-sleeve tunic, belted trousers, worn travel boots${m}`,
    backTemplate: (c) => `Sweeping ${c} travel cloak rear draped smoothly over upper back and tunic, structured shoulder clasp`,
    materialsAr: (l) => `صوف سفر كثيف ${l}، مشبك معدني مطفأ، وجلد مدبوغ`,
  },
];

export function defaultVisualForEntityType(
  project: StudioProject,
  entityType: CharacterEntityType,
  name: string,
  roleHint?: string,
  indexSeed = 0,
  explicitGender?: CharacterGender,
): CharacterEntry["visualFixed"] {
  const isBw = project.styleProfile.id === "style-manga-bw-screentone";
  const isHatchling = /فرخ|صغير|hatchling|young|baby/.test(`${name} ${roleHint || ""}`.toLowerCase());

  if (entityType === "dragon") {
    if (isHatchling) {
      return {
        ageLook: "newly hatched mutated dragon hatchling (strictly non-humanoid beast)",
        build: "compact sinewy quadrupedal reptilian hatchling body, oversized jagged claws, stubby torn leathery wings, barbed whip tail",
        faceAndEyes: "elongated horned reptilian muzzle with sharp needle fangs, burning crimson slit-pupil eyes, jagged obsidian skull plates",
        hair: "NO hair — sharp ash-black bone spikes and serrated dorsal crest running down spine",
        marks: "cracked glowing magma fissures pulsing between wet dark scales, dripping dark venom around fangs",
        palette: isBw
          ? "Pure ink black scales, crisp white halftone bone ridges"
          : "Charred obsidian-black scales, volcanic ash-gray underbelly, glowing ember-crimson cracks and eye slits",
      };
    }
    return {
      ageLook: "colossal ancient winged black ash dragon (strictly non-humanoid four-legged winged beast)",
      build: "monumental armored reptilian body, massive tattered bat-like leather wings spanning wider than cliffs, thick muscular neck, heavy clawed talons, long spiked tail",
      faceAndEyes: "ferocious horned dragon skull with swept-back obsidian horns, gaping fanged jaws exhaling smoke, intense glowing amber-crimson slit-pupil eyes",
      hair: "NO hair — jagged charred-bone spinal crests, neck plates, and overlapping razor-edged volcanic scales",
      marks: "deep glowing magma cracks along chest ribs and wing membranes, drifting volcanic ash and embers pouring from scales",
      palette: isBw
        ? "Deep ink-black armored scales, stark white ember glow rim, harsh screentone ash"
        : "Matte charcoal-obsidian dragon scales, dark ash-slate wing membranes, molten ember-amber and crimson furnace glow inside chest and jaws",
    };
  }

  if (entityType === "creature") {
    return {
      ageLook: "feral non-humanoid dark-fantasy monster creature",
      build: "predatory hunched quadrupedal or monstrous non-human silhouette, razor claws, jagged dorsal carapace, powerful limbs",
      faceAndEyes: "monstrous fanged head with alien bone plates and glowing predatory slit eyes (zero human face)",
      hair: "NO human hair — textured armored hide, chitin ridges, jagged spines, or coarse dark mane",
      marks: "battle scars and glowing dark energy veins across hide",
      palette: isBw
        ? "Stark black silhouette hide, crisp halftone grey ridges"
        : "Ash charcoal hide, bone-ivory claws, sharp crimson or amber bioluminescent accents",
    };
  }

  if (entityType === "spirit") {
    return {
      ageLook: "abstract ethereal shadow entity / dark whisper apparition (non-humanoid spectral form)",
      build: "shifting amorphous pillar of jagged ink-black smoke tendrils, swirling ash ribbons, and fractured shadow silhouette with zero human body",
      faceAndEyes: "no human face — only hollow swirling darkness pierced by faint glowing pale-crimson or ember pinpoint eyes",
      hair: "NO hair — dissolving soot wisps and tattered ink smoke trails",
      marks: "floating faint fractured ember motes and smoky ink distortion streaks",
      palette: isBw
        ? "Pure pitch ink silhouette with jagged white negative-space cracks"
        : "Deep void obsidian ink smoke, muted cold slate mist, razor-thin glowing crimson-amber edge wisps",
    };
  }

  const gender = inferCharacterGender(name, roleHint, explicitGender);
  const castPalette = DISTINCT_CAST_PALETTES[Math.abs(indexSeed) % DISTINCT_CAST_PALETTES.length];
  const paletteDefault = isBw
    ? `Crisp black ink ${castPalette.id.replace("-", " ")} tonal split, stark white shirt highlights, monochrome halftone grey`
    : `${castPalette.colorNameEn} (${castPalette.hex}) dominant garment with ${castPalette.accentEn} and neutral slate shadows`;

  const maleHairOptions = [
    "tousled jet-black short hair with uneven windswept front bangs",
    "angular silver-ash short hair swept cleanly back at the temples",
    "cropped wavy warm-auburn hair with textured side layers",
    "medium slate-gray hair with asymmetrical bangs covering one brow",
    "curly dark espresso hair with defined undercut at the nape",
    "neatly parted dark chestnut short hair with side-swept temple fringe",
    "spiky charcoal-black hair trimmed tight around the ears",
  ];
  const femaleHairOptions = [
    "long dark chestnut hair tied neatly in a low bun with loose temple strands",
    "shoulder-length straight jet-black hair tucked behind both ears",
    "soft wavy espresso hair gathered into a modest low ponytail",
    "sleek dark auburn bob hair framing the jawline neatly",
    "braided midnight-indigo hair draped over one shoulder",
    "softly layered warm-brown mid-back hair with light side bangs",
  ];
  const maleEyeOptions = [
    "sharp narrowed amber-gold eyes, sculpted masculine square jawline, straight high nose bridge, thick dark brows",
    "cool hooded steel-blue eyes, lean angular masculine face, calm flat mouth line, straight brows",
    "intense deep crimson-brown eyes, broad determined chin, firm jaw, heavy brows",
    "tired sharp slate-gray eyes with subtle under-eye shadows, defined cheekbones, crisp brow ridge",
    "alert golden-olive eyes, rugged mature square jaw, faint laugh lines",
    "warm hazel-copper eyes behind thin wire-rim glasses, lean rectangular jaw, composed brow",
  ];
  const femaleEyeOptions = [
    "expressive almond emerald-green eyes with defined upper lashes, softer oval feminine jawline, neatly arched brows",
    "warm hazel-amber rounded eyes, delicate tapered chin, gentle cheekbones, graceful curved brows",
    "clear slate-blue eyes with crisp lashes, refined heart-shaped feminine face, poised calm lips",
    "sharp dark-espresso almond eyes behind thin oval glasses, graceful narrow jaw, refined arched brows",
    "soft violet-gray expressive eyes, smooth rounded cheekbones, subtle rosy lips, neat slender brows",
    "keen honey-brown eyes, balanced oval feminine face, slender nose bridge, crisp upper lashes",
  ];
  const maleAgeBuildOptions = [
    { age: "early 20s agile young man", build: "tall lean athletic male silhouette with broad shoulders and narrow waist" },
    { age: "late 20s composed man", build: "medium upright masculine build with firm shoulders and poised hands" },
    { age: "mid 30s seasoned veteran man", build: "broad sturdy muscular male build with grounded stance" },
    { age: "early 40s austere authority man", build: "tall narrow imposing masculine silhouette with squared shoulders" },
    { age: "late 50s older weathered man", build: "slightly stooped wiry male frame with seasoned posture" },
    { age: "mid 20s observant male scholar", build: "slim bookish masculine frame with neat posture" },
  ];
  const femaleAgeBuildOptions = [
    { age: "early 20s poised young woman", build: "slender graceful feminine silhouette with softer narrower shoulders" },
    { age: "mid 20s sharp observant woman", build: "slim medium-height feminine build with poised upright posture" },
    { age: "late 20s confident professional woman", build: "tall slender feminine silhouette with balanced shoulder-to-hip ratio" },
    { age: "early 30s composed woman", build: "mature graceful feminine frame with calm steady posture" },
    { age: "late teens bright apprentice woman", build: "petite nimble feminine frame with alert lively posture" },
  ];
  const marksOptions = [
    "faint diagonal nick across the outer left eyebrow",
    "small dark mole beneath the right lower eyelid",
    "clean thin-framed brass reading glasses and ink-stained fingertips",
    "subtle pale burn scar along the side of the neck",
    "faint expression crease between the brows",
    "minimalist silver ear stud and defined cheekbones",
    "light freckles dusted lightly across the nose bridge",
    "short healed scar along the outer jawline",
  ];

  const isFemale = gender === "female";
  const agePool = isFemale ? femaleAgeBuildOptions : maleAgeBuildOptions;
  const hairPool = isFemale ? femaleHairOptions : maleHairOptions;
  const eyePool = isFemale ? femaleEyeOptions : maleEyeOptions;
  const pickedProfile = agePool[Math.abs(indexSeed * 3 + name.length) % agePool.length];
  const pickedHair = hairPool[Math.abs(indexSeed * 5 + name.length) % hairPool.length];
  const pickedEyes = eyePool[Math.abs(indexSeed * 7 + name.length) % eyePool.length];
  const pickedMark = marksOptions[Math.abs(indexSeed * 11 + name.length) % marksOptions.length];

  const isCombatRole = roleHint?.includes("مقاتل") || roleHint?.includes("حارس");
  const buildFinal = isCombatRole
    ? isFemale
      ? "fit agile feminine athletic build with toned poise and balanced shoulders"
      : "sturdy athletic masculine combat build with broad shoulders"
    : pickedProfile.build;

  return {
    ageLook: pickedProfile.age,
    build: buildFinal,
    faceAndEyes: pickedEyes,
    hair: pickedHair,
    marks: pickedMark,
    palette: paletteDefault,
  };
}

export function defaultExclusionsForEntityType(entityType: CharacterEntityType): string[] {
  if (entityType === "dragon" || entityType === "creature") {
    return [
      "human face",
      "human body",
      "humanoid dragon",
      "dragon-man",
      "gijinka",
      "anime boy",
      "anime girl",
      "human hair",
      "wearing clothes",
      "coat",
      "armor suit",
      "3d plastic shading",
    ];
  }
  if (entityType === "spirit") {
    return [
      "human face",
      "anime boy",
      "anime girl",
      "normal clothing",
      "trench coat",
      "flesh skin",
      "3d plastic shading",
    ];
  }
  return ["wrong hair color", "inconsistent eyes", "3d plastic shading"];
}

function defaultCharacterVisual(
  project: StudioProject,
  name: string,
  roleHint?: string,
  indexSeed = 0,
  explicitType?: CharacterEntityType,
  explicitGender?: CharacterGender,
): CharacterEntry["visualFixed"] {
  const entityType = inferEntityType(name, roleHint, explicitType);
  return defaultVisualForEntityType(project, entityType, name, roleHint, indexSeed, explicitGender);
}

export function pickDistinctWardrobeAndPalette(
  project: StudioProject,
  character: CharacterEntry,
  existingOutfits: OutfitVersion[] = project.outfits,
  seedOffset = 0,
): { template: WardrobeTemplate; palette: CastPalettePreset } {
  const gender = inferCharacterGender(character.canonicalName, character.role, character.gender);
  const roleLower = (character.role || "").toLowerCase();

  const usedColors = new Set<string>();
  const usedCategories = new Set<string>();
  for (const o of existingOutfits) {
    if (o.characterId === character.id) continue;
    if (o.primaryColorHex) usedColors.add(o.primaryColorHex.toUpperCase());
    if (o.garmentCategory) usedCategories.add(o.garmentCategory);
  }
  for (const c of project.characters) {
    if (c.id === character.id) continue;
    if (c.primaryColorHex) usedColors.add(c.primaryColorHex.toUpperCase());
    if (c.primaryGarment) usedCategories.add(c.primaryGarment);
  }

  const genderPool = ROLE_WARDROBE_CATALOG.filter(
    (t) => t.genderFit === gender || t.genderFit === "any",
  );
  const roleMatched = genderPool.filter((t) =>
    t.roleKeywords.some((kw) => roleLower.includes(kw)),
  );
  const candidateTemplates = roleMatched.length > 0 ? roleMatched : genderPool;

  const unusedTemplate = candidateTemplates.find((t) => !usedCategories.has(t.category))
    || genderPool.find((t) => !usedCategories.has(t.category))
    || candidateTemplates[Math.abs(seedOffset + character.canonicalName.length) % candidateTemplates.length];

  const startIdx = Math.abs(seedOffset + project.characters.findIndex((c) => c.id === character.id) + character.canonicalName.length);
  let chosenPalette: CastPalettePreset | undefined;
  for (let i = 0; i < DISTINCT_CAST_PALETTES.length; i += 1) {
    const p = DISTINCT_CAST_PALETTES[(startIdx + i) % DISTINCT_CAST_PALETTES.length];
    if (!usedColors.has(p.hex.toUpperCase())) {
      chosenPalette = p;
      break;
    }
  }
  if (!chosenPalette) {
    chosenPalette = DISTINCT_CAST_PALETTES[startIdx % DISTINCT_CAST_PALETTES.length];
  }

  return { template: unusedTemplate, palette: chosenPalette };
}

export function defaultOutfitForCharacter(
  project: StudioProject,
  character: CharacterEntry,
  chapterNumber: number,
  outfitHint?: ExtractedOutfitInput,
  existingOutfits: OutfitVersion[] = project.outfits,
): OutfitVersion {
  const isBw = project.styleProfile.id === "style-manga-bw-screentone";
  const entityType = inferEntityType(character.canonicalName, character.role, character.entityType, character.visualFixed.ageLook);
  if (entityType !== "human") {
    const surfaceDesc =
      entityType === "dragon"
        ? "Natural volcanic obsidian dragon scales, armored chest plates, jagged dorsal spikes, leathery tattered wings (ZERO human clothing)"
        : entityType === "spirit"
          ? "Swirling ink-black smoke tendrils and ash-slate ethereal mist (ZERO human clothing)"
          : "Natural armored creature hide, bone plates, jagged claws (ZERO human clothing)";
    return {
      id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      characterId: character.id,
      label: outfitHint?.label?.trim() || `الهيئة الطبيعية — غير بشري`,
      versionTag: `nat-v${chapterNumber}.0`,
      validFromChapter: outfitHint?.validFromChapter || Math.max(1, chapterNumber),
      validToChapter: null,
      garmentCategory: `natural-${entityType}`,
      primaryColorHex: "#1E1F24",
      frontDesc: surfaceDesc,
      backDesc: surfaceDesc,
      materialsAndColors:
        entityType === "dragon"
          ? "حراشف بازلتية سوداء، قرون، وأغشية أجنحة متوهجة بالحمم"
          : entityType === "spirit"
            ? "دخان حبر أسود وشظايا رماد طافية"
            : "جلد وحش مدرّع ومخالب عظمية",
      conditionState: outfitHint?.conditionState?.trim() || "هيئة طبيعية كاملة",
    };
  }

  const gender = inferCharacterGender(character.canonicalName, character.role, character.gender);
  const { template, palette } = pickDistinctWardrobeAndPalette(project, character, existingOutfits);
  const preferHijab = gender === "female" && project.contentGuardrails?.preferHijabForWomen === true;
  const modestSuffix = preferHijab
    ? ", paired with a matching modest headscarf/hijab neatly covering hair and neck"
    : "";

  const fallbackFront = isBw
    ? `${template.frontTemplate("stark monochrome charcoal/slate", "clean white contrast seams", modestSuffix)} (crisp black ink halftone finish)`
    : template.frontTemplate(palette.colorNameEn, palette.accentEn, modestSuffix);
  const fallbackBack = template.backTemplate(
    isBw ? "monochrome charcoal" : palette.colorNameEn,
    isBw ? "crisp white contrast trim" : palette.accentEn,
  );

  return {
    id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    characterId: character.id,
    label: outfitHint?.label?.trim() || `${template.labelAr} — ${palette.labelAr.split(" ")[0]}`,
    versionTag: `out-v${chapterNumber}.0`,
    validFromChapter: outfitHint?.validFromChapter || Math.max(1, chapterNumber),
    validToChapter: null,
    garmentCategory: outfitHint?.garmentCategory || template.category,
    primaryColorHex: outfitHint?.primaryColorHex || palette.hex,
    frontDesc: outfitHint?.frontDesc?.trim() || fallbackFront,
    backDesc: outfitHint?.backDesc?.trim() || fallbackBack,
    materialsAndColors:
      outfitHint?.materialsAndColors?.trim() ||
      (isBw ? `حبر أسود صلب وتظليل شبكي رمادي (${template.labelAr})` : template.materialsAr(palette.labelAr)),
    conditionState: outfitHint?.conditionState?.trim() || "سليم وجاهز للمشهد",
  };
}

/**
 * Non-destructively merges extracted Characters, Outfits, Environments, MotionRules, and WorldFacts
 * into a StudioProject without overwriting locked fields, approved portraits, or canon facts.
 */
export function mergeExtractedBible(
  prev: StudioProject,
  payload: ExtractedBiblePayload,
  chapterNumber = 1,
): { project: StudioProject; stats: BibleMergeStats } {
  const stats: BibleMergeStats = {
    addedCharacters: 0,
    updatedCharacters: 0,
    addedOutfits: 0,
    addedEnvironments: 0,
    addedMotionRules: 0,
    addedFacts: 0,
  };

  const nextCharacters = prev.characters.map((c) => ({
    ...c,
    aliases: [...c.aliases],
    exclusions: [...c.exclusions],
    visualFixed: { ...c.visualFixed },
    knowledgeMatrix: [...c.knowledgeMatrix],
    lockedFields: [...c.lockedFields],
  }));

  // 1. Merge Characters
  (payload.characters || []).forEach((incoming, idx) => {
    const cleanName = (incoming.canonicalName || "").trim();
    if (!cleanName || cleanName.length < 2) return;
    if (NON_CHARACTER_SPEAKERS.has(normalizeArabicEntityKey(cleanName))) return;

    const existing = findMatchingCharacter(nextCharacters, cleanName);
    if (!existing) {
      const resolvedEntityType = inferEntityType(
        cleanName,
        incoming.role,
        incoming.entityType,
        `${incoming.visualFixed?.ageLook || ""} ${incoming.visualFixed?.build || ""}`,
      );
      const resolvedGender =
        resolvedEntityType === "human"
          ? inferCharacterGender(cleanName, incoming.role, incoming.gender)
          : undefined;
      const defaults = defaultCharacterVisual(
        prev,
        cleanName,
        incoming.role,
        nextCharacters.length + idx,
        resolvedEntityType,
        resolvedGender,
      );
      const vf = incoming.visualFixed || {};
      const incomingAgeLooksHuman =
        resolvedEntityType !== "human" &&
        /young adult|early 20s|teen|manhwa facial proportions|anime boy|anime girl/i.test(
          `${vf.ageLook || ""} ${vf.hair || ""}`,
        );
      const newChar: CharacterEntry = {
        id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        canonicalName: cleanName,
        aliases: Array.isArray(incoming.aliases)
          ? incoming.aliases.map((a) => a.trim()).filter(Boolean)
          : [],
        entityType: resolvedEntityType,
        gender: resolvedGender,
        role: (incoming.role || (resolvedEntityType === "dragon" ? "تنين / كيان أسطوري" : resolvedEntityType === "spirit" ? "طيف / همس مظلم" : resolvedEntityType === "creature" ? "مخلوق / وحش" : "شخصية محورية")).trim(),
        externalGoal: (incoming.externalGoal || "").trim(),
        internalNeed: (incoming.internalNeed || "").trim(),
        flaw: (incoming.flaw || "").trim(),
        voiceNotes: (incoming.voiceNotes || "نبرة متماسكة قصيرة الجمل مناسبة للمانهوا").trim(),
        visualFixed: incomingAgeLooksHuman
          ? defaults
          : {
              ageLook: isUsefulVisualValue(vf.ageLook) ? vf.ageLook.trim() : defaults.ageLook,
              build: isUsefulVisualValue(vf.build) ? vf.build.trim() : defaults.build,
              faceAndEyes: isUsefulVisualValue(vf.faceAndEyes) ? vf.faceAndEyes.trim() : defaults.faceAndEyes,
              hair: isUsefulVisualValue(vf.hair) ? vf.hair.trim() : defaults.hair,
              marks: isUsefulVisualValue(vf.marks) ? vf.marks.trim() : defaults.marks,
              palette: isUsefulVisualValue(vf.palette) ? vf.palette.trim() : defaults.palette,
            },
        exclusions:
          Array.isArray(incoming.exclusions) && incoming.exclusions.length > 0 && !incomingAgeLooksHuman
            ? incoming.exclusions.map((e) => e.trim()).filter(Boolean)
            : defaultExclusionsForEntityType(resolvedEntityType),
        portraitUrl: null,
        referenceApproved: false,
        referenceVersion: "ref-v1.0",
        knowledgeMatrix: Array.isArray(incoming.knowledgeRules)
          ? incoming.knowledgeRules
              .filter((r) => r?.secretOrFact?.trim())
              .map((r, rIdx) => ({
                id: `kr-${Date.now()}-${idx}-${rIdx}`,
                secretOrFact: r.secretOrFact.trim(),
                knownFromChapter:
                  typeof r.knownFromChapter === "number" && r.knownFromChapter > 0
                    ? r.knownFromChapter
                    : null,
                forbiddenPhraseHint: r.forbiddenPhraseHint?.trim() || undefined,
              }))
          : [],
        currentInjuries: "لا توجد إصابات مسجلة",
        currentItems: (incoming.currentItems || "").trim(),
        lockedFields: ["canonicalName"],
      };
      nextCharacters.push(newChar);
      stats.addedCharacters += 1;
      return;
    }

    // Update only unlocked & empty/placeholder fields on existing character
    const locked = new Set(existing.lockedFields);
    let touched = false;

    if (!locked.has("role") && !existing.role.trim() && incoming.role?.trim()) {
      existing.role = incoming.role.trim();
      touched = true;
    }
    if (!locked.has("externalGoal") && !existing.externalGoal.trim() && incoming.externalGoal?.trim()) {
      existing.externalGoal = incoming.externalGoal.trim();
      touched = true;
    }
    if (!locked.has("internalNeed") && !existing.internalNeed.trim() && incoming.internalNeed?.trim()) {
      existing.internalNeed = incoming.internalNeed.trim();
      touched = true;
    }
    if (!locked.has("flaw") && !existing.flaw.trim() && incoming.flaw?.trim()) {
      existing.flaw = incoming.flaw.trim();
      touched = true;
    }
    if (!locked.has("voiceNotes") && !existing.voiceNotes.trim() && incoming.voiceNotes?.trim()) {
      existing.voiceNotes = incoming.voiceNotes.trim();
      touched = true;
    }
    if (!locked.has("currentItems") && !existing.currentItems.trim() && incoming.currentItems?.trim()) {
      existing.currentItems = incoming.currentItems.trim();
      touched = true;
    }

    if (!locked.has("visualFixed") && incoming.visualFixed) {
      const vfKeys: (keyof CharacterEntry["visualFixed"])[] = [
        "ageLook",
        "build",
        "faceAndEyes",
        "hair",
        "marks",
        "palette",
      ];
      for (const k of vfKeys) {
        const cur = existing.visualFixed[k];
        const inc = incoming.visualFixed[k];
        if (!isUsefulVisualValue(cur) && isUsefulVisualValue(inc)) {
          existing.visualFixed[k] = inc.trim();
          touched = true;
        }
      }
    }

    if (Array.isArray(incoming.knowledgeRules)) {
      for (const kr of incoming.knowledgeRules) {
        const factText = (kr.secretOrFact || "").trim();
        if (!factText) continue;
        const factKey = normalizeArabicEntityKey(factText);
        const dup = existing.knowledgeMatrix.some(
          (k) => normalizeArabicEntityKey(k.secretOrFact) === factKey,
        );
        if (!dup) {
          existing.knowledgeMatrix.push({
            id: `kr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            secretOrFact: factText,
            knownFromChapter:
              typeof kr.knownFromChapter === "number" && kr.knownFromChapter > 0
                ? kr.knownFromChapter
                : null,
            forbiddenPhraseHint: kr.forbiddenPhraseHint?.trim() || undefined,
          });
          touched = true;
        }
      }
    }

    if (touched) stats.updatedCharacters += 1;
  });

  // 2. Merge Outfits (and guarantee every character has at least 1 distinct starter outfit)
  const nextOutfits = [...prev.outfits];
  (payload.outfits || []).forEach((incomingOutfit) => {
    const owner = findMatchingCharacter(nextCharacters, incomingOutfit.characterName);
    if (!owner) return;
    const labelClean = (incomingOutfit.label || "").trim() || `الزي الرئيسي — الفصل ${chapterNumber}`;
    const labelKey = normalizeArabicEntityKey(labelClean);
    const dup = nextOutfits.some(
      (o) =>
        o.characterId === owner.id &&
        normalizeArabicEntityKey(o.label) === labelKey,
    );
    if (!dup) {
      const created = defaultOutfitForCharacter(prev, owner, chapterNumber, incomingOutfit, nextOutfits);
      if (!owner.primaryGarment && created.garmentCategory) owner.primaryGarment = created.garmentCategory;
      if (!owner.primaryColorHex && created.primaryColorHex) owner.primaryColorHex = created.primaryColorHex;
      nextOutfits.push(created);
      stats.addedOutfits += 1;
    }
  });

  nextCharacters.forEach((char) => {
    const hasOutfit = nextOutfits.some((o) => o.characterId === char.id);
    if (!hasOutfit) {
      const created = defaultOutfitForCharacter(prev, char, chapterNumber, undefined, nextOutfits);
      if (!char.primaryGarment && created.garmentCategory) char.primaryGarment = created.garmentCategory;
      if (!char.primaryColorHex && created.primaryColorHex) char.primaryColorHex = created.primaryColorHex;
      nextOutfits.push(created);
      stats.addedOutfits += 1;
    }
  });

  // 3. Merge Environments (with deep spatial, directional, and movement enrichment)
  const nextEnvironments = [...prev.environments];
  (payload.environments || []).forEach((incomingEnv) => {
    const cleanName = (incomingEnv.name || "").trim();
    if (!cleanName || cleanName.length < 2) return;
    const envKey = normalizeArabicEntityKey(cleanName);
    if (!envKey || envKey === "موقع غير محدد") return;
    const targetIdx = nextEnvironments.findIndex((e) => {
      const ek = normalizeArabicEntityKey(e.name);
      return ek === envKey || (ek.length >= 6 && envKey.includes(ek)) || (envKey.length >= 6 && ek.includes(envKey));
    });
    const normalizedZones =
      incomingEnv.spatialZones &&
      (incomingEnv.spatialZones.foreground || incomingEnv.spatialZones.midground || incomingEnv.spatialZones.background)
        ? {
            foreground: incomingEnv.spatialZones.foreground?.trim() || "",
            midground: incomingEnv.spatialZones.midground?.trim() || "",
            background: incomingEnv.spatialZones.background?.trim() || "",
          }
        : undefined;

    if (targetIdx < 0) {
      const baseEnv: EnvironmentEntry = {
        id: `env-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        versionTag: `env-v${chapterNumber}.0`,
        compassLayout: incomingEnv.compassLayout?.trim() || "",
        landmarks: incomingEnv.landmarks?.trim() || "",
        lightingDefault: incomingEnv.lightingDefault?.trim() || "",
        weatherAndTime: incomingEnv.weatherAndTime?.trim() || "",
        materialsAndPalette: incomingEnv.materialsAndPalette?.trim() || "",
        stateChanges: incomingEnv.stateChanges?.trim() || `رُصد في الفصل ${chapterNumber}`,
        spatialZones: normalizedZones,
        movementPaths: incomingEnv.movementPaths?.trim() || undefined,
        elevationAndScale: incomingEnv.elevationAndScale?.trim() || undefined,
        sheetMode: incomingEnv.sheetMode,
        sheetModeReason: incomingEnv.sheetModeReason?.trim() || undefined,
        defaultExtras: incomingEnv.defaultExtras,
        englishDesc: incomingEnv.englishDesc?.trim() || undefined,
        referenceUrl: null,
      };
      nextEnvironments.push(enrichEnvironmentDetailsLocally(baseEnv, prev));
      stats.addedEnvironments += 1;
    } else {
      const cur = nextEnvironments[targetIdx];
      const merged: EnvironmentEntry = {
        ...cur,
        compassLayout:
          cur.compassLayout && cur.compassLayout !== "مدخل رئيسي أمامي وعمق معماري متدرج"
            ? cur.compassLayout
            : incomingEnv.compassLayout?.trim() || cur.compassLayout,
        landmarks:
          cur.landmarks && !cur.landmarks.startsWith("معالم ")
            ? cur.landmarks
            : incomingEnv.landmarks?.trim() || cur.landmarks,
        lightingDefault: cur.lightingDefault?.trim() || incomingEnv.lightingDefault?.trim() || "",
        weatherAndTime: cur.weatherAndTime?.trim() || incomingEnv.weatherAndTime?.trim() || "",
        materialsAndPalette: cur.materialsAndPalette?.trim() || incomingEnv.materialsAndPalette?.trim() || "",
        stateChanges:
          cur.stateChanges && cur.stateChanges !== "لا تغييرات بعد"
            ? cur.stateChanges
            : incomingEnv.stateChanges?.trim() || `رُصد في الفصل ${chapterNumber}`,
        spatialZones: {
          foreground: cur.spatialZones?.foreground?.trim() || normalizedZones?.foreground || "",
          midground: cur.spatialZones?.midground?.trim() || normalizedZones?.midground || "",
          background: cur.spatialZones?.background?.trim() || normalizedZones?.background || "",
        },
        movementPaths: cur.movementPaths?.trim() || incomingEnv.movementPaths?.trim() || undefined,
        elevationAndScale: cur.elevationAndScale?.trim() || incomingEnv.elevationAndScale?.trim() || undefined,
        sheetMode: cur.sheetMode || incomingEnv.sheetMode,
        sheetModeReason: cur.sheetModeReason?.trim() || incomingEnv.sheetModeReason?.trim() || undefined,
        defaultExtras: cur.defaultExtras ?? incomingEnv.defaultExtras,
        englishDesc: cur.englishDesc?.trim() || incomingEnv.englishDesc?.trim() || undefined,
      };
      nextEnvironments[targetIdx] = enrichEnvironmentDetailsLocally(merged, prev);
    }
  });

  // 4. Merge Camera & Motion Rules
  const nextMotionRules: ShotMotionRule[] = [...prev.motionRules];
  (payload.motionRules || []).forEach((incomingRule) => {
    const shotName = (incomingRule.shotName || "").trim();
    if (!shotName || shotName.length < 2) return;
    const shotKey = normalizeArabicEntityKey(shotName);
    const angleKey = normalizeArabicEntityKey(incomingRule.cameraAngle || "");
    const exists = nextMotionRules.some(
      (r) =>
        normalizeArabicEntityKey(r.shotName) === shotKey &&
        (!angleKey || normalizeArabicEntityKey(r.cameraAngle) === angleKey),
    );
    if (!exists) {
      nextMotionRules.push({
        id: `mot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shotName,
        framingCode: (incomingRule.framingCode || "MS").trim().toUpperCase().slice(0, 12),
        cameraAngle: (incomingRule.cameraAngle || "زاوية درامية متوازنة").trim(),
        narrativeUse:
          (incomingRule.narrativeUse || "إبراز إيقاع الحركة ورد الفعل داخل المشهد").trim(),
        axisRule:
          (incomingRule.axisRule || "الحفاظ على محور 180° واتجاه حركة ثابت بين اللوحات المتتالية.").trim(),
        bodyMechanics: incomingRule.bodyMechanics?.trim() || undefined,
        lensAndDepth: incomingRule.lensAndDepth?.trim() || undefined,
        continuityRule: incomingRule.continuityRule?.trim() || undefined,
      });
      stats.addedMotionRules += 1;
    }
  });

  // 5. Merge World Facts
  const nextFacts: WorldFact[] = [...prev.worldFacts];
  (payload.worldFacts || []).forEach((incomingFact) => {
    const cleanFact = (incomingFact.fact || "").trim();
    if (!cleanFact || cleanFact.length < 8) return;
    const factKey = normalizeArabicEntityKey(cleanFact);
    const exists = nextFacts.some((f) => {
      const ek = normalizeArabicEntityKey(f.fact);
      return ek === factKey || (ek.length > 20 && factKey.includes(ek.slice(0, 24)));
    });
    if (!exists) {
      nextFacts.unshift({
        id: `fact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: incomingFact.category?.trim() || "قواعد العالم",
        fact: cleanFact,
        validFromChapter: Math.max(1, Number(incomingFact.validFromChapter) || chapterNumber),
        validToChapter: null,
        status: "approved",
        sourceNote: incomingFact.sourceNote?.trim() || `مستخرج تلقائيًا (الفصل ${chapterNumber})`,
      });
      stats.addedFacts += 1;
    }
  });

  return {
    project: {
      ...prev,
      characters: nextCharacters,
      outfits: nextOutfits,
      environments: nextEnvironments,
      motionRules: nextMotionRules,
      worldFacts: nextFacts,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    stats,
  };
}

function inferFramingCode(shotText: string): string {
  const s = shotText.toLowerCase();
  if (/ecu|فائقة القرب|على العينين|تفصيل/.test(s)) return "ECU";
  if (/cu|قريبة|مقربة/.test(s)) return "CU";
  if (/ws|واسعة|تأسيس|إطار كامل/.test(s)) return "WS";
  if (/low|منخفضة|سفلية/.test(s)) return "LOW";
  if (/high|علوية|طائر/.test(s)) return "HIGH";
  if (/ots|فوق الكتف/.test(s)) return "OTS";
  return "MS";
}

/**
 * Deterministic instant extractor (0 API calls): extracts speakers, scene locations,
 * camera/motion cues, protagonist/world rules, and starter outfits from plans & Fountain scripts.
 */
export function extractBibleLocallyFromProject(
  project: StudioProject,
  targetChapterId?: string,
): ExtractedBiblePayload {
  const charMap = new Map<string, ExtractedCharacterInput>();
  const envMap = new Map<string, ExtractedEnvironmentInput>();
  const motionMap = new Map<string, ExtractedMotionRuleInput>();
  const facts: ExtractedFactInput[] = [];

  const registerChar = (rawName: string, roleHint = "شخصية في الفصل") => {
    const name = rawName.replace(/[()[\]:：]/g, "").trim();
    if (!name || name.length < 2 || name.length > 28) return;
    const key = normalizeArabicEntityKey(name);
    if (!key || NON_CHARACTER_SPEAKERS.has(key)) return;
    if (
      /^(?:الرسالة|الرساله|الهاتف|التذكرة|التذكره|الساعة|الساعه|الورقة|الورقه|الملف|الملفه|الكشاف|الفانوس|البوابة|البوابه|الرسائل|التقارير|التقرير|الاسطرلاب|الإسطرلاب|الزر|الزرع|الخاتم|العقد|الوشاح|الوسادة|السيارة|السياره|المركبة|المركبه|المخطط|المخططه|الدفتر|الكتاب|الكتب|الاداة|الاداه|الادوات|العدسة|العدسه)$/i.test(
        name,
      )
    ) {
      return;
    }
    if (!charMap.has(key)) {
      charMap.set(key, {
        canonicalName: name,
        role: roleHint,
      });
    }
  };

  const registerEnv = (rawLocation: string, timeHint?: string, landmarksHint?: string) => {
    const cleaned = rawLocation
      .replace(/[\[\]()]/g, "")
      .replace(
        /^(?:المشهد|مشهد|الموقع|المكان|بيئة المشهد)(?:\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|\d+))?\s*[:：\-–]?\s*/i,
        "",
      )
      .trim();
    const parts = cleaned.split(/\s*[—–|]\s*/);
    const loc = (parts[0] || cleaned).trim();
    const weatherPart = timeHint?.trim() || parts[1]?.trim() || undefined;
    if (!loc || loc.length < 2 || loc.length > 64) return;
    const key = normalizeArabicEntityKey(loc);
    if (!key || key === "موقع غير محدد") return;
    if (!envMap.has(key)) {
      envMap.set(key, {
        name: loc,
        landmarks: landmarksHint?.trim() || `معالم «${loc}» المستخرجة من سياق المشاهد`,
        weatherAndTime: weatherPart,
      });
    }
  };

  const registerMotionRule = (
    rawShotName: string,
    cameraAngle?: string,
    narrativeUse?: string,
    axisRule?: string,
  ) => {
    const shotName = rawShotName.replace(/[\[\]()]/g, "").trim();
    if (!shotName || shotName.length < 2 || shotName.length > 56) return;
    const key = `${normalizeArabicEntityKey(shotName)}::${normalizeArabicEntityKey(cameraAngle || "")}`;
    if (!motionMap.has(key)) {
      motionMap.set(key, {
        shotName,
        framingCode: inferFramingCode(`${shotName} ${cameraAngle || ""}`),
        cameraAngle: cameraAngle?.trim() || "زاوية سينمائية ديناميكية",
        narrativeUse: narrativeUse?.trim() || "توجيه بؤرة الانتباه وإيقاع الحركة في المانهوا",
        axisRule: axisRule?.trim() || "ثبّت محور 180° وحافظ على اتجاه النظر والحركة بين اللوحات.",
      });
    }
  };

  const chaptersToScan = targetChapterId
    ? project.chapters.filter((c) => c.id === targetChapterId)
    : project.chapters;

  for (const ch of chaptersToScan) {
    // Scan plan scenes
    for (const sc of ch.plan.scenes) {
      if (sc.locationName) {
        registerEnv(
          sc.locationName,
          sc.timeOfDay,
          sc.title ? `${sc.locationName} (${sc.title})` : undefined,
        );
      }
      for (const person of sc.charactersInScene || []) {
        registerChar(person, "شخصية من مخطط المشاهد");
      }
    }

    // Scan storyboard panels & bubbles
    for (const p of ch.panels) {
      if (p.shotType && p.shotType.trim()) {
        registerMotionRule(p.shotType, p.cameraAngle, p.action, p.blockingAxis);
      }
      for (const b of p.bubbles) {
        if (b.kind !== "narration" && b.kind !== "sfx" && b.speaker) {
          registerChar(b.speaker, "متحدث في اللوحات");
        }
      }
    }

    // Scan active & other revisions
    const texts = ch.revisions.map((r) => r.text).filter(Boolean);
    for (const rawText of texts) {
      const parsed = parseComicScript(rawText);
      for (const pan of parsed.panels) {
        if (pan.locationName?.trim()) {
          registerEnv(pan.locationName);
        }
        if (pan.shotType?.trim()) {
          registerMotionRule(pan.shotType, pan.cameraAngle, pan.actionLines.join(" ").slice(0, 70));
        }
        for (const b of pan.bubbles) {
          if ((b.kind === "speech" || b.kind === "thought") && b.speaker) {
            registerChar(b.speaker, `متحدث في الفصل ${ch.number}`);
          }
        }
      }

      const lines = rawText.split(/\r?\n/);
      for (const l of lines) {
        const trimmed = l.trim();
        const sceneHeader = trimmed.match(
          /^#*\s*\[?(?:المشهد|مشهد)(?:\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+))?\s*[:：\-–]\s*(.+?)\]?$/,
        );
        if (sceneHeader?.[1]) {
          registerEnv(sceneHeader[1]);
        }

        const placeLine = trimmed.match(
          /^#*\s*(?:المكان|الموقع|بيئة المشهد|مكان الحدث)\s*[:：\-–]\s*(.+)$/,
        );
        if (placeLine?.[1]) {
          registerEnv(placeLine[1]);
        }

        const bracketLoc = trimmed.match(
          /[\[(](?:المكان|الموقع|موقع|بيئة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i,
        );
        if (bracketLoc?.[1]) {
          registerEnv(bracketLoc[1]);
        }

        const bracketCam = trimmed.match(
          /[\[(](?:لقطة|كاميرا|زاوية|حركة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i,
        );
        if (bracketCam?.[1]) {
          const camParts = bracketCam[1].split(/[—–\-|،]/).map((s) => s.trim()).filter(Boolean);
          registerMotionRule(camParts[0] || bracketCam[1], camParts[1], camParts[2]);
        }
      }
    }
  }

  // Also mine explicit bracketed locations, character roles, locations, and world rules
  // from Outline, Synopsis, SeasonArcs, and Discovery (so planned stories populate the Bible immediately).
  const storyTexts: { text: string; fromChapter: number; sourceNote: string }[] = [];
  if (project.synopsis.logline?.trim()) {
    storyTexts.push({ text: project.synopsis.logline, fromChapter: 1, sourceNote: "من الفكرة المحورية" });
  }
  if (project.synopsis.premise?.trim()) {
    storyTexts.push({ text: project.synopsis.premise, fromChapter: 1, sourceNote: "من الفرضية السردية" });
  }
  if (project.synopsis.endingNote?.trim()) {
    storyTexts.push({ text: project.synopsis.endingNote, fromChapter: 1, sourceNote: "من مسار الموسم" });
  }

  for (const beat of project.outline || []) {
    const bracketLoc = beat.summary?.match(/[\[(](?:المكان|الموقع|بيئة)\s*[:：\-–]\s*([^\]\)]+)[\])]/i);
    if (bracketLoc?.[1]) registerEnv(bracketLoc[1]);
    if (beat.summary?.trim()) {
      storyTexts.push({ text: beat.summary, fromChapter: 1, sourceNote: `من ${beat.stageLabel}` });
    }
    if (beat.turningPoint?.trim()) {
      storyTexts.push({ text: beat.turningPoint, fromChapter: 1, sourceNote: `من تحول ${beat.stageLabel}` });
    }
  }

  for (const arc of project.seasonArcs || []) {
    if (arc.scientificOrWorldRule?.trim()) {
      facts.push({
        category: "قانون العالم والسرد",
        fact: arc.scientificOrWorldRule.trim(),
        validFromChapter: arc.chapterRange?.[0] || 1,
        sourceNote: `من قوس «${arc.name}»`,
      });
    }
    for (const ev of arc.majorEvents || []) {
      if (ev?.trim()) {
        storyTexts.push({
          text: ev,
          fromChapter: arc.chapterRange?.[0] || 1,
          sourceNote: `من أحداث قوس «${arc.name}»`,
        });
      }
    }
    for (const chBeat of arc.chapters || []) {
      const chText = [chBeat.plotBeat, chBeat.transitionOut].filter(Boolean).join(" ");
      if (chText.trim()) {
        storyTexts.push({
          text: chText,
          fromChapter: chBeat.chapterNumber || 1,
          sourceNote: `من خطة الفصل ${chBeat.chapterNumber}`,
        });
      }
      if (chBeat.worldRuleApplied?.trim() && chBeat.worldRuleApplied.length > 18) {
        const keyNorm = normalizeArabicEntityKey(chBeat.worldRuleApplied);
        if (!facts.some((f) => normalizeArabicEntityKey(f.fact) === keyNorm)) {
          facts.push({
            category: "تطبيق قواعد القوس",
            fact: chBeat.worldRuleApplied.trim(),
            validFromChapter: chBeat.chapterNumber || 1,
            sourceNote: `من الفصل ${chBeat.chapterNumber}`,
          });
        }
      }
    }
  }

  const STOP_ARABIC_NAMES = new Set([
    "من", "في", "على", "إلى", "الى", "عن", "مع", "عند", "بعد", "قبل", "خلال", "بين",
    "الذي", "التي", "الذين", "الشاب", "الشابة", "المتقاعد", "القديم", "القديمة", "الجديد",
    "الأول", "الاول", "الثاني", "الثانية", "الرئيسي", "الرئيسية", "المحلي", "الميداني",
    "حول", "أمام", "امام", "تحت", "فوق", "ضد", "هذا", "هذه", "ذلك", "تلك", "كما", "لكن",
    "هنا", "هناك", "نفسه", "بسبب", "رغم", "منذ", "حتى", "عبر", "فقط", "دون",
    "ذو", "ذات", "ضبط", "فتح", "كسر", "جمع", "حل", "فك", "أثر", "سر", "أمر",
  ]);
  const ROLE_TITLE_PATTERN =
    /(?:المحقق(?:ة)?|الصحفي(?:ة)?(?:\s+الشابة)?|الشاهد(?:ة)?|المحاسب(?:ة)?|عامل\s+التحويل(?:\s+المتقاعد)?|أمينة\s+الأرشيف|أمين\s+الأرشيف|المنسق\s+الميداني|البطل(?:ة)?|القائد(?:ة)?|الطبيب(?:ة)?|المهندس(?:ة)?|الأستاذ(?:ة)?|المعلم(?:ة)?|الضابط|العميل(?:ة)?|الحارس(?:ة)?|الوزير|الأمير(?:ة)?|الملك(?:ة)?)\s+(?:الشاب(?:ة)?\s+|المتقاعد(?:ة)?\s+|المخضرم(?:ة)?\s+)?([\p{L}]{2,14}(?:\s+[\p{L}]{2,14})?)/gu;

  const SUPPORTING_ROLE_RE =
    /شاهد|عامل|أمينة|أمين|صحفي|منسق|حارس|مساعد|طبيب|مهندس|ثانوي|مهمش/i;

  const ENV_PHRASE_PATTERN =
    /(?:داخل|في|إلى|نحو|قرب|أمام|على)\s+((?:محطة|رصيف|الرصيف|أرشيف|بوابة|البوابة|مستودع|مقطورة|مقر|قاعة|مكتب|مختبر|مرصد|حجرة|الحي|المسار|معبد|قلعة|غابة|برج|ساحة|سوق|ميناء|مدرسة|أكاديمية|نفق|جسر|مستشفى|سجن|مكتبة)\s+(?:«[^»]{2,28}»|[\p{L}\p{N}]{2,16}(?:\s+(?:ال)?[\p{L}\p{N}]{2,16}){0,2}))/gu;

  for (const item of storyTexts) {
    const txt = item.text;
    for (const match of txt.matchAll(ROLE_TITLE_PATTERN)) {
      const fullHeader = match[0] || "";
      const candidateRaw = (match[1] || "").trim();
      const tokens: string[] = [];
      for (const tok of candidateRaw.split(/\s+/)) {
        const cleanTok = tok.replace(/[،.؛:!؟«»]/g, "");
        if (!cleanTok || cleanTok.length < 2 || STOP_ARABIC_NAMES.has(cleanTok)) break;
        if (/^(?:ب|ل|و|ف|ك)?ال/.test(cleanTok) && tokens.length === 0) break;
        tokens.push(cleanTok);
        if (tokens.length >= 2) break;
      }
      if (tokens.length === 0) continue;
      const cleanName = tokens.join(" ");
      if (cleanName.length < 2) continue;
      const rolePrefix = fullHeader.slice(0, fullHeader.lastIndexOf(match[1] || "")).trim();
      const isSupporting = SUPPORTING_ROLE_RE.test(rolePrefix);
      const roleText = isSupporting
        ? `${rolePrefix || "شخصية"} (شخصية ثانوية / محورية في الأحداث)`
        : rolePrefix || "شخصية محورية";

      // If single token matches existing full name (e.g. "طارق" vs "طارق المنصور"), keep fuller name
      const cleanKey = normalizeArabicEntityKey(cleanName);
      const alreadyLonger = Array.from(charMap.values()).some((c) => {
        const ck = normalizeArabicEntityKey(c.canonicalName);
        return ck !== cleanKey && ck.startsWith(`${cleanKey} `);
      });
      if (alreadyLonger) continue;

      registerChar(cleanName, roleText);
    }

    // Detect action-verb + Arabic full name (e.g. "يرتدي طارق المنصور", "يضرب طارق المنصور")
    const VERB_NAME_PATTERN =
      /(?:يرتدي|يتسلل|يتجه|يلتقي|يلاحظ|يرصد|يضرب|يعيد|يحمل|ينكر|يعرض|يحذر|يقود|ينفذ|يكشف|يلتقط|تتجه|تلتقي|تكشف)\s+([\p{L}]{2,12}\s+ال[\p{L}]{3,14})/gu;
    for (const match of txt.matchAll(VERB_NAME_PATTERN)) {
      const fullName = (match[1] || "").trim();
      const first = fullName.split(/\s+/)[0] || "";
      if (STOP_ARABIC_NAMES.has(first) || /^(?:ال|ب|ل|و|ف)/.test(first)) continue;
      registerChar(fullName, "شخصية رئيسية في القصة");
    }

    for (const match of txt.matchAll(ENV_PHRASE_PATTERN)) {
      const locCandidate = (match[1] || "")
        .replace(/[«»]/g, "")
        .replace(/\s+(?:الذي|التي|حيث|عند|قبل|بعد|في|من|مع|تحت|فوق|وتدرك|لمقابلة|بأدلة|برجال|المتصلة).*$/, "")
        .trim();
      if (locCandidate.length >= 4 && locCandidate.length <= 48) {
        const inferredPreset = inferSpatialArchetype(locCandidate, txt);
        registerEnv(locCandidate, undefined, `${inferredPreset.midground}؛ ${inferredPreset.background}`);
      }
    }
  }

  if (project.discovery.worldTwist?.trim()) {
    facts.push({
      category: "قانون العالم",
      fact: project.discovery.worldTwist.trim(),
      validFromChapter: 1,
      sourceNote: "من بطاقة الاكتشاف (World Twist)",
    });
  }
  if (project.discovery.protagonistGoalAndFlaw?.trim()) {
    const firstWord = project.discovery.protagonistGoalAndFlaw.trim().split(/[\s،:]/)[0];
    if (firstWord && firstWord.length >= 2 && firstWord.length <= 18) {
      registerChar(firstWord, "البطل الرئيسي");
    }
  }

  const characters = Array.from(charMap.values());
  const outfits: ExtractedOutfitInput[] = characters.map((c) => ({
    characterName: c.canonicalName,
    label: "الزي الافتتاحي — الفصل 1",
    validFromChapter: 1,
  }));

  return {
    characters,
    outfits,
    environments: Array.from(envMap.values()),
    motionRules: Array.from(motionMap.values()),
    worldFacts: facts,
  };
}

/**
 * Counts dialogue speakers, scene locations, & camera/motion cues across chapters not yet tracked in the Bible.
 */
export function countUnsyncedScriptEntities(project: StudioProject): {
  missingCharacters: string[];
  missingEnvironments: string[];
  missingMotionRules: string[];
  total: number;
} {
  const local = extractBibleLocallyFromProject(project);
  const missingCharacters = local.characters
    .map((c) => c.canonicalName)
    .filter((name) => !findMatchingCharacter(project.characters, name));

  const missingEnvironments = local.environments
    .map((e) => e.name)
    .filter((name) => {
      const envKey = normalizeArabicEntityKey(name);
      return !project.environments.some((env) => {
        const ek = normalizeArabicEntityKey(env.name);
        return (
          ek === envKey ||
          (ek.length >= 6 && envKey.includes(ek)) ||
          (envKey.length >= 6 && ek.includes(envKey))
        );
      });
    });

  const missingMotionRules = (local.motionRules || [])
    .map((m) => m.shotName)
    .filter(
      (shotName) =>
        !project.motionRules.some(
          (rule) => normalizeArabicEntityKey(rule.shotName) === normalizeArabicEntityKey(shotName),
        ),
    );

  return {
    missingCharacters,
    missingEnvironments,
    missingMotionRules,
    total: missingCharacters.length + missingEnvironments.length + missingMotionRules.length,
  };
}

/**
 * Unified AI + local fallback Bible synchronizer used by Overview, Workspace, and BibleView.
 */
export async function syncProjectBible(params: {
  project: StudioProject;
  targetChapter?: ChapterEntry | null;
  mode: "ai" | "local";
  runId?: string;
  signal?: AbortSignal;
}): Promise<{
  payload: ExtractedBiblePayload;
  source: "ai" | "local";
  provider?: string;
  model?: string;
  durationMs?: number;
  errorMessage?: string;
}> {
  const { project, targetChapter, mode, runId, signal } = params;
  const localPayload = extractBibleLocallyFromProject(project, targetChapter?.id);

  if (mode === "local") {
    return { payload: localPayload, source: "local" };
  }

  const activeRevText = targetChapter
    ? targetChapter.revisions.find((r) => r.id === targetChapter.activeRevisionId)?.text || ""
    : project.chapters
        .map((c) => {
          const rev = c.revisions.find((r) => r.id === c.activeRevisionId);
          return rev?.text ? `--- الفصل ${c.number}: ${c.title} ---\n${rev.text}` : "";
        })
        .filter(Boolean)
        .join("\n\n");

  const hasAnyStoryInput = Boolean(
    activeRevText.trim() ||
      project.synopsis.logline.trim() ||
      project.synopsis.premise.trim() ||
      project.outline.length > 0 ||
      (project.seasonArcs?.length || 0) > 0 ||
      project.discovery.protagonistGoalAndFlaw.trim() ||
      project.discovery.worldTwist.trim() ||
      targetChapter?.plan.scenes.length ||
      project.chapters.some((c) => c.plan.scenes.length > 0),
  );

  if (!hasAnyStoryInput) {
    return {
      payload: localPayload,
      source: "local",
      errorMessage: "أضف فكرة القصة أو مسودة فصل أولًا حتى يتمكن النظام من استخراج الشخصيات والأزياء والمواقع.",
    };
  }

  try {
    const res = await fetch("/api/studio/extract-bible", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        providerId: project.selectedTextProviderId || "gemini-server",
        modelOverride: project.selectedTextModel || undefined,
        runId,
        projectTitle: project.title,
        styleProfile: project.styleProfile,
        discovery: project.discovery,
        synopsis: project.synopsis,
        outline: project.outline,
        seasonArcs: (project.seasonArcs || []).map((arc) => ({
          arcNumber: arc.arcNumber,
          name: arc.name,
          chapterRange: arc.chapterRange,
          scientificOrWorldRule: arc.scientificOrWorldRule,
          majorEvents: arc.majorEvents,
          climaxAndHook: arc.climaxAndHook,
          chapters: (arc.chapters || []).slice(0, 12).map((ch) => ({
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            plotBeat: ch.plotBeat,
            worldRuleApplied: ch.worldRuleApplied,
            transitionOut: ch.transitionOut,
          })),
        })),
        chapterNumber: targetChapter?.number || 1,
        chapterTitle: targetChapter?.title || "",
        chapterPlan: targetChapter?.plan || null,
        allChapterPlans: project.chapters.map((c) => ({
          number: c.number,
          title: c.title,
          scenes: c.plan.scenes,
        })),
        draftText: activeRevText,
        existingCharacters: project.characters.map((c) => ({
          canonicalName: c.canonicalName,
          role: c.role,
          hasVisualFixed: isUsefulVisualValue(c.visualFixed.faceAndEyes),
        })),
        existingEnvironments: project.environments.map((e) => e.name),
        existingMotionRules: project.motionRules.map((m) => m.shotName),
        existingFacts: project.worldFacts.map((f) => f.fact),
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.data) {
      return {
        payload: localPayload,
        source: "local",
        errorMessage: json?.error || "تعذّر الاستخراج الذكي، تم التحويل للاستخراج المحلي الفوري.",
      };
    }

    const aiData = json.data as Partial<ExtractedBiblePayload>;
    const mergedPayload: ExtractedBiblePayload = {
      characters: Array.isArray(aiData.characters) ? [...aiData.characters] : [...localPayload.characters],
      outfits: Array.isArray(aiData.outfits) ? [...aiData.outfits] : [...localPayload.outfits],
      environments: Array.isArray(aiData.environments)
        ? [...aiData.environments]
        : [...localPayload.environments],
      motionRules: Array.isArray(aiData.motionRules)
        ? [...aiData.motionRules]
        : [...(localPayload.motionRules || [])],
      worldFacts: Array.isArray(aiData.worldFacts) ? [...aiData.worldFacts] : [...localPayload.worldFacts],
    };

    // Ensure any local Fountain speakers not returned by AI are still included
    for (const lc of localPayload.characters) {
      const k = normalizeArabicEntityKey(lc.canonicalName);
      if (
        !mergedPayload.characters.some(
          (c) => normalizeArabicEntityKey(c.canonicalName) === k,
        )
      ) {
        mergedPayload.characters.push(lc);
      }
    }

    // Ensure any local scene/plan environments omitted by AI are still included
    for (const le of localPayload.environments) {
      const k = normalizeArabicEntityKey(le.name);
      if (
        !mergedPayload.environments.some(
          (e) => normalizeArabicEntityKey(e.name) === k,
        )
      ) {
        mergedPayload.environments.push(le);
      }
    }

    // Ensure any local motion/shot rules omitted by AI are still included
    for (const lm of localPayload.motionRules || []) {
      const k = normalizeArabicEntityKey(lm.shotName);
      if (
        !(mergedPayload.motionRules || []).some(
          (m) => normalizeArabicEntityKey(m.shotName) === k,
        )
      ) {
        mergedPayload.motionRules = [...(mergedPayload.motionRules || []), lm];
      }
    }

    return {
      payload: mergedPayload,
      source: "ai",
      provider: json.provider,
      model: json.model,
      durationMs: json.durationMs,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return {
      payload: localPayload,
      source: "local",
      errorMessage: "تعذر الاتصال بالخادم، تم تطبيق الاستخراج المحلي من النصوص.",
    };
  }
}

export function buildBibleSyncRunLog(params: {
  runId: string;
  projectTitle: string;
  chapterLabel: string;
  provider?: string;
  model?: string;
  durationMs?: number;
  stats: BibleMergeStats;
}): ModelRun {
  const { runId, chapterLabel, provider, model, durationMs, stats } = params;
  return {
    id: runId,
    stage: "مزامنة الموسوعة تلقائيًا",
    chapterLabel,
    provider: provider || "gemini-server",
    model: model || "-",
    promptVersion: "bible-extract-v2.0",
    snapshotId: null,
    branchLabel: "bible-sync",
    status: "completed",
    durationMs: durationMs || 0,
    costDisplay: "غير متاحة من المزود",
    createdAt: new Date().toLocaleString("ar-EG"),
    note: `أُضيف: ${stats.addedCharacters} شخصيات، ${stats.addedOutfits} أزياء، ${stats.addedEnvironments} مواقع، ${stats.addedMotionRules} قواعد كاميرا، ${stats.addedFacts} حقائق.`,
  };
}

interface SpatialArchetypePreset {
  compassLayout: string;
  foreground: string;
  midground: string;
  background: string;
  movementPaths: string;
  elevationAndScale: string;
  englishDesc: string;
}

function inferSpatialArchetype(envName: string, extraText: string): SpatialArchetypePreset {
  const hay = `${envName} ${extraText}`.toLowerCase();
  if (/محطة|قطار|رصيف|سكة|station|train|platform|railway/.test(hay)) {
    return {
      compassLayout: "الجنوب: مدخل التذاكر والبوابة الحديدية | الوسط: الرصيف ومسار السكة المحوري | الشمال: نفق السكة المظلم | الشرق/الغرب: أعمدة فولاذية ومقاعد متقابلة",
      foreground: "بلاط رصيف مشروخ بحافة تحذير متآكلة ومسامير سكة صدئة في أسفل الكادر",
      midground: "أعمدة حديدية مبرشمة، لوحة مواعيد معلّقة، وممر ضيق يمتد بمحاذاة الرصيف",
      background: "قوس نفق خرساني غائر في الضباب وسقف زجاجي مكسور ينفذ منه ضوء مائل",
      movementPaths: "محور حركة طولي على امتداد الرصيف (شمال-جنوب) مع مخرج طوارئ شرقي وممرين متقاطعين تحت القوس",
      elevationAndScale: "سقف مقبب بارتفاع 9 أمتار مع انخفاض حوض السكة 1.4 متر تحت حافة الرصيف",
      englishDesc: "Abandoned railway station concourse, cracked stone platform edge foreground, riveted iron pillars and hanging departure board midground, rusted sunken tracks leading into misty arched tunnel background",
    };
  }
  if (/مختبر|ورشة|أجهزة|تجارب|lab|laboratory|workshop|alchemy/.test(hay)) {
    return {
      compassLayout: "الجنوب: الباب المصفح ومدخل الممر | الوسط: طاولة التجارب المركزية وحاملات الزجاج | الشمال: جدار الخزائن والأنابيب النحاسية | الشرق/الغرب: نوافذ تهوية علوية ورفوف أدوات",
      foreground: "أرضية حجرية داكنة مع أنابيب أرضية وأدوات قياس زجاجية على حافة المنضدة القريبة",
      midground: "طاولة عمل عريضة تتوسط الفضاء تحيط بها أجهزة تقطير نحاسية ورفوف مخطوطات",
      background: "جدار حجري مقوس تخترقه مواسير بخار ولوحة صمامات، وممر جانبي نصف مضاء",
      movementPaths: "ممر دائري ضيق حول الطاولة المركزية يقود إلى الباب الجنوبي وباب مخزن جانبي شمالاً",
      elevationAndScale: "غرفة حجرية مغلقة بسقف مرتفع 4.5 أمتار تتدلى منه سلاسل ومصابيح نحاسية",
      englishDesc: "Shadowy alchemical workshop interior, stone floor cables foreground, central copper-and-glass apparatus workbench midground, vaulted masonry arches and pipe wall background",
    };
  }
  if (/أرشيف|مكتبة|سجل|مخطوط|archive|library|vault/.test(hay)) {
    return {
      compassLayout: "الجنوب: البوابة الخشبية الثقيلة ومكتب الأمين | الوسط: ممرات الخزائن الطولية والمصباح المعلق | الشمال: خزنة المخطوطات السرية | الشرق/الغرب: سلالم منزلقة وشرفة علوية",
      foreground: "مكتب خشبي داكن متراكم عليه لفائف وخاتم حبر مع أرضية باركيه قديمة",
      midground: "صفوف متوازية من رفوف الأرشيف الشاهقة تصنع ممرًا منظوريًا ضيقًا في الوسط",
      background: "رواق علوي بدرابزين حديدي ونافذة زجاجية غائرة خلف بوابة الخزنة",
      movementPaths: "ممر مركزي مستقيم بين الأرفف مع ممرات عرضية ضيقة وسلم معدني يصعد للشرفة الشرقية",
      elevationAndScale: "قاعة مزدوجة الارتفاع (7 أمتار) ذات طابق ميزانين محيطي وأرفف ممتدة حتى السقف",
      englishDesc: "Towering dark-wood archive hall, ledger desk and stacked scrolls foreground, narrow corridor of floor-to-ceiling bookshelves midground, iron mezzanine balcony and arched vault background",
    };
  }
  if (/مرصد|برج|سطح|قبة|observatory|tower|rooftop|dome/.test(hay)) {
    return {
      compassLayout: "الجنوب: درج الصعود اللولبي | الوسط: منصة الرصد الدائرية والتلسكوب النحاسي | الشمال: الحافة المطلة على المدينة والوادي | الشرق/الغرب: أعمدة متصدعة وسور حجري منخفض",
      foreground: "درابزين حجري متشقق وأرضية مرصعة بدوائر رصد فلكية محفورة",
      midground: "جهاز الرصد المركزي وأعمدة قوسية تحيط بالمنصة المفتوحة",
      background: "قبة مفتوحة جزئيًا تكشف سماء ليلية عالية وخط أفق المدينة المتدرج",
      movementPaths: "دخول من الدرج اللولبي الجنوبي إلى محيط المنصة الدائرية مع ممر مكشوف نحو الشرفة الشمالية",
      elevationAndScale: "منصة مرتفعة مفتوحة للسماء بارتفاع قبة 11 مترًا وإطلالة سحيقة على المحيط",
      englishDesc: "Elevated stone observatory terrace, engraved brass compass floor foreground, cracked stone pillars and bronze astronomical rig midground, shattered dome opening onto deep night skyline background",
    };
  }
  if (/جسر|قنطرة|معبر|bridge|overpass|viaduct/.test(hay)) {
    return {
      compassLayout: "الشرق والغرب: طرفا العبور المربوطان بالضفتين | الوسط: قوس الجسر المكشوف وفوانيس الحافة | الأسفل: هاوية نهرية أو وادٍ ضبابي عميق",
      foreground: "حجر الرصف المبلل وحافة السور الحجري المكسور في مقدمة الكادر",
      midground: "امتداد ممر الجسر المكشوف وصف الفوانيس الحديدية المتباعدة بإيقاع منتظم",
      background: "بوابة القلعة أو أبراج الضفة المقابلة الغارقة في الضباب البعيد",
      movementPaths: "خط حركة مستقيم حرج (شرق-غرب) مع بروز جانبي عند الأعمدة للاحتماء",
      elevationAndScale: "جسر حجري طويل بعرض 5 أمتار يرتفع فوق هاوية بعمق شاهق",
      englishDesc: "Suspended ancient stone bridge, rain-slicked cobblestones and low parapet foreground, row of iron lanterns along narrow crossing midground, mist-shrouded fortress gatehouse on far bank background",
    };
  }
  if (/سوق|شارع|حي|ميناء|زقاق|market|street|alley|harbor|port/.test(hay)) {
    return {
      compassLayout: "الجنوب: مدخل الشارع الرئيسي | الوسط: ساحة الأكشاك المتقابلة وممر العربات | الشمال: تقاطع الأزقة الضيقة والدرج الحجري | الشرق/الغرب: واجهات حجرية وشرفات خشبية متدلية",
      foreground: "حجارة رصف مبللة وبرك مياه تعكس ضوء الفوانيس عند أسفل الكادر",
      midground: "أكشاك خشبية بأقمشة مظللة وأقواس حجرية تحدد عرض الممر الرئيسي",
      background: "زقاق صاعد متعرج وأسطح متدرجة مع فوانيس متباعدة في العمق",
      movementPaths: "شارع عرضي رئيسي تتفرع منه ثلاثة أزقة ضيقة جانبية ودرج حجري يربط بالمستوى العلوي",
      elevationAndScale: "ممر حضري بعرض 6 أمتار تحفه واجهات من طابقين إلى ثلاثة طوابق",
      englishDesc: "Atmospheric cobbled district alley, wet stone pavement and lantern reflections foreground, timber awnings and arched masonry storefronts midground, winding stepped passage and tiered rooftops background",
    };
  }
  if (/نفق|كهف|سرداب|مغارة|tunnel|cave|crypt|cavern/.test(hay)) {
    return {
      compassLayout: "الجنوب: فتحة الانحدار الضيقة | الوسط: الصالة الصخرية المشقوقة والدعامات الخشبية | الشمال: ممر متشعب غارق في الظلمة | الأسفل: صدع أرضي أو مجرى ماء",
      foreground: "صخور متكسرة وحافة صدع أرضي داكن في أسفل المنظور",
      midground: "دعامات خشبية متآكلة وأعمدة صخرية تحدد ممر الصدام الضيق",
      background: "تفرع نفق بعيد يبتلعه الظلام مع بصيص ضوء بارد أو جمر خافت",
      movementPaths: "مسار متعرج محصور بين الجدران الصخرية ينفتح على مفترق ممرين في الشمال",
      elevationAndScale: "تجويف صخري متغير الارتفاع (3 إلى 8 أمتار) بسقف صخري غير منتظم",
      englishDesc: "Jagged subterranean cavern passage, fractured basalt rock floor foreground, weathered timber bracing and rocky pillars midground, branching shadowed tunnel depths background",
    };
  }
  return {
    compassLayout: `الجنوب: المدخل الرئيسي لـ«${envName}» | الوسط: ساحة التمركز المركزية | الشمال: الممر الداخلي العميق | الشرق/الغرب: جدران ونوافذ أو أعمدة جانبية`,
    foreground: `تفاصيل أرضية وملمس مقدمة «${envName}» القريبة من الكاميرا`,
    midground: `الكتلة المعمارية الوسطى ونقطة المواجهة داخل «${envName}»`,
    background: `المخارج الخلفية وعمق الأفق أو الجدار البعيد لـ«${envName}»`,
    movementPaths: "مدخل رئيسي أمامي، مسار عبور مركزي واضح، ومخرج خلفي/جانبي للمناورة والانسحاب",
    elevationAndScale: "تدرج معماري واضح بين مستوى الأرضية والكتل الجانبية والسقف/السماء",
    englishDesc: `Architectural manhwa setting for ${envName}, detailed foreground ground plane, distinct midground focal architecture, layered background exits and atmospheric depth, zero people`,
  };
}

export function recommendEnvironmentSheetMode(
  env: Pick<EnvironmentEntry, "name" | "compassLayout" | "landmarks" | "movementPaths" | "elevationAndScale">,
  contextText = "",
): { sheetMode: "single-establishing" | "multi-angle-sheet"; reason: string } {
  const hay = `${env.name} ${env.compassLayout || ""} ${env.landmarks || ""} ${env.movementPaths || ""} ${env.elevationAndScale || ""} ${contextText}`.toLowerCase();
  const isCompactSingleRoom =
    /حجره|غرفه صغير|مكتب صغير|زنزان|خزان|كشك|ممر ضيق|حمام|قبو صغير|انتظار|متواضع|مخزن صغير|small room|office|cell|closet|booth|waiting room|tiny/.test(
      hay,
    ) && !/محطه|قطار|ساحه|قصر|قلعه|جسر|سوق|ميناء|قاعه كب|ضخم|واسع|شاسع|مستوي|طوابق|نفق|station|plaza|cathedral|castle|bridge|market|harbor|massive|vast|multi-level|overpass/.test(hay);

  if (isCompactSingleRoom) {
    return {
      sheetMode: "single-establishing",
      reason: "مقترح تلقائيًا: لقطة تأسيسية مفردة لمساحة محدودة أو ذات زاوية تركيز واحدة",
    };
  }

  const isComplexHub =
    /محطه|قطار|قصر|قلعه|برج|ساحه|ميدان|جسر|سوق|ميناء|قاعه|ارشيف|مستودع|معمل|مكتبه|مرصد|نفق|غابه|معركه|مطار|station|train|palace|castle|tower|bridge|market|harbor|archive|warehouse|hall|observatory|tunnel|overpass|multi|east|west|north|south|شرق|غرب|شمال|جنوب|سلم|سلالم|جسر/.test(
      hay,
    );

  if (isComplexHub) {
    return {
      sheetMode: "multi-angle-sheet",
      reason: "مقترح تلقائيًا: ورقة متعددة الزوايا لتعدّد المداخل والمستويات وحاجة المشهد لزاوية عكسية وعمق",
    };
  }

  return {
    sheetMode: "single-establishing",
    reason: "مقترح تلقائيًا: لقطة تأسيسية مفردة (16:9) للحفاظ على نقاء المرجع وسهولة التوليد",
  };
}

export function recommendEnvironmentExtras(
  envName: string,
  contextText = "",
): BackgroundExtras {
  const hay = `${envName} ${contextText}`.toLowerCase();
  if (/مهجور|مغلق|سري|نفق|كهف|حجره|غرفه متواضعه|انتظار محروس|سرداب|بندول|abandoned|sealed|empty|deserted|crypt|secret|cell/.test(hay)) {
    return "none";
  }
  if (/سوق|ميدان|بزار|market|bazaar|square/.test(hay)) return "busy-street-market";
  if (/حراسه|ثكنه|بوابه امن|سور|نقطه تفتيش|guard|checkpoint|barracks|wall/.test(hay)) return "patrolling-guards";
  if (/حانه|مقهي|مطعم|نقابه|tavern|inn|guild|cafe/.test(hay)) return "tavern-guild-patrons";
  if (/معمل|مختبر|مرصد|مكتبه|ارشيف|هيئه|اكاديم|lab|observatory|library|archive|academy/.test(hay)) {
    return /مهجور|مغلق|رطب|متواضع/.test(hay) ? "none" : "scholars-alchemists";
  }
  if (/معركه|ساحه حرب|جبهه|حصار|battle|war|siege/.test(hay)) return "distant-battle-troops";
  if (/شارع|حي|مدينه|طريق|ميناء|street|city|alley|district|port|harbor/.test(hay)) {
    return /مهجور|مغلق/.test(hay) ? "none" : "silhouetted-pedestrians";
  }
  return "none";
}

function unifyEnglishLightingAndTextRules(raw: string): string {
  return (raw || "")
    .replace(/\b(?:no text|without text|zero text|signs with text|readable text)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Enriches a single EnvironmentEntry deterministically across all 14 card fields.
 * By default (`overwriteAll: false`) protects custom user edits while upgrading placeholders.
 * With `overwriteAll: true`, refreshes every spatial, lighting, weather, extras, and sheetMode field.
 */
export function enrichEnvironmentDetailsLocally(
  env: EnvironmentEntry,
  project?: Pick<StudioProject, "chapters" | "discovery" | "styleProfile">,
  options?: { overwriteAll?: boolean },
): EnvironmentEntry {
  const overwriteAll = Boolean(options?.overwriteAll);
  const chapterNumbers: number[] = [];
  const chapterTimes: string[] = [];
  const chapterTextHints: string[] = [];
  if (project?.chapters) {
    const normEnv = normalizeArabicEntityKey(env.name);
    for (const ch of project.chapters) {
      let matchedInCh = false;
      for (const s of ch.plan?.scenes || []) {
        const sn = normalizeArabicEntityKey(s.locationName || "");
        if (sn && (sn === normEnv || sn.includes(normEnv) || normEnv.includes(sn))) {
          matchedInCh = true;
          if (s.timeOfDay?.trim()) chapterTimes.push(s.timeOfDay.trim());
          chapterTextHints.push(`${s.locationName} ${s.conflict}`);
        }
      }
      for (const p of ch.panels || []) {
        if (p.environmentId === env.id) {
          matchedInCh = true;
          chapterTextHints.push(`${p.action} ${p.blockingAxis} ${p.lighting}`);
        }
      }
      if (matchedInCh) chapterNumbers.push(ch.number);
    }
  }

  const combinedHints = `${env.landmarks || ""} ${env.compassLayout || ""} ${env.materialsAndPalette || ""} ${env.weatherAndTime || ""} ${env.lightingDefault || ""} ${chapterTextHints.join(" ")}`;
  const preset = inferSpatialArchetype(env.name, combinedHints);
  const recommendedMode = recommendEnvironmentSheetMode(
    {
      name: env.name,
      compassLayout: overwriteAll ? preset.compassLayout : env.compassLayout || preset.compassLayout,
      landmarks: overwriteAll ? preset.midground : env.landmarks || preset.midground,
      movementPaths: overwriteAll ? preset.movementPaths : env.movementPaths || preset.movementPaths,
      elevationAndScale: overwriteAll ? preset.elevationAndScale : env.elevationAndScale || preset.elevationAndScale,
    },
    combinedHints,
  );
  const recommendedExtras = recommendEnvironmentExtras(env.name, combinedHints);

  const isGenericCompass =
    !env.compassLayout?.trim() ||
    env.compassLayout.trim() === "مدخل رئيسي أمامي وعمق معماري متدرج";
  const isGenericLandmarks =
    !env.landmarks?.trim() ||
    env.landmarks.trim().startsWith("معالم «") ||
    env.landmarks.trim().startsWith("معالم ") ||
    /^موقع\s+من\b/i.test(env.landmarks.trim());
  const isGenericLighting =
    !env.lightingDefault?.trim() || env.lightingDefault.trim() === "إضاءة متوسطة متباينة";
  const isGenericWeather =
    !env.weatherAndTime?.trim() ||
    env.weatherAndTime.trim() === "نهار معتدل" ||
    env.weatherAndTime.trim() === "وفق توقيت المشهد";
  const isGenericMaterials =
    !env.materialsAndPalette?.trim() || env.materialsAndPalette.trim() === "حدد الألوان والخامات";
  const isGenericState =
    !env.stateChanges?.trim() || env.stateChanges.trim() === "لا تغييرات بعد";

  const nextForeground = overwriteAll ? preset.foreground : env.spatialZones?.foreground?.trim() || preset.foreground;
  const nextMidground = overwriteAll ? preset.midground : env.spatialZones?.midground?.trim() || preset.midground;
  const nextBackground = overwriteAll ? preset.background : env.spatialZones?.background?.trim() || preset.background;

  const isDarkOrNight = /ليل|منتصف الليل|عتم|ظلام|مهجور|نفق|رعب|غموض|night|midnight|dark|shadow|tunnel/.test(combinedHints.toLowerCase());
  const defaultLighting = isDarkOrNight
    ? "إضاءة درامية متباينة بظلال نيلية داكنة ومصادر ضوء كهرمانية خافتة وموحّدة في كل الزوايا (Rim Lighting)"
    : "إضاءة سينمائية متوازنة موحّدة الحرارة والاتجاه عبر كل الزوايا المرجعية";
  const defaultWeather =
    chapterTimes[0] ||
    (isDarkOrNight ? "ليل بارد وضباب خفيف ثابت في جميع الزوايا" : "نهار معتدل مع ضبابية عمق خفيفة موحّدة");
  const defaultMaterials =
    project?.styleProfile?.colorPaletteDesc?.trim() ||
    "حجر داكن ومعدن مصقول/صدئ بلمسات نيلية وكهرمانية موحّدة";
  const uniqueChapters = Array.from(new Set(chapterNumbers)).sort((a, b) => a - b);
  const derivedStateChanges =
    uniqueChapters.length > 0
      ? `رُصد في ${uniqueChapters.length === 1 ? `الفصل ${uniqueChapters[0]}` : `الفصول ${uniqueChapters.join("، ")}`}`
      : env.stateChanges?.trim() || "لا تغييرات مسجلة بعد";

  const nextEnglishRaw = overwriteAll
    ? preset.englishDesc
    : env.englishDesc?.trim() || preset.englishDesc;
  const nextEnglishClean = `${unifyEnglishLightingAndTextRules(nextEnglishRaw)}${
    /unified lighting|single consistent/i.test(nextEnglishRaw)
      ? ""
      : ", single consistent weather and lighting temperature across every view, blank weathered surfaces with zero readable signage or letters"
  }`;

  return {
    ...env,
    compassLayout: overwriteAll || isGenericCompass ? preset.compassLayout : env.compassLayout.trim(),
    landmarks: overwriteAll || isGenericLandmarks ? `${nextMidground}؛ ${nextBackground}` : env.landmarks.trim(),
    lightingDefault: overwriteAll || isGenericLighting ? defaultLighting : env.lightingDefault.trim(),
    weatherAndTime: overwriteAll || isGenericWeather ? defaultWeather : env.weatherAndTime.trim(),
    materialsAndPalette: overwriteAll || isGenericMaterials ? defaultMaterials : env.materialsAndPalette.trim(),
    stateChanges: overwriteAll || isGenericState ? derivedStateChanges : env.stateChanges.trim(),
    spatialZones: {
      foreground: nextForeground,
      midground: nextMidground,
      background: nextBackground,
    },
    movementPaths: overwriteAll ? preset.movementPaths : env.movementPaths?.trim() || preset.movementPaths,
    elevationAndScale: overwriteAll ? preset.elevationAndScale : env.elevationAndScale?.trim() || preset.elevationAndScale,
    defaultExtras: overwriteAll || !env.defaultExtras ? recommendedExtras : env.defaultExtras,
    sheetMode: overwriteAll || !env.sheetMode ? recommendedMode.sheetMode : env.sheetMode,
    sheetModeReason:
      overwriteAll || !env.sheetModeReason?.trim()
        ? recommendedMode.reason
        : env.sheetModeReason.trim(),
    englishDesc: nextEnglishClean,
  };
}

