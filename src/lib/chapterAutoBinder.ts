import { inferCharacterGender, inferEntityType, normalizeArabicEntityKey } from "./bibleExtractor";
import {
  buildImageNegativeGuardrail,
  buildImagePositiveGuardrail,
  resolveGuardrails,
} from "./contentGuardrails";
import { buildRichEnvironmentVisualCue, translateArabicVisualCues } from "./motionLibrary";
import type {
  ChapterEntry,
  CharacterEntry,
  EnvironmentEntry,
  OutfitVersion,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";

export function resolveActiveOutfitForChapter(
  outfits: OutfitVersion[],
  characterId: string,
  chapterNumber: number,
): OutfitVersion | undefined {
  const charOutfits = outfits.filter((o) => o.characterId === characterId);
  if (charOutfits.length === 0) return undefined;

  const isGen = (label: string | undefined) => /^(الزي الافتتاحي|الزي الأساسي)/i.test((label || "").trim()) ? 1 : 0;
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
      return isGen(a.label) - isGen(b.label);
    });

  if (valid[0]) return valid[0];

  const fallbackPrior = charOutfits
    .filter((o) => o.validFromChapter <= chapterNumber)
    .sort((a, b) => {
      if (b.validFromChapter !== a.validFromChapter) {
        return b.validFromChapter - a.validFromChapter;
      }
      return isGen(a.label) - isGen(b.label);
    });

  return fallbackPrior[0] || charOutfits.find((o) => isGen(o.label) === 0) || charOutfits[0];
}

export function stripSpokenQuotesForVisualMatch(text: string): string {
  return (text || "")
    .replace(
      /(?:^|[،.\s])((?:(?:ثم|بينما|و|ف|يقول|تقول|يهتف|تهتف|ينادي|تنادي|يهمس|تهمس|يصرخ|تصرخ)\s+)?[^\s:،.«"“]{2,18})\s*[:：]\s*[«"“][^»"”]{1,260}[»"”]/gu,
      " ",
    )
    .replace(/[«"“][^»"”]{1,260}[»"”]/gu, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function stripAbsenceMentions(text: string): string {
  return (text || "")
    .replace(
      /(?:اختفاء|غياب|فقدان|لم\s+يجد|لا\s+أثر\s+لـ?|يبحث\s+عن|بحث\s+عن|يسأل\s+عن|يتساءل\s+عن|ينادي|أين|صورة\s+لـ?|ملف\s+لـ?|بدون)\s+[^\n،.؛!?]{1,42}/gi,
      " ",
    )
    .replace(/\s{2,}/g, " ")
    .trim();
}

function scoreCharacterVisualMention(
  visualNorm: string,
  speakerNorm: string,
  char: CharacterEntry,
): { matched: boolean; score: number } {
  const canonical = normalizeArabicEntityKey(char.canonicalName);
  const nameFirst = canonical.split(" ")[0] || "";
  if (
    nameFirst.length <= 2 &&
    /^(?:صمام|بخار|فانوس|ساعة|هاتف|جوال|شاشة|مقبض|بوابة|ممر|أرضية|بلاط|ثلمة|مخطط|دبوس|طباشير|وشاح|حذاء|ربطة|قبعة|نظارة|مكتب|عربة|مرآب|صمام|عتلة|كوة|درابزين|مستودع|رسالة|تذكرة|مصباح|درج|أعمدة|تمثال|نافورة|باب|سكة|مسرح|محطة)$/i.test(
      nameFirst,
    )
  ) {
    return { matched: false, score: 0 };
  }

  const tokens = [
    canonical,
    ...char.aliases.map((a) => normalizeArabicEntityKey(a)),
    nameFirst,
  ].filter((t) => t.length >= 2);

  let earliestVisualIdx = Number.POSITIVE_INFINITY;
  let visualHitCount = 0;
  for (const t of tokens) {
    const pos = visualNorm ? visualNorm.indexOf(t) : -1;
    if (pos !== -1) {
      visualHitCount += 1;
      if (pos < earliestVisualIdx) earliestVisualIdx = pos;
    }
  }
  const speakerHit = speakerNorm ? tokens.some((t) => speakerNorm.includes(t)) : false;
  if (visualHitCount === 0 && !speakerHit) {
    return { matched: false, score: 0 };
  }
  const score =
    (visualHitCount > 0 ? 120 : 0) +
    (speakerHit ? 40 : 0) +
    Math.min(20, visualHitCount * 6) -
    (earliestVisualIdx < Number.POSITIVE_INFINITY ? Math.min(80, earliestVisualIdx * 0.25) : 0);
  return { matched: true, score };
}

function isPureDetailOrEstablishingShot(panel: StoryboardPanel, visualOnlyRaw: string): boolean {
  const combined = `${panel.shotType || ""} ${visualOnlyRaw}`.toLowerCase();
  const detailOrLocationCue =
    /لقطة\s*تأسيسية|مكان\s*خال|أرضية|بلاط|ثلمة|ساعة\s*(?:جيب|حائط)|شاشة\s*هاتف|مقبض|بوابة|ممر\s*فارغ|establishing|empty\s*location|detail\s*shot|prop\s*shot/.test(
      combined,
    );
  const humanSubjectVerbCue =
    /يقف|يمشي|يدخل|يدلف|ينحني|يجلس|يمسك|يرفع|يلتفت|يتحدث|ينظر\s+(?:إلى|نحو)|يركض|كلاهما|الجميع/.test(
      visualOnlyRaw,
    );
  return detailOrLocationCue && !humanSubjectVerbCue;
}

function matchEnvironmentForPanel(
  environments: EnvironmentEntry[],
  currentEnvId: string,
  sceneLocationName: string | undefined,
  actionText: string,
): string {
  const normAction = normalizeArabicEntityKey(actionText);
  const normSceneLoc = normalizeArabicEntityKey(sceneLocationName || "");

  if (normSceneLoc) {
    const byScene = environments.find((e) => {
      const ek = normalizeArabicEntityKey(e.name);
      return ek === normSceneLoc || ek.includes(normSceneLoc) || normSceneLoc.includes(ek);
    });
    if (byScene) return byScene.id;
  }

  if (normAction) {
    const byAction = environments.find((e) => {
      const ek = normalizeArabicEntityKey(e.name);
      return ek.length >= 3 && normAction.includes(ek);
    });
    if (byAction) return byAction.id;
  }

  if (currentEnvId && environments.some((e) => e.id === currentEnvId)) {
    return currentEnvId;
  }
  return environments[0]?.id || "";
}

/**
 * Automatically binds ONLY characters physically present in the panel frame,
 * strips spoken quotes from visual action text, selects each character's active outfit
 * for the current chapter number, and sorts characters by on-panel prominence.
 */
export function autoBindPanelsToChapterBible(
  project: StudioProject,
  chapterNumber: number,
  chapterPlan: ChapterEntry["plan"],
  panels: StoryboardPanel[],
  options?: { pruneNonVisualIds?: boolean },
): { panels: StoryboardPanel[]; boundCharactersCount: number; boundOutfitsCount: number } {
  let boundCharactersCount = 0;
  let boundOutfitsCount = 0;
  const pruneNonVisual = options?.pruneNonVisualIds ?? true;

  const updated = panels.map((panel) => {
    const scene =
      chapterPlan.scenes[Math.max(0, (panel.sceneIndex || 1) - 1)] ||
      chapterPlan.scenes[0];

    // Strip any inline spoken quote leaks from action if panel already holds or receives bubbles
    const nextBubbles = [...panel.bubbles];
    let cleanAction = panel.action || "";
    const inlineQuoteMatch = cleanAction.match(
      /(?:^|[،.\s])([^\s:،.«"“]{2,20})\s*[:：]\s*[«"“]([^»"”]{2,220})[»"”]/u,
    );
    if (inlineQuoteMatch) {
      const rawSpk = inlineQuoteMatch[1]
        .replace(/^(?:ثم|بينما|و|ف|يقول|تقول|يهتف|تهتف|ينادي|تنادي|يهمس|تهمس|يصرخ|تصرخ)\s+/i, "")
        .trim();
      const speechText = inlineQuoteMatch[2].trim();
      cleanAction = stripSpokenQuotesForVisualMatch(cleanAction) || cleanAction;
      if (speechText && !nextBubbles.some((b) => b.text.trim() === speechText)) {
        nextBubbles.push({
          id: `bub-sep-${panel.id}-${nextBubbles.length}`,
          kind: "speech",
          speaker: rawSpk,
          text: speechText,
          xPercent: nextBubbles.length % 2 === 0 ? 42 : 8,
          yPercent: Math.min(72, 10 + nextBubbles.length * 22),
          widthPercent: 46,
          tail: nextBubbles.length % 2 === 0 ? "right" : "left",
        });
      }
    } else if (/[«"“][^»"”]{2,220}[»"”]/u.test(cleanAction)) {
      const stripped = stripSpokenQuotesForVisualMatch(cleanAction);
      if (stripped.length >= 6) cleanAction = stripped;
    }

    const visualOnlyRaw = stripSpokenQuotesForVisualMatch(
      [cleanAction, panel.priorState, panel.resultingState, panel.englishVisualPrompt]
        .filter(Boolean)
        .join(" "),
    );
    const visualPresenceNorm = normalizeArabicEntityKey(stripAbsenceMentions(visualOnlyRaw));
    const onCameraSpeakers = nextBubbles
      .filter(
        (b) =>
          b.kind === "speech" &&
          b.speaker &&
          !/الراوي|سرد|هاتف|جوال|مكالمة|إذاعة|سماعة|صوت\s+خارج|offscreen|phone|radio|narrator/i.test(
            `${b.speaker} ${(b.text || "").slice(0, 32)}`,
          ),
      )
      .map((b) => b.speaker)
      .join(" ");
    const speakerNorm = normalizeArabicEntityKey(onCameraSpeakers);

    const panelText = normalizeArabicEntityKey(
      [cleanAction, panel.priorState, panel.resultingState, panel.englishVisualPrompt].join(" "),
    );
    const sceneCharsText = normalizeArabicEntityKey(
      (scene?.charactersInScene || []).join(" "),
    );

    const validExistingIds = panel.characterIds.filter((id) =>
      project.characters.some((c) => c.id === id),
    );

    const scoredCandidates: Array<{ id: string; score: number }> = [];
    for (const c of project.characters) {
      const res = scoreCharacterVisualMention(visualPresenceNorm, speakerNorm, c);
      if (res.matched) {
        scoredCandidates.push({ id: c.id, score: res.score });
      }
    }

    let nextCharacterIds: string[] = [];
    if (scoredCandidates.length > 0) {
      scoredCandidates.sort((a, b) => b.score - a.score);
      const detectedSet = new Set(scoredCandidates.map((s) => s.id));
      // Keep manual existing IDs only when pruning is disabled or panel has no descriptive visual text
      if (!pruneNonVisual || visualPresenceNorm.length < 6) {
        for (const eid of validExistingIds) {
          if (!detectedSet.has(eid)) {
            scoredCandidates.push({ id: eid, score: 10 });
          }
        }
      }
      nextCharacterIds = scoredCandidates.map((s) => s.id);
    } else if (isPureDetailOrEstablishingShot(panel, visualOnlyRaw)) {
      nextCharacterIds = [];
    } else if (validExistingIds.length > 0 && !pruneNonVisual) {
      nextCharacterIds = validExistingIds;
    } else if (sceneCharsText) {
      // Only inherit focal scene cast when action clearly depicts unnamed human presence (not a crowd dump)
      const sceneMatched = project.characters.filter((c) =>
        scoreCharacterVisualMention(sceneCharsText, "", c).matched,
      );
      const impliesGroup = /كلاهما|الجميع|معًا|يتواجهان|يتحدثان/.test(visualOnlyRaw);
      nextCharacterIds = (impliesGroup ? sceneMatched.slice(0, 2) : sceneMatched.slice(0, 1)).map(
        (c) => c.id,
      );
    }

    if (nextCharacterIds.length > validExistingIds.length) {
      boundCharactersCount += nextCharacterIds.length - validExistingIds.length;
    }

    const nextEnvId = matchEnvironmentForPanel(
      project.environments,
      panel.environmentId,
      scene?.locationName,
      cleanAction,
    );

    // Resolve valid outfit for current chapter
    let nextOutfitId = panel.outfitId;
    const currentOutfit = nextOutfitId
      ? project.outfits.find((o) => o.id === nextOutfitId)
      : undefined;
    const isCurrentOutfitExpired =
      currentOutfit &&
      currentOutfit.validToChapter !== null &&
      chapterNumber > currentOutfit.validToChapter;
    const isCurrentOutfitForDifferentChar =
      currentOutfit &&
      nextCharacterIds.length > 0 &&
      !nextCharacterIds.includes(currentOutfit.characterId);

    const primaryCharId = nextCharacterIds[0];
    if ((!currentOutfit || isCurrentOutfitExpired || isCurrentOutfitForDifferentChar) && primaryCharId) {
      const chapterOutfit = resolveActiveOutfitForChapter(
        project.outfits,
        primaryCharId,
        chapterNumber,
      );
      if (chapterOutfit) {
        nextOutfitId = chapterOutfit.id;
        boundOutfitsCount += 1;
      }
    } else if (nextCharacterIds.length === 0) {
      nextOutfitId = undefined;
    }

    // Build clean outfit summary covering ONLY bound characters in frame for this chapter
    const activeOutfitSummaries = nextCharacterIds
      .map((cid) => {
        const ch = project.characters.find((c) => c.id === cid);
        const out = resolveActiveOutfitForChapter(project.outfits, cid, chapterNumber);
        if (!ch || !out) return null;
        return `${ch.canonicalName}: ${out.label} (${out.conditionState})`;
      })
      .filter((x): x is string => Boolean(x));

    const nextOutfitNotes =
      activeOutfitSummaries.length > 0
        ? activeOutfitSummaries.join(" | ")
        : "";

    const existingPropIds = (panel.propIds || []).filter((id) =>
      (project.props || []).some((pr) => pr.id === id),
    );
    const detectedPropIds = new Set<string>(existingPropIds);
    for (const pr of project.props || []) {
      const propKey = normalizeArabicEntityKey(pr.name);
      if (propKey.length >= 3 && panelText.includes(propKey)) {
        detectedPropIds.add(pr.id);
      } else {
        const firstWord = propKey.split(/\s+/)[0] || "";
        if (firstWord.length >= 4 && panelText.includes(firstWord)) {
          detectedPropIds.add(pr.id);
        }
      }
    }

    return {
      ...panel,
      action: cleanAction,
      bubbles: nextBubbles,
      characterIds: nextCharacterIds,
      environmentId: nextEnvId,
      outfitId: nextOutfitId,
      outfitNotes: nextOutfitNotes,
      propIds: detectedPropIds.size > 0 ? Array.from(detectedPropIds) : panel.propIds,
    };
  });

  return { panels: updated, boundCharactersCount, boundOutfitsCount };
}

export type CharacterSheetLayout = "turnaround-4" | "turnaround-3-expr" | "portrait";

/**
 * Builds a studio-grade character reference sheet prompt locked to StyleProfile & current chapter outfit.
 * Defaults to a 4-angle horizontal turnaround sheet (Front, 3/4, Side Profile, Back) in ONE image
 * so image generators keep consistent face, hair, scars, and outfit seams from every camera angle.
 */
export function compileCharacterSheetPrompt(
  project: StudioProject,
  character: CharacterEntry,
  chapterNumber = 1,
  layoutOverride?: CharacterSheetLayout,
): {
  prompt: string;
  compactPrompt: string;
  negativePrompt: string;
  size: "1536x1024" | "1024x1536";
  aspectRatio: "16:9" | "2:3";
  layout: CharacterSheetLayout;
} {
  const layout: CharacterSheetLayout = layoutOverride || character.sheetLayout || "turnaround-4";
  const entityType = inferEntityType(
    character.canonicalName,
    character.role,
    character.entityType,
    `${character.visualFixed.ageLook} ${character.visualFixed.build}`,
  );
  const isNonHuman = entityType !== "human";
  const activeOutfit = isNonHuman
    ? undefined
    : resolveActiveOutfitForChapter(project.outfits, character.id, chapterNumber);
  const outfitDesc = isNonHuman
    ? entityType === "dragon"
      ? "Natural obsidian dragon scales, armored chest plates, jagged dorsal spikes, tattered leathery bat-like wings (STRICTLY NO human clothing, NO coat, NO armor suit)."
      : entityType === "spirit"
        ? "Amorphous swirling ink-black smoke tendrils, tattered ash-slate shadow ribbons, zero physical clothing or flesh."
        : "Natural armored creature hide, bone plates, jagged claws (STRICTLY NO human clothing)."
    : activeOutfit
      ? `${activeOutfit.label} [${activeOutfit.versionTag}] — front: ${activeOutfit.frontDesc}${activeOutfit.backDesc ? `, back: ${activeOutfit.backDesc}` : ""}, materials/colors: ${activeOutfit.materialsAndColors || "matching character palette"} (${activeOutfit.conditionState})`
      : "Signature manhwa attire matching story role, consistent from front and back.";

  const compositionDirective = isNonHuman
    ? layout === "turnaround-4"
      ? `COMPOSITION (NON-HUMAN ${entityType.toUpperCase()} 4-ANGLE TURNAROUND — SINGLE WIDE IMAGE, PURE SOLID WHITE #FFFFFF BACKGROUND): Strictly 4 SEPARATE, DISTINCT, NON-REPEATING full-body views aligned left-to-right with generous empty white margin between them on a flat pure solid white (#FFFFFF) transparent-ready studio cutout background (NO scenery, NO floor texture, NO box borders, NO alignment lines, NO dark backdrop): (1) FAR LEFT = 0° Direct Front View facing camera straight on, (2) MID-LEFT = 45° Three-Quarter Angled View, (3) MID-RIGHT = 90° Strict Pure Side Profile facing right (only ONE side eye visible), (4) FAR RIGHT = 180° Direct Rear Back View (back of head/horns/wings/tail only, NO face visible). EVERY angle MUST be clearly different — NEVER repeat or duplicate any view. Identical scale pattern, horns, claws, glowing markings, and proportions across all 4 angles. ZERO humans anywhere.`
      : layout === "turnaround-3-expr"
        ? `COMPOSITION (NON-HUMAN ${entityType.toUpperCase()} TURNAROUND + EXPRESSIONS — PURE SOLID WHITE #FFFFFF BACKGROUND): Clean cutout sheet on flat pure solid white (#FFFFFF) with NO scenery, NO dark backdrop, NO grid lines. LEFT ZONE shows 3 strictly DISTINCT full-body beast views with generous white spacing (0° Front, 90° Pure Side Profile facing right, 180° Rear Back with no face visible). RIGHT ZONE shows 3 distinct creature head close-ups (Calm, Roaring Fangs, Slit Eyes). Never repeat the same angle twice. ZERO humans anywhere.`
        : `COMPOSITION (SINGLE NON-HUMAN ${entityType.toUpperCase()} REFERENCE CUTOUT): Iconic three-quarter full-body creature portrait showing head, horns, wings/limbs, tail, and glowing markings completely isolated on a flat pure solid white (#FFFFFF) transparent-ready studio background. ZERO scenery, ZERO shadows on walls, ZERO floor clutter.`
    : layout === "turnaround-4"
      ? `COMPOSITION (4 UNIQUE NON-REPEATING CHARACTER ANGLES — FULL-BODY HEAD TO TOE, PURE SOLID WHITE #FFFFFF BACKGROUND): Professional anime production turnaround model sheet displaying THE EXACT SAME CHARACTER 4 times left-to-right from head to toe with legs and footwear fully visible (CRITICAL: NEVER crop at waist, thighs, or knees; every figure must stand fully visible from crown of head to shoes) with clean empty white gaps between figures on a FLAT PURE SOLID WHITE (#FFFFFF) transparent-ready cutout background (ZERO scenery, ZERO room/sky, ZERO dark backdrop, ZERO box frames, ZERO horizontal grid/alignment lines): (1) FAR LEFT = 0° Direct Front Full-Body View (straight-on symmetrical face, chest, legs, and shoes facing viewer), (2) MID-LEFT = 45° Three-Quarter Full-Body View (head, torso, and legs turned 45 degrees toward right), (3) MID-RIGHT = 90° Strict Pure Side Profile Full-Body View (exact lateral silhouette facing right, showing full body, legs, and boots), (4) FAR RIGHT = 180° Direct Rear Back Full-Body View (completely turned away showing full back from hair down to heels — ZERO face visible). CRITICAL: All 4 angles MUST show 4 completely DIFFERENT full-body orientations — NEVER duplicate the front view, NEVER show two side profiles, NEVER crop legs.`
      : layout === "turnaround-3-expr"
        ? `COMPOSITION (3 UNIQUE FULL-BODY ANGLES + 3 EXPRESSIONS — PURE SOLID WHITE #FFFFFF BACKGROUND): Clean character cutout sheet isolated on a flat pure solid white (#FFFFFF) background (ZERO scenery, ZERO dark backdrop, ZERO box borders, ZERO grid lines). LEFT ZONE shows 3 strictly DIFFERENT full-body views left-to-right from head to toe (legs and boots fully visible, never cropped): (1) 0° Direct Front Full-Body View, (2) 90° Pure Side Profile Full-Body View facing right, (3) 180° Rear Back Full-Body View (no face visible). RIGHT ZONE shows 3 stacked close-up expression headshots (Calm Neutral, Fierce Determination, Surprised/Wary). Never repeat any angle twice. Identical outfit, colors, and hair across every drawing.`
        : `COMPOSITION (SINGLE FULL-BODY CHARACTER REFERENCE CUTOUT): Clear front-facing 3/4 full-body character portrait standing from head to toe (legs and boots fully visible inside frame, NEVER cropped at waist or knees), completely isolated on a flat pure solid white (#FFFFFF) transparent-ready studio background. Even neutral studio lighting, ZERO scenery, ZERO dark backdrop, ZERO props behind character, sharp eyes and crisp hair silhouette for reference consistency.`;

  const finishDirective =
    "FINISH: Authentic high-budget anime/manhwa studio production lineart — crisp tapered black/charcoal ink outlines separating the character cleanly from pure solid #FFFFFF white background (easy cutout), flat clean local colors, sharp hard-edge two-tone cel shading, zero airbrushed plastic skin, zero 3D render sheen, zero background environment.";

  const resolvedGender = isNonHuman
    ? undefined
    : inferCharacterGender(character.canonicalName, character.role, character.gender);
  const genderPresentationLine = isNonHuman
    ? ""
    : resolvedGender === "female"
      ? "GENDER/PRESENTATION: STRICTLY FEMALE WOMAN — clearly feminine facial structure, softer jawline, defined upper lashes, graceful neck and narrower shoulders, modest feminine tailored proportions."
      : "GENDER/PRESENTATION: STRICTLY MALE MAN — clearly masculine facial structure, firmer square/angular jawline, thicker straight brows, broader shoulders and masculine torso proportions.";
  const genderNegativeCue = isNonHuman
    ? ""
    : resolvedGender === "female"
      ? "male anatomy, masculine square jaw, facial hair, stubble, beard, mustache, broad male chest, gender swap, ambiguous male-looking face"
      : "female anatomy, feminine breasts, lipstick, makeup lashes, hijab, headscarf, dress, skirt, gender swap, ambiguous female-looking face";

  const guardrails = resolveGuardrails(project);
  const guardrailPositive = isNonHuman
    ? ""
    : buildImagePositiveGuardrail(guardrails, [
        { name: character.canonicalName, gender: resolvedGender },
      ]);
  const guardrailNegative = isNonHuman ? "" : buildImageNegativeGuardrail(guardrails);

  const prompt = [
    isNonHuman
      ? `NON-HUMAN ${entityType.toUpperCase()} ISOLATED MODEL SHEET ON PURE WHITE #FFFFFF BACKGROUND (NO SCENERY, NO HUMANS):`
      : layout === "portrait"
        ? "ISOLATED CHARACTER REFERENCE CUTOUT ON PURE WHITE #FFFFFF BACKGROUND (NO SCENERY):"
        : "4-ANGLE UNIQUE CHARACTER TURNAROUND SHEET ON PURE WHITE #FFFFFF BACKGROUND (NO SCENERY, NO DUPLICATE ANGLES):",
    `STYLE: ${project.styleProfile.name} (${project.styleProfile.version}): ${project.styleProfile.lineworkAndTone}. Palette: ${project.styleProfile.colorPaletteDesc}.`,
    ...(genderPresentationLine ? [genderPresentationLine] : []),
    `SUBJECT: ${character.canonicalName} — ${isNonHuman ? `STRICTLY NON-HUMAN ${entityType.toUpperCase()}` : `${resolvedGender === "female" ? "female woman" : "male man"}, ${character.role}`}. ${character.visualFixed.ageLook}, ${character.visualFixed.build}, head/eyes: ${character.visualFixed.faceAndEyes}, crest/hair: ${character.visualFixed.hair}, distinctive marks: ${character.visualFixed.marks}, 60-30-10 color accents: ${character.visualFixed.palette}.`,
    `SURFACE/OUTFIT: ${outfitDesc}.`,
    compositionDirective,
    finishDirective,
    ...(guardrailPositive ? [guardrailPositive] : []),
    "BACKGROUND & CLEANUP: Pure flat #FFFFFF white isolated background only. ZERO letters, ZERO Arabic/English/Korean captions, ZERO arrows or labels, ZERO logos, ZERO speech bubbles, ZERO watermarks, ZERO scenery.",
  ].join("\n");

  const compactLayoutRule =
    layout === "portrait"
      ? "Single full-body 3/4 character cutout head-to-toe on flat pure solid #FFFFFF white background, wide margin, ZERO scenery, ZERO props."
      : layout === "turnaround-3-expr"
        ? "Left side: 3 distinct full-body head-to-toe views (0° Front, 90° Side Profile, 180° Rear Back) with wide white gaps. Right side: 3 expression headshots. Pure flat #FFFFFF white background, ZERO scenery, ZERO text/grid."
        : "4 distinct full-body head-to-toe views aligned left-to-right with wide white gaps between figures: (1) 0° Front, (2) 45° 3/4, (3) 90° Side Profile right, (4) 180° Rear Back (no face). Pure flat #FFFFFF white background, ZERO scenery, ZERO grid lines, ZERO text.";

  const compactPrompt = [
    `${isNonHuman ? `NON-HUMAN ${entityType.toUpperCase()} MODEL SHEET:` : `CHARACTER MODEL SHEET (${resolvedGender === "female" ? "STRICTLY FEMALE WOMAN" : "STRICTLY MALE MAN"}):`} ${compactLayoutRule}`,
    `Subject: ${character.visualFixed.ageLook}, ${character.visualFixed.build}, face/eyes: ${character.visualFixed.faceAndEyes}, hair/crest: ${character.visualFixed.hair}, distinctive marks: ${character.visualFixed.marks}.`,
    `Outfit/Surface: ${outfitDesc.slice(0, 220)}.`,
    `Style: ${project.styleProfile.lineworkAndTone.slice(0, 180)}. Crisp clean ink outlines, hard-edge 2-tone cel shading, pure solid #FFFFFF white background only, borderless, clean cutout.`,
    guardrailPositive ? guardrailPositive.slice(0, 160) : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim();

  const nonHumanNegatives = isNonHuman
    ? "human, humanoid, human face, anime boy, anime girl, dragon-man, gijinka, half-human, human hair, wearing clothes, coat, robe, suit, anthropomorphic"
    : "";

  const layoutNegatives =
    layout === "portrait"
      ? "multiple people, crowd, cropped head, complex background, scenery, room, landscape, dark background, grey backdrop, gradient background"
      : "duplicate angle, repeated pose, repeated view, same angle twice, two front views, two side views, two back views, mirrored duplicate, cloned figure, different characters, inconsistent outfits between views, mismatched hair colors, overlapping bodies, cropped heads, extra limbs, text labels, arrows, color swatches with words, scenery, landscape, room interior, dark background, slate background, grey background, gradient backdrop, floor texture, cast shadow on wall, grid lines, alignment lines, panel borders, frames, boxes";

  const negativePrompt = [
    project.styleProfile.negativeGlobal,
    guardrailNegative,
    nonHumanNegatives,
    genderNegativeCue,
    ...character.exclusions,
    layoutNegatives,
    "glossy plastic skin, 3d cgi render, blurry face, distorted hands, watermark, signature, text overlays, speech bubbles",
  ]
    .filter(Boolean)
    .join(", ");

  if (layout === "portrait") {
    return { prompt, compactPrompt, negativePrompt, size: "1024x1536", aspectRatio: "2:3", layout };
  }
  return { prompt, compactPrompt, negativePrompt, size: "1536x1024", aspectRatio: "16:9", layout };
}

export function resolveEnvironmentAngleForPanel(
  shotType?: string,
  cameraAngle?: string,
  blockingAxis?: string,
  action?: string,
  explicitOverride?: "auto" | "establishing" | "reverse" | "depth",
): "establishing" | "reverse" | "depth" {
  if (
    explicitOverride === "establishing" ||
    explicitOverride === "reverse" ||
    explicitOverride === "depth"
  ) {
    return explicitOverride;
  }
  const shotAndAngle = `${shotType || ""} ${cameraAngle || ""}`.toLowerCase();
  const norm = `${shotAndAngle} ${blockingAxis || ""} ${action || ""}`.toLowerCase();
  // Explicit reverse / OTS framing always wins
  if (/خلف|ظهر|من الخلف|عكسي|فوق الكتف|over[-_\s]?(?:the[-_\s]?)?shoulder|\bots\b|reverse|rear|from behind|counter[-_\s]?shot/.test(shotAndAngle)) {
    return "reverse";
  }
  // Explicit establishing shot should stay on the establishing view even if the character enters
  if (/تأسيس|تاسيس|establishing|extreme wide|master shot/.test(shotAndAngle)) {
    return "establishing";
  }
  if (/خلف|ظهر|من الخلف|عكسي|فوق الكتف|بوابه|بوابة|مخرج|مدخل|دخول|خروج|over[-_\s]?(?:the[-_\s]?)?shoulder|\bots\b|reverse|rear|from behind|gate|doorway|exit|entrance|counter[-_\s]?shot/.test(norm)) {
    return "reverse";
  }
  if (/علوي|منخفض|عمق|مسار|نفق|جسر|سلم|سلالم|مطارده|مطاردة|اندفاع|سقوط|قفز|سقف|سكة|سكة حديد|high[-_\s]?angle|low[-_\s]?angle|bird|top[-_\s]?down|dutch|tilt|chase|tunnel|bridge|overpass|track|rail|depth|vertical|sprint|dash/.test(norm)) {
    return "depth";
  }
  return "establishing";
}

/**
 * Builds a clean architectural/location reference sheet prompt locked to StyleProfile
 * and project ethics guardrails (zero people/text so it serves purely as background continuity).
 */
export function compileEnvironmentSheetPrompt(
  project: StudioProject,
  env: EnvironmentEntry,
): {
  prompt: string;
  compactPrompt: string;
  negativePrompt: string;
  size: "1536x1024";
  aspectRatio: "16:9";
} {
  const guardrails = resolveGuardrails(project);
  const guardrailPositive = buildImagePositiveGuardrail(guardrails);
  const guardrailNegative = buildImageNegativeGuardrail(guardrails);

  const richVisualCue = buildRichEnvironmentVisualCue(env, env.lightingDefault, env.materialsAndPalette, "wide establishing");
  const isMultiAngle = (env.sheetMode || "multi-angle-sheet") === "multi-angle-sheet";
  const fg = env.spatialZones?.foreground || "textured foreground architectural ground plane";
  const mg = env.spatialZones?.midground || env.landmarks || "central focal structures";
  const bg = env.spatialZones?.background || "deep background exits and skyline haze";
  const rawLandmarksClean = (env.landmarks || "").trim();
  const hasRealLandmarks =
    Boolean(rawLandmarksClean) &&
    !/^(?:موقع\s+من(?:\s+من)?|معالم\s|مكان\s+من\s+الفكرة)/i.test(rawLandmarksClean) &&
    rawLandmarksClean.length >= 10;
  const fixedLandmarksRaw = hasRealLandmarks
    ? rawLandmarksClean
    : [env.spatialZones?.midground, env.spatialZones?.background].filter(Boolean).join(", ");
  const fixedLandmarksEn = fixedLandmarksRaw ? translateArabicVisualCues(fixedLandmarksRaw) : "";
  const fixedLandmarksLine = fixedLandmarksRaw
    ? [fixedLandmarksEn, fixedLandmarksRaw].filter(Boolean).join(" | ")
    : mg;
  const paths = env.movementPaths || "clear main entrance corridor and secondary exit path";
  const scale = env.elevationAndScale || "tiered architectural elevation and realistic ceiling scale";
  const unifiedWeather = env.weatherAndTime || "single consistent atmospheric condition";
  const unifiedLighting = env.lightingDefault || "single consistent dramatic rim lighting temperature";

  const prompt = isMultiAngle
    ? [
        `Wide 16:9 dark-fantasy anime cel-shaded architectural LOCATION TURNAROUND REFERENCE SHEET composed as 3 cleanly separated rectangular views with crisp 24px pure solid white (#FFFFFF) gutters ONLY (NO overlapping art across seams): LEFT 56% = primary wide establishing angle; TOP-RIGHT = 180-degree opposite reverse angle facing the entrance/exit; BOTTOM-RIGHT = dramatic spatial depth view along the main corridor or elevated axis. ZERO people, ZERO text, ZERO labels, ZERO signs, ZERO readable letters or numbers anywhere.`,
        `FIXED MANDATORY LANDMARKS (MUST BE CLEARLY BUILT INTO THE ARCHITECTURE ACROSS ALL 3 ANGLES): ${fixedLandmarksLine}.`,
        `ARCHITECTURAL VISUAL SPEC: ${richVisualCue}.`,
        `STYLE: ${project.styleProfile.lineworkAndTone}. Palette: ${project.styleProfile.colorPaletteDesc}.`,
        `SPATIAL ZONES & COMPASS: ${env.name} [${env.versionTag}] — Compass/Entrances: ${env.compassLayout || "clear directional axes"}; Foreground: ${fg}; Midground: ${mg}; Background: ${bg}; Corridors/Movement Paths: ${paths}; Scale/Elevation: ${scale}.`,
        `UNIFIED LIGHTING & WEATHER LOCK (MANDATORY): ALL THREE camera views MUST depict the EXACT SAME moment, weather (${unifiedWeather}), and lighting temperature/direction (${unifiedLighting}). NEVER show storm lightning in one angle if the other angles are calm mist or indoor shadows. Keep every wall plaque, sign, display board, and door plate completely BLANK or weathered without letters/digits.`,
        `CONSISTENCY: Identical stone/metal textures, fixture spacing, pillar geometry, rust patterns, and fixed landmark positions across all three angles; crisp tapered ink lineart, hard-edge two-tone cel shadows, no thick black comic frame strokes.`,
        ...(guardrailPositive ? [guardrailPositive] : []),
      ].join("\n")
    : [
        `Wide 16:9 dark-fantasy anime cel-shaded architectural environment concept art (empty location, zero people, zero text, borderless full-bleed illustration).`,
        `FIXED MANDATORY LANDMARKS (MUST BE CLEARLY VISIBLE IN PRIMARY COMPOSITION): ${fixedLandmarksLine}.`,
        `ARCHITECTURAL VISUAL SPEC: ${richVisualCue}.`,
        `STYLE: ${project.styleProfile.lineworkAndTone}. Palette: ${project.styleProfile.colorPaletteDesc}.`,
        `SPATIAL ZONES & COMPASS: ${env.name} [${env.versionTag}] — Compass/Entrances: ${env.compassLayout || "clear foreground-to-horizon axis"}; Foreground: ${fg}; Midground: ${mg}; Background: ${bg}; Corridors: ${paths}; Scale: ${scale}; Lighting: ${unifiedLighting}; Atmosphere: ${unifiedWeather}; Materials: ${env.materialsAndPalette || project.styleProfile.colorPaletteDesc}.`,
        `COMPOSITION: Distinct foreground rubble/floor, midground focal architecture featuring all fixed landmarks, deep atmospheric background exits, crisp tapered ink lineart, hard-edge two-tone shadows, completely blank weathered signage without any letters or numbers.`,
        ...(guardrailPositive ? [guardrailPositive] : []),
      ].join("\n");

  const compactLandmarkClause = (fixedLandmarksEn && /[a-zA-Z]{3,}/.test(fixedLandmarksEn) ? fixedLandmarksEn : richVisualCue).slice(0, 420);
  const compactPrompt = isMultiAngle
    ? `3-view architectural location reference sheet in 16:9 anime cel-shaded art separated by clean solid #FFFFFF white gutters (LEFT 56% wide establishing view, TOP-RIGHT reverse angle, BOTTOM-RIGHT corridor depth view), ZERO people, ZERO text, ZERO signs. FIXED LANDMARKS CLEAR IN ALL 3 VIEWS: ${compactLandmarkClause}. Setting: ${richVisualCue.slice(0, 260)}. Same lighting (${translateArabicVisualCues(unifiedLighting) || "consistent dramatic rim lighting"}) and weather (${translateArabicVisualCues(unifiedWeather) || "consistent atmosphere"}) in all 3 views. Style: ${project.styleProfile.lineworkAndTone.slice(0, 160)}.`
    : `Wide 16:9 anime cel-shaded architectural environment concept art, empty location with ZERO people, ZERO text, ZERO signs, full-bleed borderless frame. FIXED LANDMARKS CLEARLY BUILT INTO SCENE: ${compactLandmarkClause}. Setting: ${richVisualCue.slice(0, 320)}. Lighting: ${translateArabicVisualCues(unifiedLighting) || "dramatic rim lighting"}. Style: ${project.styleProfile.lineworkAndTone.slice(0, 180)}.`;

  const negativePrompt = [
    project.styleProfile.negativeGlobal,
    guardrailNegative,
    "people, characters, crowd, silhouettes, faces, blurry background, 3d cgi render, photo, text, letters, gibberish text, words, signage text, door plaque letters, clock numbers gibberish, numbers, labels, compass letters, arrows, watermark, signature, speech bubbles, inconsistent weather between panels, lightning mismatch, mismatched lighting temperature, thick black panel frames",
  ]
    .filter(Boolean)
    .join(", ");

  return { prompt, compactPrompt, negativePrompt, size: "1536x1024", aspectRatio: "16:9" };
}

export function resolveImageAdapter(
  providerId?: string | null,
  fallbackConfiguredProvider?: string | null,
): "gemini-image" | "cloudflare-ai" | "pollinations-free" | "openai-compatible" | "comfyui" {
  const id = (providerId || fallbackConfiguredProvider || "gemini-image").trim();
  if (id === "gemini-image") return "gemini-image";
  if (id === "cloudflare-ai") return "cloudflare-ai";
  if (id === "pollinations-free") return "pollinations-free";
  if (id === "custom-image" || id === "openai-compatible") return "openai-compatible";
  if (id === "comfyui") return "comfyui";
  return "gemini-image";
}

/**
 * Builds a vertical 2:3 (1024x1536) commercial webtoon key-visual cover prompt
 * for either the entire Series/Work (when chapter is omitted) or a specific Chapter.
 * Zero baked text so the studio overlays crisp Arabic titles cleanly.
 */
export function compileCoverPrompt(
  project: StudioProject,
  chapter?: ChapterEntry | null,
): {
  prompt: string;
  negativePrompt: string;
  size: "1024x1536";
  aspectRatio: "2:3";
  characterReferences: { id: string; name: string; url: string }[];
  environmentReference: { id: string; name: string; url: string } | null;
} {
  const guardrails = resolveGuardrails(project);
  const guardrailPositive = buildImagePositiveGuardrail(guardrails);
  const guardrailNegative = buildImageNegativeGuardrail(guardrails);

  const chapterNum = chapter?.number || 1;
  const targetChars = (() => {
    if (chapter) {
      const boundIds = new Set<string>();
      for (const pan of chapter.panels) {
        for (const cid of pan.characterIds) boundIds.add(cid);
      }
      const fromPanels = project.characters.filter((c) => boundIds.has(c.id));
      if (fromPanels.length > 0) return fromPanels.slice(0, 2);
    }
    return project.characters.slice(0, 2);
  })();

  const targetEnv = (() => {
    if (chapter) {
      const firstEnvId = chapter.panels.find((p) => p.environmentId)?.environmentId;
      const byPanel = firstEnvId ? project.environments.find((e) => e.id === firstEnvId) : undefined;
      if (byPanel) return byPanel;
      const firstLoc = chapter.plan.scenes.find((s) => s.locationName)?.locationName;
      if (firstLoc) {
        const byScene = project.environments.find(
          (e) =>
            e.name.includes(firstLoc.trim()) || firstLoc.includes(e.name.trim()),
        );
        if (byScene) return byScene;
      }
    }
    return project.environments.find((e) => e.referenceUrl) || project.environments[0] || null;
  })();

  const charDescLines = targetChars.map((c) => {
    const outfit = resolveActiveOutfitForChapter(project.outfits, c.id, chapterNum);
    return `${c.canonicalName} (${c.role}): ${c.visualFixed.ageLook}, ${c.visualFixed.faceAndEyes}, hair: ${c.visualFixed.hair}, marks: ${c.visualFixed.marks}${outfit ? `, wearing: ${outfit.label} (${outfit.frontDesc})` : ""}`;
  });

  const characterReferences = targetChars
    .filter((c) => Boolean(c.portraitUrl))
    .slice(0, 2)
    .map((c) => ({
      id: c.id,
      name: c.canonicalName,
      url: String(c.portraitUrl),
      sheetLayout: c.sheetLayout || "turnaround-4",
      entityType: inferEntityType(c.canonicalName, c.role, c.entityType, c.visualFixed.ageLook),
    }));

  const environmentReference = targetEnv?.referenceUrl
    ? { id: targetEnv.id, name: targetEnv.name, url: targetEnv.referenceUrl }
    : null;

  const focusBlock = chapter
    ? `COVER SUBJECT (CHAPTER ${chapter.number} KEY VISUAL COVER — "${chapter.title}"): Dramatic episode cover capturing the peak hook of "${chapter.plan.objective || chapter.title}" — closing mood: ${chapter.plan.closingHook || project.discovery.tone}.`
    : `COVER SUBJECT (SERIES / WORK KEY VISUAL COVER — "${project.title}"): Iconic flagship vertical manhwa poster capturing the core promise: ${project.synopsis.logline || project.discovery.centralQuestion || project.discovery.primaryGenre}. World twist: ${project.discovery.worldTwist || "high-stakes dark fantasy"}.`;

  const prompt = [
    "VERTICAL 2:3 WEBTOON / MANHWA COVER KEY VISUAL (NO TEXT):",
    `STYLE: ${project.styleProfile.name} (${project.styleProfile.version}): ${project.styleProfile.lineworkAndTone}. Palette: ${project.styleProfile.colorPaletteDesc}.`,
    focusBlock,
    `GENRE & TONE: ${project.discovery.primaryGenre} ${project.discovery.secondaryGenres ? `/ ${project.discovery.secondaryGenres}` : ""} — ${project.discovery.tone || "cinematic, high-stakes"}.`,
    charDescLines.length > 0
      ? `HERO CHARACTERS IN FOREGROUND: ${charDescLines.join(" | ")}.`
      : `FOREGROUND: Iconic lone protagonist silhouette fitting "${project.title}".`,
    targetEnv
      ? `BACKGROUND SETTING: ${targetEnv.name} — ${targetEnv.landmarks}, ${targetEnv.lightingDefault}, ${targetEnv.weatherAndTime}.`
      : `BACKGROUND SETTING: Atmospheric dramatic architectural vista with depth haze and rim-lit focal point.`,
    "COMPOSITION (KEY ART): Vertical 2:3 framing with a dynamic foreground hero pose, clean uncluttered atmospheric sky or deep shadow in the upper 24% and lower 15% of the frame. Dramatic backlight rim glow, dynamic diagonal depth, sharp tapered dark-fantasy anime ink linework, crisp two-tone cel shading, borderless pure full-bleed artwork.",
    ...(guardrailPositive ? [guardrailPositive] : []),
    "PURE ILLUSTRATION: Single cohesive full-bleed illustration where each character appears strictly once.",
  ].join("\n");

  const negativePrompt = [
    project.styleProfile.negativeGlobal,
    guardrailNegative,
    "title text, logo, typography, letters, arabic text, english text, korean text, watermark, signature, speech bubbles, panel grid, turnaround sheet, multiple views of same character, blurry face, distorted hands, glossy plastic 3d render",
  ]
    .filter(Boolean)
    .join(", ");

  return {
    prompt,
    negativePrompt,
    size: "1024x1536",
    aspectRatio: "2:3",
    characterReferences,
    environmentReference,
  };
}
