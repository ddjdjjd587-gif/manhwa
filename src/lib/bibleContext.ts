import type {
  CharacterEntry,
  EnvironmentEntry,
  OutfitVersion,
  StudioProject,
} from "../types/studio";
import {
  DISTINCT_CAST_PALETTES,
  defaultOutfitForCharacter,
  defaultVisualForEntityType,
  inferCharacterGender,
  inferEntityType,
} from "./bibleExtractor";

export interface SameFaceWarning {
  charAId: string;
  charAName: string;
  charBId: string;
  charBName: string;
  sharedTraits: string[];
  suggestionAr: string;
}

export interface OutfitSimilarityWarning {
  charAId: string;
  charAName: string;
  charBId: string;
  charBName: string;
  sharedTraits: string[];
  suggestionAr: string;
}

export function isGenericStarterOutfitLabel(label: string | undefined): boolean {
  const s = (label || "").trim();
  return /^(الزي الافتتاحي|الزي الأساسي|starter outfit|default outfit)/i.test(s);
}

export function resolveActiveOutfitForChapter(
  outfits: OutfitVersion[],
  characterId: string,
  chapterNumber: number,
): OutfitVersion | undefined {
  const charOutfits = outfits.filter((o) => o.characterId === characterId);
  if (charOutfits.length === 0) return undefined;
  const valid = charOutfits
    .filter(
      (o) =>
        o.validFromChapter <= chapterNumber &&
        (o.validToChapter === null || chapterNumber <= o.validToChapter),
    )
    .sort((a, b) => {
      if (b.validFromChapter !== a.validFromChapter) {
        return b.validFromChapter - a.validFromChapter;
      }
      const aGen = isGenericStarterOutfitLabel(a.label) ? 1 : 0;
      const bGen = isGenericStarterOutfitLabel(b.label) ? 1 : 0;
      return aGen - bGen;
    });
  if (valid[0]) return valid[0];
  const nonGeneric = charOutfits.filter((o) => !isGenericStarterOutfitLabel(o.label));
  return nonGeneric[0] || charOutfits[0];
}

export function buildCharactersLlmContext(
  project: StudioProject,
  chapterNumber: number,
  mode: "plan" | "draft" | "storyboard" | "audit" = "storyboard",
) {
  return project.characters.map((c) => {
    const entityType = inferEntityType(
      c.canonicalName,
      c.role,
      c.entityType,
      `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
    );
    const activeOutfit =
      entityType === "human"
        ? resolveActiveOutfitForChapter(project.outfits, c.id, chapterNumber)
        : undefined;

    const gender =
      entityType === "human"
        ? inferCharacterGender(c.canonicalName, c.role, c.gender)
        : undefined;
    const base = {
      id: c.id,
      name: c.canonicalName,
      aliases: c.aliases,
      entityType,
      gender,
      primaryGarment: c.primaryGarment || activeOutfit?.garmentCategory || "",
      primaryColorHex: c.primaryColorHex || activeOutfit?.primaryColorHex || "",
      role: c.role,
      injuries: c.currentInjuries || "",
      items: c.currentItems || "",
      visualFixed: {
        ageLook: c.visualFixed?.ageLook || "",
        build: c.visualFixed?.build || "",
        faceAndEyes: c.visualFixed?.faceAndEyes || "",
        hair: c.visualFixed?.hair || "",
        marks: c.visualFixed?.marks || "",
        palette: c.visualFixed?.palette || "",
      },
      exclusions: c.exclusions || [],
      activeOutfit: activeOutfit
        ? {
            id: activeOutfit.id,
            label: activeOutfit.label,
            versionTag: activeOutfit.versionTag,
            frontDesc: activeOutfit.frontDesc,
            backDesc: activeOutfit.backDesc,
            materialsAndColors: activeOutfit.materialsAndColors,
            conditionState: activeOutfit.conditionState,
          }
        : null,
    };

    if (mode === "storyboard") {
      return base;
    }

    return {
      ...base,
      voiceNotes: c.voiceNotes || "",
      externalGoal: c.externalGoal || "",
      flaw: c.flaw || "",
      knowledge: c.knowledgeMatrix || [],
    };
  });
}

export function buildOutfitsLlmContext(
  project: StudioProject,
  chapterNumber: number,
) {
  return project.outfits.map((o) => {
    const owner = project.characters.find((c) => c.id === o.characterId);
    const activeForChapter =
      o.validFromChapter <= chapterNumber &&
      (o.validToChapter === null || chapterNumber <= o.validToChapter);
    return {
      id: o.id,
      characterId: o.characterId,
      characterName: owner?.canonicalName || "",
      label: o.label,
      versionTag: o.versionTag,
      validFromChapter: o.validFromChapter,
      validToChapter: o.validToChapter,
      activeForChapter,
      frontDesc: o.frontDesc,
      backDesc: o.backDesc,
      materialsAndColors: o.materialsAndColors,
      conditionState: o.conditionState,
    };
  });
}

export function buildEnvironmentsLlmContext(project: StudioProject) {
  return project.environments.map((e: EnvironmentEntry) => ({
    id: e.id,
    name: e.name,
    versionTag: e.versionTag,
    compassLayout: e.compassLayout,
    landmarks: e.landmarks,
    lightingDefault: e.lightingDefault,
    weatherAndTime: e.weatherAndTime,
    materialsAndPalette: e.materialsAndPalette,
    stateChanges: e.stateChanges,
    spatialZones: e.spatialZones || { foreground: "", midground: "", background: "" },
    movementPaths: e.movementPaths || "",
    elevationAndScale: e.elevationAndScale || "",
    englishDesc: e.englishDesc || "",
    defaultExtras: e.defaultExtras || "none",
  }));
}

function extractTraitBucket(raw: string): string[] {
  const s = (raw || "").toLowerCase();
  const traits: string[] = [];
  if (/jet[-_\s]?black|raven|obsidian[-_\s]?hair|dark[-_\s]?black|black hair|شعر أسود/.test(s)) {
    traits.push("hair:black");
  } else if (/silver|white[-_\s]?hair|ash[-_\s]?hair|platinum/.test(s)) {
    traits.push("hair:silver");
  } else if (/brown|chestnut|auburn|espresso/.test(s)) {
    traits.push("hair:brown");
  } else if (/crimson|red[-_\s]?hair|burgundy/.test(s)) {
    traits.push("hair:red");
  } else if (/blonde|golden[-_\s]?hair|amber[-_\s]?hair/.test(s)) {
    traits.push("hair:blonde");
  } else if (/indigo|navy[-_\s]?hair|blue[-_\s]?hair/.test(s)) {
    traits.push("hair:indigo");
  }

  if (/amber|gold(?:en)?\s*(?:eye|iris)|amber-gold|amber-brown/.test(s)) {
    traits.push("eyes:amber");
  } else if (/emerald|green\s*(?:eye|iris)|jade/.test(s)) {
    traits.push("eyes:green");
  } else if (/steel[-_\s]?blue|ice[-_\s]?blue|cobalt|blue\s*(?:eye|iris)|cyan/.test(s)) {
    traits.push("eyes:blue");
  } else if (/crimson|red\s*(?:eye|iris)|ruby/.test(s)) {
    traits.push("eyes:red");
  } else if (/violet|purple|amethyst/.test(s)) {
    traits.push("eyes:violet");
  } else if (/grey|gray|slate\s*(?:eye|iris)|silver\s*(?:eye|iris)/.test(s)) {
    traits.push("eyes:gray");
  }

  if (/sharp angular(?: anime)? jawline|angular jawline/.test(s)) {
    traits.push("jaw:sharp-angular");
  }
  return traits;
}

const TRAIT_LABEL_AR: Record<string, string> = {
  "hair:black": "شعر أسود",
  "hair:silver": "شعر فضي/رمادي",
  "hair:brown": "شعر بني",
  "hair:red": "شعر أحمر",
  "hair:blonde": "شعر أشقر",
  "hair:indigo": "شعر أزرق داكن",
  "eyes:amber": "عيون عنبرية/ذهبية",
  "eyes:green": "عيون خضراء",
  "eyes:blue": "عيون زرقاء",
  "eyes:red": "عيون حمراء",
  "eyes:violet": "عيون بنفسجية",
  "eyes:gray": "عيون رمادية",
  "jaw:sharp-angular": "فك حاد متطابق",
};

export function detectSimilarCharacters(
  characters: CharacterEntry[],
): SameFaceWarning[] {
  const humans = characters.filter(
    (c) =>
      inferEntityType(
        c.canonicalName,
        c.role,
        c.entityType,
        `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
      ) === "human",
  );
  const warnings: SameFaceWarning[] = [];
  for (let i = 0; i < humans.length; i += 1) {
    for (let j = i + 1; j < humans.length; j += 1) {
      const a = humans[i];
      const b = humans[j];
      const tA = new Set(
        extractTraitBucket(`${a.visualFixed?.faceAndEyes || ""} ${a.visualFixed?.hair || ""}`),
      );
      const tB = new Set(
        extractTraitBucket(`${b.visualFixed?.faceAndEyes || ""} ${b.visualFixed?.hair || ""}`),
      );
      const shared = [...tA].filter((t) => tB.has(t));
      if (shared.length >= 2) {
        const labels = shared.map((t) => TRAIT_LABEL_AR[t] || t);
        warnings.push({
          charAId: a.id,
          charAName: a.canonicalName,
          charBId: b.id,
          charBName: b.canonicalName,
          sharedTraits: labels,
          suggestionAr: `ميّز «${b.canonicalName}» بتغيير لون العيون أو تسريحة/لون الشعر أو إضافة سمة فريدة (نظارات، ندبة، بنية وجه أوسع/أنحف، أو خصلات مختلفة) لمنع تشابه الوجوه (Same-Face).`,
        });
      }
    }
  }
  return warnings;
}

function inferGarmentCategory(raw: string): string {
  const s = (raw || "").toLowerCase();
  if (/three-piece|بدلة رسمية|waistcoat.*suit|suit jacket/.test(s)) return "three-piece-suit";
  if (/cardigan|كارديغان/.test(s)) return "long-cardigan";
  if (/tweed|تويد/.test(s)) return "tweed-jacket";
  if (/work shirt|قميص عمل|cotton work/.test(s)) return "work-shirt";
  if (/blazer coat|بليزر طويل|structured blazer/.test(s)) return "blazer-coat";
  if (/parka|باركا/.test(s)) return "field-parka";
  if (/bomber|طيار/.test(s)) return "bomber-jacket";
  if (/tunic|صديرية|vest.*tunic/.test(s)) return "tunic-vest";
  if (/scholar|رداء باحث|robe/.test(s)) return "scholar-robe";
  if (/cloak|عباءة/.test(s)) return "hooded-cloak";
  if (/leather jacket|سترة جلدية|moto/.test(s)) return "leather-jacket";
  if (/trench|investigator coat|overcoat|معطف/.test(s)) return "trench-coat";
  return "";
}

function inferOutfitColorBucket(raw: string): string {
  const s = (raw || "").toLowerCase();
  if (/burgundy|crimson|wine|عنابي|قرمزي/.test(s)) return "color:burgundy";
  if (/teal|turquoise|مخضّر|فيروزي/.test(s)) return "color:teal";
  if (/olive|army green|زيتي/.test(s)) return "color:olive";
  if (/emerald|forest|pine|أخضر|صنوبري/.test(s)) return "color:forest";
  if (/taupe|beige|camel|ochre|khaki|جملي|بيج/.test(s)) return "color:taupe";
  if (/rust|terracotta|copper|قرميدي/.test(s)) return "color:terracotta";
  if (/plum|violet|purple|برقوقي|بنفسجي/.test(s)) return "color:plum";
  if (/midnight[-_\s]?indigo|midnight[-_\s]?blue|deep[-_\s]?navy|navy|indigo|كحلي|نيلي/.test(s)) return "color:navy";
  if (/steel[-_\s]?blue|slate[-_\s]?blue|أزرق فولاذي/.test(s)) return "color:steel-blue";
  if (/obsidian|charcoal|jet[-_\s]?black|dark leather|فحمي|أسود/.test(s)) return "color:black";
  if (/cream|ivory|white|كريمي|عاجي/.test(s)) return "color:cream";
  return "";
}

const GARMENT_LABEL_AR: Record<string, string> = {
  "trench-coat": "معطف طويل/تحقيق",
  "three-piece-suit": "بدلة رسمية",
  "tweed-jacket": "سترة تويد",
  "work-shirt": "قميص عمل",
  "long-cardigan": "كارديغان طويل",
  "blazer-coat": "بليزر طويل",
  "field-parka": "سترة باركا",
  "bomber-jacket": "سترة ميدان قصيرة",
  "tunic-vest": "صديرية فوق تونيك",
  "scholar-robe": "رداء باحث",
  "hooded-cloak": "عباءة سفر",
  "leather-jacket": "سترة جلدية",
};

const COLOR_LABEL_AR: Record<string, string> = {
  "color:burgundy": "عنابي",
  "color:teal": "أزرق مخضّر",
  "color:olive": "زيتي",
  "color:forest": "أخضر صنوبري",
  "color:taupe": "بيج/جملي",
  "color:terracotta": "قرميدي",
  "color:plum": "برقوقي",
  "color:navy": "كحلي/نيلي",
  "color:steel-blue": "أزرق فولاذي",
  "color:black": "أسود/فحمي",
  "color:cream": "كريمي/عاجي",
};

export function detectSimilarOutfits(
  characters: CharacterEntry[],
  outfits: OutfitVersion[],
  chapterNumber = 1,
): OutfitSimilarityWarning[] {
  const humans = characters.filter(
    (c) =>
      inferEntityType(
        c.canonicalName,
        c.role,
        c.entityType,
        `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
      ) === "human",
  );
  const warnings: OutfitSimilarityWarning[] = [];

  for (let i = 0; i < humans.length; i += 1) {
    for (let j = i + 1; j < humans.length; j += 1) {
      const a = humans[i];
      const b = humans[j];
      const oA = resolveActiveOutfitForChapter(outfits, a.id, chapterNumber);
      const oB = resolveActiveOutfitForChapter(outfits, b.id, chapterNumber);
      if (!oA || !oB) continue;

      const textA = `${oA.label} ${oA.frontDesc} ${oA.materialsAndColors}`;
      const textB = `${oB.label} ${oB.frontDesc} ${oB.materialsAndColors}`;
      const gA = oA.garmentCategory || inferGarmentCategory(textA);
      const gB = oB.garmentCategory || inferGarmentCategory(textB);
      const cA = inferOutfitColorBucket(textA);
      const cB = inferOutfitColorBucket(textB);

      const shared: string[] = [];
      if (gA && gB && gA === gB) {
        shared.push(`نفس نوع القطعة: ${GARMENT_LABEL_AR[gA] || gA}`);
      }
      if (cA && cB && cA === cB) {
        shared.push(`نفس اللون المهيمن: ${COLOR_LABEL_AR[cA] || cA}`);
      }
      if (oA.primaryColorHex && oB.primaryColorHex && oA.primaryColorHex.toUpperCase() === oB.primaryColorHex.toUpperCase() && !shared.some((s) => s.includes("اللون"))) {
        shared.push(`نفس كود اللون (${oA.primaryColorHex})`);
      }

      const exactSameDesc = oA.frontDesc.trim().toLowerCase() === oB.frontDesc.trim().toLowerCase();
      if (exactSameDesc) {
        shared.push("وصف أمامي متطابق حرفيًا");
      }

      if (shared.length >= 2 || exactSameDesc) {
        warnings.push({
          charAId: a.id,
          charAName: a.canonicalName,
          charBId: b.id,
          charBName: b.canonicalName,
          sharedTraits: shared,
          suggestionAr: `نوّع زي «${b.canonicalName}» بتغيير قصّة القطعة العلوية أو اللون المهيمن ليكون مميزًا فورًا عن «${a.canonicalName}» في اللوحات الجماعية.`,
        });
      }
    }
  }
  return warnings;
}

export interface CharacterOutfitRepairReport {
  project: StudioProject;
  gendersAssigned: number;
  buildsAdjusted: number;
  palettesDiversified: number;
  duplicateOutfitsRemoved: number;
  outfitsDiversified: number;
}

/**
 * Repairs saved projects by setting explicit gender, fixing mismatched female builds,
 * removing duplicate generic starter outfits when custom outfits exist, and
 * assigning distinct garment categories & dominant colors across the cast.
 */
export function repairProjectCharactersAndOutfits(project: StudioProject): CharacterOutfitRepairReport {
  let gendersAssigned = 0;
  let buildsAdjusted = 0;
  let palettesDiversified = 0;
  let duplicateOutfitsRemoved = 0;
  let outfitsDiversified = 0;

  const seenPaletteNorm = new Set<string>();
  const usedHex = new Set<string>();
  const nextCharacters: CharacterEntry[] = project.characters.map((c, idx) => {
    const et = inferEntityType(
      c.canonicalName,
      c.role,
      c.entityType,
      `${c.visualFixed?.ageLook || ""} ${c.visualFixed?.build || ""}`,
    );
    if (et !== "human") return { ...c, entityType: et };

    let next = { ...c, entityType: et, visualFixed: { ...c.visualFixed } };
    const inferredGender = inferCharacterGender(next.canonicalName, next.role, next.gender);
    if (!next.gender) {
      next.gender = inferredGender;
      gendersAssigned += 1;
    }

    const genderDef = defaultVisualForEntityType(
      project,
      "human",
      next.canonicalName,
      next.role,
      idx,
      next.gender,
    );

    const isMismatchedFemaleBuild =
      next.gender === "female" &&
      /austere authority|rigid shoulders|broad shoulders|muscular male|masculine|imposing silhouette/i.test(
        `${next.visualFixed.ageLook} ${next.visualFixed.build}`,
      );
    if (isMismatchedFemaleBuild) {
      next.visualFixed.ageLook = genderDef.ageLook;
      next.visualFixed.build = genderDef.build;
      buildsAdjusted += 1;
    }

    // Deduplicate identical copied palettes across characters
    const palKey = (next.visualFixed.palette || "").trim().toLowerCase();
    const isGenericCopiedPalette =
      !palKey ||
      seenPaletteNorm.has(palKey) ||
      /midnight indigo trench coats and crisp slate accent/i.test(palKey);
    if (isGenericCopiedPalette) {
      const pick =
        DISTINCT_CAST_PALETTES.find((p) => !usedHex.has(p.hex.toUpperCase())) ||
        DISTINCT_CAST_PALETTES[idx % DISTINCT_CAST_PALETTES.length];
      usedHex.add(pick.hex.toUpperCase());
      next.primaryColorHex = pick.hex;
      next.visualFixed.palette = `${pick.colorNameEn} (${pick.hex}) dominant garment with ${pick.accentEn}`;
      palettesDiversified += 1;
    } else {
      seenPaletteNorm.add(palKey);
    }

    return next;
  });

  // Remove redundant generic starter outfits when character already has a richer custom outfit
  let nextOutfits: OutfitVersion[] = [];
  for (const ch of nextCharacters) {
    const chOutfits = project.outfits.filter((o) => o.characterId === ch.id);
    if (chOutfits.length === 0) {
      const created = defaultOutfitForCharacter(
        { ...project, characters: nextCharacters },
        ch,
        1,
        undefined,
        nextOutfits,
      );
      nextOutfits.push(created);
      outfitsDiversified += 1;
      ch.primaryGarment = created.garmentCategory;
      ch.primaryColorHex = created.primaryColorHex;
      continue;
    }

    const customOutfits = chOutfits.filter((o) => !isGenericStarterOutfitLabel(o.label));
    const genericOutfits = chOutfits.filter((o) => isGenericStarterOutfitLabel(o.label));

    let kept = customOutfits.length > 0 ? customOutfits : chOutfits;
    if (customOutfits.length > 0 && genericOutfits.length > 0) {
      duplicateOutfitsRemoved += genericOutfits.length;
      // If none of the custom outfits covers chapter 1, extend the earliest custom outfit to chapter 1
      const minFrom = Math.min(...kept.map((o) => o.validFromChapter));
      if (minFrom > 1) {
        kept = kept.map((o) =>
          o.validFromChapter === minFrom ? { ...o, validFromChapter: 1 } : o,
        );
      }
    }

    // Tag garment category & dominant color hex cleanly
    kept = kept.map((o) => {
      const text = `${o.label} ${o.frontDesc} ${o.materialsAndColors}`;
      const cat = o.garmentCategory || inferGarmentCategory(text) || undefined;
      let hex = o.primaryColorHex;
      if (!hex) {
        const bucket = inferOutfitColorBucket(text);
        const matchPreset = DISTINCT_CAST_PALETTES.find(
          (p) =>
            (bucket === "color:burgundy" && p.id === "muted-burgundy") ||
            (bucket === "color:teal" && p.id === "dusty-teal") ||
            (bucket === "color:olive" && p.id === "olive-green") ||
            (bucket === "color:forest" && p.id === "forest-pine") ||
            (bucket === "color:taupe" && p.id === "warm-taupe") ||
            (bucket === "color:terracotta" && p.id === "rust-terracotta") ||
            (bucket === "color:plum" && p.id === "slate-plum") ||
            (bucket === "color:navy" && p.id === "deep-navy") ||
            (bucket === "color:steel-blue" && p.id === "steel-blue") ||
            (bucket === "color:black" && p.id === "charcoal-obsidian") ||
            (bucket === "color:cream" && p.id === "ash-cream"),
        );
        hex = matchPreset?.hex || ch.primaryColorHex;
      }
      return { ...o, garmentCategory: cat, primaryColorHex: hex };
    });

    const primary = kept[0];
    if (primary) {
      if (primary.garmentCategory && !ch.primaryGarment) ch.primaryGarment = primary.garmentCategory;
      if (primary.primaryColorHex && !ch.primaryColorHex) ch.primaryColorHex = primary.primaryColorHex;
    }

    nextOutfits.push(...kept);
  }

  // If any remaining active outfits still collide in BOTH garment & color (or exact frontDesc), diversify the later one
  const activeWarnings = detectSimilarOutfits(nextCharacters, nextOutfits, 1);
  const diversifiedCharIds = new Set<string>();
  for (const w of activeWarnings) {
    if (diversifiedCharIds.has(w.charBId)) continue;
    const chB = nextCharacters.find((c) => c.id === w.charBId);
    if (!chB) continue;
    const replacement = defaultOutfitForCharacter(
      { ...project, characters: nextCharacters },
      chB,
      1,
      undefined,
      nextOutfits.filter((o) => o.characterId !== chB.id),
    );
    const oldActive = resolveActiveOutfitForChapter(nextOutfits, chB.id, 1);
    if (oldActive) {
      nextOutfits = nextOutfits.map((o) =>
        o.id === oldActive.id ? { ...replacement, id: oldActive.id, label: replacement.label } : o,
      );
      chB.primaryGarment = replacement.garmentCategory;
      chB.primaryColorHex = replacement.primaryColorHex;
      outfitsDiversified += 1;
      diversifiedCharIds.add(chB.id);
    }
  }

  return {
    project: {
      ...project,
      characters: nextCharacters,
      outfits: nextOutfits,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    gendersAssigned,
    buildsAdjusted,
    palettesDiversified,
    duplicateOutfitsRemoved,
    outfitsDiversified,
  };
}

/**
 * Checks whether a bundled seed image path belongs to the missing `/src/assets/images/` directory.
 */
export function isMissingSeedAssetUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  return /^\/?src\/assets\/images\/sifr_/i.test(url.trim());
}

/**
 * Strips dead local asset links from a loaded project so UI shows clean
 * ready-to-generate cards instead of broken images or dead reference URLs.
 */
export function sanitizeMissingAssetLinks(
  project: StudioProject,
  availableAssetPaths?: Set<string>,
): { project: StudioProject; clearedCount: number } {
  let clearedCount = 0;
  const shouldClear = (url: string | null | undefined): boolean => {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    if (!trimmed) return false;
    if (availableAssetPaths) {
      if (trimmed.startsWith("/src/assets/")) {
        return !availableAssetPaths.has(trimmed);
      }
      return false;
    }
    return isMissingSeedAssetUrl(trimmed);
  };

  const characters = project.characters.map((c) => {
    if (shouldClear(c.portraitUrl)) {
      clearedCount += 1;
      return { ...c, portraitUrl: null, referenceApproved: false };
    }
    return c;
  });

  const environments = project.environments.map((e) => {
    if (shouldClear(e.referenceUrl)) {
      clearedCount += 1;
      return { ...e, referenceUrl: null };
    }
    return e;
  });

  const chapters = project.chapters.map((ch) => {
    let chCover = ch.coverImageUrl;
    if (shouldClear(chCover)) {
      clearedCount += 1;
      chCover = null;
    }
    const panels = ch.panels.map((p) => {
      if (shouldClear(p.imageUrl)) {
        clearedCount += 1;
        return {
          ...p,
          imageUrl: null,
          referenceModeUsed: undefined,
          referenceCountUsed: undefined,
          identityLockKept: undefined,
        };
      }
      return p;
    });
    return { ...ch, coverImageUrl: chCover, panels };
  });

  let seriesCoverUrl = project.seriesCoverUrl;
  if (shouldClear(seriesCoverUrl)) {
    clearedCount += 1;
    seriesCoverUrl = null;
  }

  if (clearedCount === 0) return { project, clearedCount: 0 };
  return {
    project: {
      ...project,
      seriesCoverUrl,
      characters,
      environments,
      chapters,
    },
    clearedCount,
  };
}
