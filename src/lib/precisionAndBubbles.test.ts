import assert from "node:assert/strict";
import test from "node:test";
import {
  assignDynamicBubbleStylesForPanel,
  buildAbyssVortexPath,
  buildClockworkTicks,
  buildImpactBurstPath,
  buildOminousSpikeRingPaths,
  buildPetalBokehDots,
  buildSunburstHaloPaths,
  MANHWA_BUBBLE_PRESETS,
  suggestBubblePresetForContext,
} from "./manhwaBubbleLibrary";
import { autoBindPanelsToChapterBible } from "./chapterAutoBinder";
import { parseComicScript, scriptPanelsToStoryboard } from "./comicScriptEngine";
import { compilePanelPrompt } from "./promptCompiler";
import { selectPreviousPanelForChaining } from "./storyConsistencyGuard";
import {
  buildPrecisionPanelPrompt,
  convertBox2dToPercent,
  evaluateEconomicalQcPolicy,
  formatCompactCanonicalPropSpec,
  inferGraspArchetypeForPropOrAction,
  shouldAttachPropVisualRef,
  snapOverlaysToDetectedObjects,
} from "./hoiGraspAndCraft";
import type {
  DialogueBubble,
  PropEntry,
  ScreenOverlaySpec,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";

test("12-style manhwa bubble library covers all reference families and Sifr signatures", () => {
  assert.equal(MANHWA_BUBBLE_PRESETS.length, 12);
  const signatures = MANHWA_BUBBLE_PRESETS.filter((p) => p.isSignature);
  assert.equal(signatures.length, 2);

  // Vector ornament generators produce crisp non-empty paths
  const spikes = buildOminousSpikeRingPaths(180, 90, "b1");
  assert.ok(spikes.innerOval.startsWith("M "));
  assert.ok(spikes.spikePaths.length >= 40);

  const burst = buildSunburstHaloPaths(200, 100);
  assert.ok(burst.rays.length >= 16);
  assert.equal(burst.sparkles.length, 4);

  const abyss = buildAbyssVortexPath(180, 90, "b2");
  assert.ok(abyss.startsWith("M ") && abyss.endsWith("Z"));

  const impact = buildImpactBurstPath(180, 90, "b3");
  assert.ok(impact.burstPath.startsWith("M "));
  assert.ok(impact.speedTicks.length >= 8);

  const petals = buildPetalBokehDots(160, 80, "b4");
  assert.ok(petals.length >= 10);

  const ticks = buildClockworkTicks(160, 80);
  assert.equal(ticks.length, 12);
});

test("suggestBubblePresetForContext pairs bubble style & mood harmoniously", () => {
  assert.equal(
    suggestBubblePresetForContext({ kind: "speech", text: "رسالة عاجلة من الهاتف" }).id,
    "glass-hud",
  );
  assert.equal(
    suggestBubblePresetForContext({ kind: "speech", text: "توقف الآن!!" }).id,
    "impact-burst",
  );
  assert.equal(
    suggestBubblePresetForContext({
      kind: "thought",
      text: "ساعة الجيب متوقفة عند 23:49",
    }).id,
    "sifr-clockwork",
  );
  assert.equal(
    suggestBubblePresetForContext({
      kind: "narration",
      colorMood: "غموض وتحقيق نوير",
      text: "دليل الثلمة المعدنية في بلاط الرصيف",
    }).id,
    "sifr-dossier",
  );
  assert.equal(
    suggestBubblePresetForContext({
      kind: "thought",
      colorMood: "قصر رومانسي ذهبي",
      text: "أمنية من القلب",
    }).id,
    "golden-sunburst",
  );
});

test("HOI grasp archetypes infer physically correct grips for common props", () => {
  assert.equal(inferGraspArchetypeForPropOrAction("يلتقط ساعة جيب يوسف").id, "pinch");
  assert.equal(inferGraspArchetypeForPropOrAction("يمسك هاتفه المضيء").id, "palm-cradle");
  assert.equal(inferGraspArchetypeForPropOrAction("يحمل كشافًا يدويًا").id, "power-grip");
  assert.equal(inferGraspArchetypeForPropOrAction("يستند على الحافة الخرسانية").id, "flat-brace");
  assert.equal(inferGraspArchetypeForPropOrAction("يمسك ملف الحريق الورقي").id, "paper-edge");
});

test("Compact canonical text props stay lean and attach images only for hero close-ups", () => {
  const watchProp: PropEntry = {
    id: "p1",
    name: "ساعة جيب يوسف",
    category: "timepiece",
    description: "ساعة نحاسية قديمة بغطاء محزز ومينا عاجي متشقق وسلسلة طويلة جدًا بتفاصيل دقيقة كثيرة",
    englishDesc: "antique brass pocket watch with cracked ivory dial engraved lid thin brass chain worn patina marks around hinge and rim",
    referenceUrl: "/assets/watch.png",
  };
  const compact = formatCompactCanonicalPropSpec(watchProp);
  assert.ok(compact.split(/\s+/).length <= 18);

  // General wide/medium panel stays text-only (saves ref slot budget!)
  assert.equal(
    shouldAttachPropVisualRef(watchProp, { shotType: "wide", action: "يقف طارق على الرصيف" }),
    false,
  );
  // Hero close-up on the watch itself attaches its image ref
  assert.equal(
    shouldAttachPropVisualRef(watchProp, {
      shotType: "extreme close-up",
      action: "لقطة مقربة تظهر ساعة جيب يوسف على البلاط",
    }),
    true,
  );
});

test("Precision Mode prompt stays concise (~<=700 chars) and carries human artist craft cues", () => {
  const built = buildPrecisionPanelPrompt({
    framingEn: "Medium close-up (establishing)",
    subjectEn: "Tariq in midnight indigo coat matching face ref",
    actionEn: "Stops abruptly at platform edge under rain",
    grasp: inferGraspArchetypeForPropOrAction("ساعة جيب"),
    compactPropsText: "antique brass pocket watch, cracked ivory dial",
    landmarksEn: "glass barrier, station clock, cracked tiles",
    lightingEn: "deep night cool blue rim light",
    envNameEn: "Old Port Station Platform 4",
    styleLineEn: "Clean Korean manhwa ink art",
    hasBlankScreenOrClock: true,
  });
  assert.ok(built.charCount > 150 && built.charCount <= 760);
  assert.ok(built.prompt.includes("tapered ink lineweight"));
  assert.ok(built.prompt.includes("Blank clean dial/screen surface"));
});

test("Auto-grounding box2d converter and overlay snapper map [0..1000] to CSS percentages accurately", () => {
  const pct = convertBox2dToPercent([200, 300, 450, 550]);
  assert.equal(pct.yPercent, 20);
  assert.equal(pct.xPercent, 30);
  assert.equal(pct.heightPercent, 25);
  assert.equal(pct.widthPercent, 25);

  const overlays: ScreenOverlaySpec[] = [
    {
      id: "ov1",
      template: "clock",
      clockStyle: "analog",
      timestampText: "23:49",
      xPercent: 10,
      yPercent: 10,
      widthPercent: 20,
    },
  ];
  const { updated, snappedCount } = snapOverlaysToDetectedObjects(overlays, [
    {
      id: "d1",
      kind: "clock_dial",
      label: "station clock",
      confidence: 0.91,
      box2d: [120, 620, 340, 840],
      xPercent: 62,
      yPercent: 12,
      widthPercent: 22,
      heightPercent: 22,
    },
  ]);
  assert.equal(snappedCount, 1);
  assert.equal(updated[0].xPercent, 62);
  assert.equal(updated[0].yPercent, 12);
});

test("Economical 5-axis QC policy accepts >=80, reviews 60-79, and caps auto-retry at 1 (including baked bubbles)", () => {
  assert.equal(
    evaluateEconomicalQcPolicy({
      verdict: "pass",
      score: 88,
      checkedAt: "",
      summaryAr: "ok",
      issues: [],
    }).status,
    "accept",
  );
  assert.equal(
    evaluateEconomicalQcPolicy({
      verdict: "warn",
      score: 71,
      checkedAt: "",
      summaryAr: "minor",
      issues: [{ category: "landmarks", severity: "low", messageAr: "فرق طفيف" }],
    }).status,
    "review",
  );
  assert.equal(
    evaluateEconomicalQcPolicy(
      {
        verdict: "fail",
        score: 48,
        checkedAt: "",
        summaryAr: "bad grip",
        issues: [{ category: "hands", severity: "high", messageAr: "تشوه يد" }],
        counts: { graspRealistic: false },
      },
      0,
    ).status,
    "auto-retry",
  );
  // Baked speech bubble / Hangul triggers auto-retry even if score was optimistic
  const bakedDecision = evaluateEconomicalQcPolicy(
    {
      verdict: "warn",
      score: 74,
      checkedAt: "",
      summaryAr: "baked text",
      issues: [{ category: "screen", severity: "high", messageAr: "فقاعة مخبوزة" }],
      counts: { bakedForeignTextOrBubble: true },
    },
    0,
  );
  assert.equal(bakedDecision.status, "auto-retry");
  assert.ok(bakedDecision.correctiveHintEn?.includes("ZERO speech bubbles"));

  // Hard cap: second failure must NOT trigger another automatic retry
  assert.equal(
    evaluateEconomicalQcPolicy(
      {
        verdict: "fail",
        score: 48,
        checkedAt: "",
        summaryAr: "bad grip again",
        issues: [{ category: "hands", severity: "high", messageAr: "تشوه يد" }],
      },
      1,
    ).status,
    "review",
  );
});

test("Visual-only character isolation strips inline speech, ignores absent/spoken names, and excludes bubble triggers", () => {
  const project = {
    id: "proj-test",
    title: "تحقيق الساعة الصفرية",
    genre: "غموض وتحقيق",
    artStyle: "مانهوا واقعية داكنة",
    targetLanguage: "ar",
    activeLanguageMode: "ar",
    strictReferenceLock: true,
    storyArc: { title: "القوس", synopsis: "", themes: [], rules: [] },
    styleProfile: {
      id: "st1",
      name: "نوير",
      lineWeight: "حاد",
      shadingModel: "ظلال حادة",
      paletteNotes: "كحلي ورمادي",
      anatomyProportion: "واقعية",
      englishPrompt: "Clean dark-mystery Korean manhwa ink lineart",
    },
    worldFacts: [],
    characters: [
      {
        id: "ch-tariq",
        canonicalName: "طارق",
        aliases: [],
        ageVisual: "شاب",
        role: "محقق",
        silhouette: "طويل القامة",
        hairAndEyes: "شعر أسود فوضوي وعيون رمادية",
        faceDetails: "نظرة حادة",
        heightNote: "180cm",
        primaryGarment: "معطف جملي طويل",
        primaryColorHex: "#c29258",
        referenceVersion: "v1",
        portraitUrl: "/api/media/tariq.png",
        status: "locked",
        visualFixed: { face: "sharp jaw", hair: "black messy", eyes: "gray", heightCm: "180", palette: "#c29258" },
      },
      {
        id: "ch-khalid",
        canonicalName: "خالد",
        aliases: [],
        ageVisual: "ثلاثيني",
        role: "شاهد",
        silhouette: "نحيل",
        hairAndEyes: "شعر بني",
        faceDetails: "",
        heightNote: "175cm",
        primaryGarment: "معطف كحلي داكن",
        primaryColorHex: "#1e293b",
        referenceVersion: "v1",
        portraitUrl: "/api/media/khalid.png",
        status: "locked",
        visualFixed: { face: "oval", hair: "brown", eyes: "dark", heightCm: "175", palette: "#1e293b" },
      },
      {
        id: "ch-yousef",
        canonicalName: "يوسف",
        aliases: [],
        ageVisual: "شاب",
        role: "المفقود",
        silhouette: "متوسط",
        hairAndEyes: "شعر كستنائي",
        faceDetails: "",
        heightNote: "176cm",
        primaryGarment: "سترة جلدية",
        referenceVersion: "v1",
        portraitUrl: "/api/media/yousef.png",
        status: "locked",
        visualFixed: { face: "soft", hair: "chestnut", eyes: "hazel", heightCm: "176", palette: "#5c4033" },
      },
    ],
    outfits: [
      {
        id: "out-tariq",
        characterId: "ch-tariq",
        label: "معطف المحقق الجملي",
        chapterScope: "all",
        frontDesc: "معطف جملي طويل مفتوح فوق قميص داكن",
        backDesc: "",
        accessories: "ساعة يد فضية",
        materialsAndColors: "صوف جملي",
        primaryColorHex: "#c29258",
        status: "locked",
      },
    ],
    environments: [
      {
        id: "env-station",
        name: "محطة القطار 4",
        architectureType: "رصيف قطار ليلي",
        lightingPalette: "إضاءة ليلية باردة",
        fixedLandmarks: "ساعة حائط كبيرة، حاجز زجاجي",
        materials: "خرسانة مبللة",
        referenceUrl: "/api/media/station.png",
        status: "locked",
      },
    ],
    props: [],
    motionRules: [],
    knowledgeLibrary: [],
    modelProfiles: [],
    activeModelProfileId: "",
    discovery: {
      premise: "",
      primaryGenre: "غموض وتحقيق نوير",
      audience: "",
      tone: "بارد ومتوتر",
      chapterGoal: "",
      stakes: "",
      endingHook: "",
    },
    chapters: [],
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  } as unknown as StudioProject;

  // Test script parser separation + character isolation
  const rawScript = `[المشهد 1: محطة القطار 4 — ليل]
[اللوحة 1]
لقطة متوسطة
الوصف البصري: يقف طارق وحده تحت المطر بعد اختفاء يوسف، ويهتف طارق: «هل رأيت يوسف يا خالد؟».
طارق: «أين اختفى؟»`;

  const parsed = parseComicScript(rawScript);
  assert.equal(parsed.panels.length, 1);
  assert.ok(!parsed.panels[0].actionLines.join(" ").includes("هل رأيت"));
  assert.ok(parsed.panels[0].bubbles.some((b) => b.text.includes("هل رأيت يوسف")));

  const scriptPanels = scriptPanelsToStoryboard(
    parsed.panels,
    project.characters,
    project.environments,
    1,
  );
  assert.deepEqual(scriptPanels[0].characterIds, ["ch-tariq"]);
  assert.ok(!scriptPanels[0].exclusions.toLowerCase().includes("speech bubbles"));

  // Auto-binder keeps only visual character (Tariq), drops absent Yousef and pure detail shot characters
  const panels: StoryboardPanel[] = [
    {
      id: "pan-1",
      sceneIndex: 1,
      orderIndex: 1,
      shotType: "لقطة متوسطة",
      cameraAngle: "مستوى العين",
      blockingAxis: "ثابت",
      action: "يقف طارق وحده في محطة القطار 4 بعد اختفاء يوسف طارق: «هل سمعتم شيئًا عن خالد؟»",
      priorState: "",
      resultingState: "",
      lighting: "إضاءة ليلية باردة",
      colorMood: "نوير بارد",
      environmentId: "env-station",
      characterIds: ["ch-tariq", "ch-yousef", "ch-khalid"],
      outfitNotes: "",
      exclusions: "",
      englishVisualPrompt: "",
      imageUrl: null,
      panelFormat: "vertical",
      gutterAfter: "normal",
      seed: 123456,
      modelUsed: "",
      workflowVersion: "v1",
      approvalStatus: "pending",
      bubbles: [
        {
          id: "b1",
          kind: "speech",
          speaker: "طارق",
          text: "خالد لم يحضر بعد!",
          xPercent: 10,
          yPercent: 10,
          widthPercent: 40,
        },
      ],
    },
    {
      id: "pan-2",
      sceneIndex: 1,
      orderIndex: 2,
      shotType: "لقطة تفصيلية قريبة",
      cameraAngle: "زاوية علوية",
      blockingAxis: "ثابت",
      action: "ساعة حائط متوقفة فوق البلاط المبلل في المحطة",
      priorState: "",
      resultingState: "",
      lighting: "باردة",
      colorMood: "نوير",
      environmentId: "env-station",
      characterIds: ["ch-tariq", "ch-khalid"],
      outfitNotes: "",
      exclusions: "",
      englishVisualPrompt: "",
      imageUrl: null,
      panelFormat: "vertical",
      gutterAfter: "normal",
      seed: 123457,
      modelUsed: "",
      workflowVersion: "v1",
      approvalStatus: "pending",
      bubbles: [],
    },
  ];

  const bound = autoBindPanelsToChapterBible(
    project,
    1,
    {
      version: 1,
      objective: "كشف ساعة يوسف المفقود",
      arcFunction: "تحقيق",
      closingHook: "نهاية معلقة",
      allowedReveals: [],
      continuityRequirements: [],
      scenes: [],
      approvalStatus: "pending",
      updatedAt: "2026-01-01",
    },
    panels,
  );
  assert.deepEqual(bound.panels[0].characterIds, ["ch-tariq"]);
  assert.ok(!bound.panels[0].action.includes("هل سمعتم"));
  assert.deepEqual(bound.panels[1].characterIds, []);

  // Compiled prompt converts Arabic outfit/hair into English ASCII cues & omits text bubble tokens
  const compiled = compilePanelPrompt(project, bound.panels[0]);
  const precisionPrompt = compiled.precisionImagePrompt || "";
  assert.ok(precisionPrompt.includes("#c29258"));
  assert.ok(
    precisionPrompt.toLowerCase().includes("camel") &&
      precisionPrompt.toLowerCase().includes("coat"),
  );
  assert.ok(!/speech\s+bubbles?/i.test(precisionPrompt));
  assert.ok(!/hangul/i.test(precisionPrompt));

  // Visual chaining skips baked-bubble failed panel
  const chainedPanels: StoryboardPanel[] = [
    { ...bound.panels[0], id: "p-clean", imageUrl: "/api/media/clean.png" },
    {
      ...bound.panels[0],
      id: "p-baked",
      imageUrl: "/api/media/baked.png",
      qualityAudit: {
        verdict: "fail",
        score: 45,
        checkedAt: "",
        summaryAr: "baked",
        issues: [],
        counts: { bakedForeignTextOrBubble: true },
      },
    },
    { ...bound.panels[0], id: "p-next", imageUrl: null },
  ];
  assert.equal(selectPreviousPanelForChaining(chainedPanels, chainedPanels[2])?.id, "p-clean");
});

test("assignDynamicBubbleStylesForPanel chains same-speaker lines, avoids overlap, and preserves styleLocked", () => {
  const inputBubbles: DialogueBubble[] = [
    {
      id: "b1",
      kind: "narration",
      speaker: "الراوي",
      text: "منتصف الليل في محطة القطار القديمة.",
      xPercent: 10,
      yPercent: 10,
      widthPercent: 40,
      styleLocked: true,
      stylePresetId: "editorial-caption",
    },
    {
      id: "b2",
      kind: "speech",
      speaker: "طارق",
      text: "لحظة واحدة عند الرصيف.",
      xPercent: 10,
      yPercent: 10,
      widthPercent: 40,
    },
    {
      id: "b3",
      kind: "speech",
      speaker: "طارق",
      text: "هذه الساعة تخص يوسف ولم تكن هنا قبل خمس دقائق.",
      xPercent: 10,
      yPercent: 10,
      widthPercent: 40,
    },
    {
      id: "b4",
      kind: "speech",
      speaker: "خالد",
      text: "توقف مكانك!!",
      xPercent: 10,
      yPercent: 10,
      widthPercent: 40,
    },
  ];

  const styled = assignDynamicBubbleStylesForPanel({
    bubbles: inputBubbles,
    action: "يتقدم طارق بحذر تحت المطر",
    colorMood: "نوير وتحقيق مظلم",
    lighting: "إضاءة ليلية باردة",
  });

  // Locked bubble retains user's manual preset
  assert.equal(styled[0].stylePresetId, "editorial-caption");
  assert.equal(styled[0].styleLocked, true);
  // Consecutive same-speaker speech bubbles get visually linked and separated cleanly
  assert.equal(styled[1].linkedToNext, true);
  assert.equal(styled[1].stylePresetId, "linked-sequence");
  assert.ok(styled[1].yPercent < styled[2].yPercent);
  // Exclamation triggers shout impact preset & larger display size
  assert.equal(styled[3].stylePresetId, "impact-burst");
  assert.equal(styled[3].fontSize, "lg");
});
