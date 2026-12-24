import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
  applyManhwaInkFilter,
  buildPropSheetPrompt,
  getPropSheetGridSpec,
  splitPropSheetGrid,
} from "../../server/propSheetSplitter";
import { extractSilentCluesFromBeat, normalizePlanScenesWithCausality } from "./arcChapterCausality";
import { computeAnalogClockAngles } from "./clockOverlayMath";
import { parseComicScript } from "./comicScriptEngine";
import {
  buildDefaultPropVisualSpec,
  buildPropsFromRequiredPropsList,
  classifyPropText,
  classifyStoryObjectRole,
  compilePropVisualSpecToEnglish,
  computePropCoreKey,
  deduplicatePropsSemantically,
  hasRichVisualSpec,
  isGenericSharedPropText,
  isNonPortablePropText,
  isStockResultRelevantToProp,
  pruneNonPortableProps,
  reconcileProjectPropsAndLandmarks,
  shouldSendPropImageRef,
  stripExternalStockPropImages,
} from "./propAutoSync";
import type { StudioProject } from "../types/studio";

test("classifyPropText assigns illustrated queries, keywords, and screen templates accurately", () => {
  const watch = classifyPropText("ساعة جيب متوقفة عند 23:49");
  assert.equal(watch.category, "timepiece");
  assert.equal(watch.defaultScreenTemplate, "clock");
  assert.equal(watch.hasSpecificMatch, true);
  assert.ok(watch.illustratedQueryEn.includes("illustration"));
  assert.ok(watch.requiredKeywordsEn.includes("watch"));

  const phone = classifyPropText("شاشة هاتف طارق المضيئة");
  assert.equal(phone.category, "device");
  assert.equal(phone.defaultScreenTemplate, "notification");
  assert.equal(phone.hasSpecificMatch, true);
  assert.equal(phone.propOrigin, "personal");

  const ticket = classifyPropText("تذكرة القطار المخرومة");
  assert.equal(ticket.category, "document");
  assert.equal(ticket.defaultScreenTemplate, "document");

  const unknown = classifyPropText("تميمة نحاسية نادرة منقوشة");
  assert.equal(unknown.hasSpecificMatch, false);
  assert.equal(unknown.photoQueryEn, "");
});

test("isNonPortablePropText and classifyStoryObjectRole separate station clocks/landmarks from personal & floor-found props", () => {
  // Architectural & station clocks MUST be classified as environment_landmark
  assert.equal(classifyStoryObjectRole("الساعة المركزية للمحطة تشير إلى 23:54").role, "environment_landmark");
  assert.equal(
    classifyStoryObjectRole("الساعة المركزية للمحطة مع قفزة غريبة لعقرب الدقائق قبيل 00:00").role,
    "environment_landmark",
  );
  assert.equal(isNonPortablePropText("الساعة المركزية للمحطة تشير إلى 23:54"), true);
  assert.equal(isNonPortablePropText("ساعة الحائط في القاعة"), true);
  assert.equal(isNonPortablePropText("النافذة الزجاجية المغلقة لحجرة التذاكر"), true);
  assert.equal(isNonPortablePropText("أبخرة كثيفة"), true);
  assert.equal(isNonPortablePropText("الثلمة المعدنية في حافة بلاط الرصيف"), true);
  assert.equal(isNonPortablePropText("صوت مكابح قطار لا يُرى"), true);

  // Personal vs Ground-Found portable objects MUST remain valid props with accurate origin
  const droppedWatch = classifyStoryObjectRole("ساعة جيب يوسف الساقطة على البلاط المتشقق", {
    characterNames: ["طارق المنصور", "يوسف"],
  });
  assert.equal(droppedWatch.role, "scene_found_item");
  assert.equal(droppedWatch.propOrigin, "scene-found");
  assert.equal(isNonPortablePropText("ساعة جيب يوسف الساقطة على البلاط المتشقق"), false);

  const phone = classifyStoryObjectRole("هاتف طارق المضيء", { characterNames: ["طارق المنصور"] });
  assert.equal(phone.role, "personal_prop");
  assert.equal(phone.propOrigin, "personal");

  assert.equal(isNonPortablePropText("صورة/نسخة التذكرة المخرومة للبوابة الرابعة"), false);
  assert.equal(isNonPortablePropText("هاتف الشخصية والرسالة النصية الظاهرة على الشاشة"), false);
  assert.equal(isNonPortablePropText("مصباح الإضاءة / الكشاف"), false);
});

test("reconcileProjectPropsAndLandmarks routes station clocks/fixtures to Environment.landmarks and enriches props", () => {
  const mockProject = {
    id: "proj-test",
    title: "لغز الرصيف الرابع",
    characters: [{ id: "char-1", canonicalName: "طارق المنصور", aliases: [] }],
    environments: [
      {
        id: "env-1",
        name: "محطة الميناء القديم المهجورة",
        versionTag: "v1",
        compassLayout: "",
        landmarks: "البوابة الرابعة",
        lightingDefault: "",
        weatherAndTime: "",
        materialsAndPalette: "",
        stateChanges: "",
        referenceUrl: null,
      },
    ],
    props: [
      {
        id: "prop-bad-clock",
        name: "الساعة المركزية للمحطة تشير إلى 23:54",
        category: "timepiece",
        description: "",
        englishDesc: "",
        referenceUrl: null,
        sourceKind: "manual",
      },
      {
        id: "prop-good-watch",
        name: "ساعة جيب ساقطة على البلاط",
        category: "timepiece",
        description: "",
        englishDesc: "brass pocket watch",
        referenceUrl: null,
        sourceKind: "manual",
      },
    ],
    chapters: [
      {
        id: "ch-1",
        number: 1,
        title: "ست دقائق",
        plan: {
          objective: "",
          arcFunction: "",
          closingHook: "",
          approvalStatus: "draft",
          allowedReveals: [],
          continuityRequirements: [],
          scenes: [
            {
              id: "sc-1",
              title: "الركض",
              locationName: "محطة الميناء القديم المهجورة",
              timeOfDay: "ليل",
              charactersInScene: [],
              conflict: "",
              outcomeShift: "",
              requiredProps: [
                "الساعة المركزية للمحطة مع قفزة غريبة لعقرب الدقائق قبيل 00:00",
                "هاتف طارق والرسالة النصية",
                "تذكرة مخرومة ملقاة على الأرض",
              ],
            },
          ],
        },
        panels: [],
      },
    ],
  } as unknown as StudioProject;

  const firstRun = reconcileProjectPropsAndLandmarks(mockProject);
  assert.equal(firstRun.changed, true);
  assert.equal(firstRun.removedPropsCount, 1);
  assert.equal(firstRun.routedLandmarks.length, 2);
  assert.ok(firstRun.project.environments[0].landmarks.includes("الساعة المركزية للمحطة"));
  assert.deepEqual(firstRun.project.chapters[0].plan.scenes[0].requiredProps, [
    "هاتف طارق والرسالة النصية",
    "تذكرة مخرومة ملقاة على الأرض",
  ]);
  assert.equal(firstRun.project.props?.length, 1);
  assert.equal(firstRun.project.props?.[0].propOrigin, "scene-found");

  // Idempotent on second pass (no duplicate landmarks)
  const secondRun = reconcileProjectPropsAndLandmarks(firstRun.project);
  assert.equal(secondRun.changed, false);
});

test("buildPropsFromRequiredPropsList deduplicates, preserves images, and strips non-portable entries", () => {
  const existing = [
    {
      id: "prop-existing",
      name: "ساعة جيب",
      category: "timepiece" as const,
      description: "ساعة قديمة",
      englishDesc: "brass pocket watch",
      referenceUrl: "/api/media/existing.jpg",
      defaultScreenTemplate: "clock" as const,
    },
  ];
  const res = buildPropsFromRequiredPropsList(
    existing,
    [
      "ساعة جيب",
      "تذكرة قطار مخرومة",
      "مفتاح قديم",
      "النافذة الزجاجية المغلقة لحجرة التذاكر",
      "أبخرة كثيفة",
    ],
    1,
  );
  assert.equal(res.added.length, 2);
  assert.equal(res.rejectedNonPortable.length, 2);
  assert.equal(res.nextProps.length, 3);
  assert.equal(res.nextProps[0].referenceUrl, "/api/media/existing.jpg");
});

test("pruneNonPortableProps cleans invalid auto items while preserving custom user uploads", () => {
  const res = pruneNonPortableProps([
    {
      id: "p1",
      name: "النافذة الزجاجية المغلقة لحجرة التذاكر",
      category: "other",
      description: "",
      englishDesc: "",
      referenceUrl: null,
      sourceKind: "manual",
    },
    {
      id: "p2",
      name: "نافذة مخصصة مرسومة",
      category: "other",
      description: "",
      englishDesc: "",
      referenceUrl: "/api/media/custom.png",
      sourceKind: "upload",
    },
    {
      id: "p3",
      name: "ساعة الجيب",
      category: "timepiece",
      description: "",
      englishDesc: "brass pocket watch",
      referenceUrl: null,
      sourceKind: "manual",
    },
  ]);
  assert.equal(res.removed.length, 1);
  assert.equal(res.cleaned.length, 2);
});

test("isStockResultRelevantToProp rejects storefront/architecture photos and accepts matching object illustrations", () => {
  assert.equal(isStockResultRelevantToProp("Old Vintage Storefront Shop Building", ["watch"]), false);
  assert.equal(isStockResultRelevantToProp("Foggy Railway Station Platform", ["ticket"]), false);
  assert.equal(isStockResultRelevantToProp("Antique Brass Pocket Watch engraving", ["watch", "pocket"]), true);
  assert.equal(isStockResultRelevantToProp("Generic Sunset Landscape", ["watch", "pocket"]), false);
});

test("normalizePlanScenesWithCausality and extractSilentCluesFromBeat strip fixtures and extract planted cues", () => {
  const normalized = normalizePlanScenesWithCausality([
    {
      title: "الركض",
      locationName: "محطة الميناء القديم",
      timeOfDay: "ليل",
      clockTime: "23:54",
      entryTransition: "يدلف عبر البوابة الجانبية",
      requiredProps: ["النافذة الزجاجية المغلقة لحجرة التذاكر", "تذكرة مخرومة للبوابة الرابعة", "أبخرة كثيفة"],
      conflict: "سباق الوقت",
      outcomeShift: "وصول للرصيف",
    },
  ]);
  assert.deepEqual(normalized[0].requiredProps, ["تذكرة مخرومة للبوابة الرابعة"]);
  const clues = extractSilentCluesFromBeat("ثلمة معدنية في حافة بلاط الرصيف وقفزة غريبة لعقرب الدقائق");
  assert.equal(clues.length, 2);
});

test("parseComicScript parses Cold-Open + numbered timed visual beats accurately", () => {
  const script = `الفصل الأول — الخطاف الافتتاحي.
النبضة 1 (الساعة 23:54): يدلف طارق عبر البوابة الجانبية راكضًا.
النبضة 2: يرفع بيده اليمنى هاتفه المضيء وباليسرى التذكرة المخرومة.
النبضة 3 (المشهد الثاني - 23:58): يقف أمام الحاجز الزجاجي بينما تُزرع ثلمة معدنية في البلاط بالخلفية.`;
  const parsed = parseComicScript(script);
  assert.equal(parsed.panels.length, 3);
  assert.equal(parsed.panels[0].title, "النبضة 1 (الساعة 23:54)");
  assert.equal(parsed.panels[2].sceneIndex, 2);
});

test("getPropSheetGridSpec picks optimal compact grids for 1..6 props", () => {
  assert.equal(getPropSheetGridSpec(1).label, "1x1");
  assert.equal(getPropSheetGridSpec(2).label, "2x1");
  assert.equal(getPropSheetGridSpec(4).label, "2x2");
  assert.equal(getPropSheetGridSpec(6).label, "3x2");
});

test("splitPropSheetGrid crops a 2x2 white-background sheet into 4 standalone JPEGs", async () => {
  // Build a crisp synthetic 600x600 2x2 prop sheet SVG via sharp
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
    <rect width="600" height="600" fill="#ffffff"/>
    <circle cx="150" cy="150" r="65" fill="#1e293b"/>
    <rect x="390" y="90" width="110" height="120" rx="12" fill="#b45309"/>
    <polygon points="150,380 220,510 80,510" fill="#0f766e"/>
    <rect x="380" y="400" width="140" height="90" rx="8" fill="#7c2d12"/>
  </svg>`;
  const sheetBuf = await sharp(Buffer.from(svg)).png().toBuffer();
  const { crops, grid } = await splitPropSheetGrid(sheetBuf, 4);
  assert.equal(grid.label, "2x2");
  assert.equal(crops.length, 4);
  for (const crop of crops) {
    const meta = await sharp(crop).metadata();
    assert.ok((meta.width || 0) >= 80 && (meta.height || 0) >= 80);
  }
});

test("applyManhwaInkFilter returns a valid stylized JPEG buffer", async () => {
  const sample = await sharp({
    create: { width: 200, height: 200, channels: 3, background: { r: 120, g: 140, b: 170 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 80, height: 80, channels: 3, background: { r: 240, g: 220, b: 190 } },
        })
          .png()
          .toBuffer(),
        left: 60,
        top: 60,
      },
    ])
    .jpeg()
    .toBuffer();

  const out = await applyManhwaInkFilter(sample);
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, "jpeg");
  assert.ok(out.length > 500);
});

test("shouldSendPropImageRef respects reference slot budgets", () => {
  assert.equal(shouldSendPropImageRef({ shotType: "wide", action: "walking" }, 2, 4), true);
  assert.equal(shouldSendPropImageRef({ shotType: "wide", action: "walking" }, 5, 4), false);
  assert.equal(shouldSendPropImageRef({ shotType: "ECU", action: "pocket watch clue" }, 4, 4), true);
});

test("stripExternalStockPropImages clears wikimedia/openverse photos and keeps prop-sheet/upload art", () => {
  const { cleaned, clearedCount } = stripExternalStockPropImages([
    {
      id: "p1",
      name: "هاتف ذكي",
      category: "device",
      description: "",
      englishDesc: "",
      referenceUrl: "/api/media/wiki.png",
      sourceKind: "wikimedia",
      licenseName: "CC BY 4.0",
    },
    {
      id: "p2",
      name: "تذكرة",
      category: "document",
      description: "",
      englishDesc: "",
      referenceUrl: "/api/media/sheet-crop.jpg",
      sourceKind: "prop-sheet",
      licenseName: "Project Art Style",
    },
  ]);
  assert.equal(clearedCount, 1);
  assert.equal(cleaned[0].referenceUrl, null);
  assert.equal(cleaned[0].sourceKind, "manual");
  assert.equal(cleaned[1].referenceUrl, "/api/media/sheet-crop.jpg");
});

test("computeAnalogClockAngles computes exact hour, minute, and second degrees", () => {
  const midnight = computeAnalogClockAngles("00:00");
  assert.equal(midnight.hourDeg, 0);
  assert.equal(midnight.minuteDeg, 0);
  assert.equal(midnight.hasSeconds, false);
  assert.equal(midnight.formattedTime, "00:00");

  const quarterPast = computeAnalogClockAngles("03:15");
  assert.equal(quarterPast.minuteDeg, 90);
  assert.equal(quarterPast.hourDeg, 97.5);

  const stopped = computeAnalogClockAngles("23:49");
  assert.equal(stopped.minuteDeg, 294);
  assert.equal(stopped.hourDeg, 354.5);

  const withSeconds = computeAnalogClockAngles("12:30:45");
  assert.equal(withSeconds.hasSeconds, true);
  assert.equal(withSeconds.secondDeg, 270);
  assert.equal(withSeconds.minuteDeg, 184.5);
  assert.equal(withSeconds.formattedTime, "12:30:45");
});

test("computePropCoreKey and deduplicatePropsSemantically merge duplicate tickets while keeping distinct keys separate", () => {
  assert.equal(
    computePropCoreKey("صورة/نسخة التذكرة المخرومة"),
    computePropCoreKey("نسخة التذكرة المخرومة للبوابة الرابعة"),
  );
  assert.notEqual(
    computePropCoreKey("مفتاح برونزي قديم"),
    computePropCoreKey("مفتاح خزنة رقمي"),
  );

  const dedup = deduplicatePropsSemantically([
    {
      id: "t1",
      name: "صورة/نسخة التذكرة المخرومة",
      category: "document",
      description: "تذكرة قصيرة",
      englishDesc: "punched ticket",
      referenceUrl: null,
      linkedCharacterIds: ["c1"],
      sourceKind: "manual",
    },
    {
      id: "t2",
      name: "نسخة التذكرة المخرومة للبوابة الرابعة",
      category: "document",
      description: "تذكرة ورقية مخرومة للبوابة الرابعة في محطة الميناء القديم",
      englishDesc: "weathered punched paper train ticket for gate four",
      referenceUrl: "/api/media/ticket-sheet.jpg",
      linkedCharacterIds: ["c2"],
      sourceKind: "prop-sheet",
    },
    {
      id: "k1",
      name: "مفتاح برونزي قديم",
      category: "evidence",
      description: "",
      englishDesc: "old bronze key",
      referenceUrl: null,
      sourceKind: "manual",
    },
    {
      id: "k2",
      name: "مفتاح خزنة رقمي",
      category: "device",
      description: "",
      englishDesc: "digital safe key",
      referenceUrl: null,
      sourceKind: "manual",
    },
  ]);

  assert.equal(dedup.mergedCount, 1);
  assert.equal(dedup.deduped.length, 3);
  const ticket = dedup.deduped[0];
  assert.equal(ticket.referenceUrl, "/api/media/ticket-sheet.jpg");
  assert.deepEqual(ticket.linkedCharacterIds?.sort(), ["c1", "c2"]);
});

test("isGenericSharedPropText skips unmarked everyday items while keeping distinctive hero clues", () => {
  assert.equal(isGenericSharedPropText("قلم عادي"), true);
  assert.equal(isGenericSharedPropText("كوب ماء"), true);
  assert.equal(isGenericSharedPropText("ورقة بيضاء"), true);
  assert.equal(isGenericSharedPropText("كرسي"), true);
  assert.equal(isGenericSharedPropText("هاتف عادي مشترك"), true);

  assert.equal(isGenericSharedPropText("تذكرة مخرومة للبوابة الرابعة"), false);
  assert.equal(isGenericSharedPropText("ساعة الجيب المتوقفة"), false);
  assert.equal(isGenericSharedPropText("هاتف الشخصية والرسالة النصية الظاهرة"), false);
  assert.equal(isGenericSharedPropText("مفتاح برونزي قديم"), false);
  assert.equal(isGenericSharedPropText("قلم حبر مختوم بدليل سري"), false);
});

test("buildDefaultPropVisualSpec and compilePropVisualSpecToEnglish enforce blank watch dials without hands", () => {
  const watchSpec = buildDefaultPropVisualSpec({
    name: "ساعة الجيب المتوقفة",
    category: "timepiece",
    propOrigin: "personal",
    defaultScreenTemplate: "clock",
    englishDesc: "vintage brass pocket watch",
    description: "",
  });
  assert.equal(hasRichVisualSpec({ visualSpec: watchSpec }), true);
  const compiled = compilePropVisualSpecToEnglish(
    {
      name: "ساعة الجيب المتوقفة",
      category: "timepiece",
      defaultScreenTemplate: "clock",
      englishDesc: "vintage brass pocket watch",
    },
    watchSpec,
  );
  assert.match(compiled, /NO hands/i);
  assert.match(compiled, /NO numbers/i);
  assert.match(compiled, /composited accurately in code/i);
});

test("buildPropSheetPrompt injects detailed visual specs, excludes shared-generic props, and forbids clock hands", () => {
  const mockProject = {
    id: "p1",
    title: "اختبار",
    styleProfile: {
      lineworkAndTone: "clean ink manhwa",
      colorPaletteDesc: "slate and brass",
    },
  } as unknown as StudioProject;

  const watchSpec = buildDefaultPropVisualSpec({
    name: "ساعة الجيب",
    category: "timepiece",
    propOrigin: "personal",
    defaultScreenTemplate: "clock",
    englishDesc: "antique brass pocket watch",
    description: "",
  });

  const sheet = buildPropSheetPrompt(mockProject, [
    {
      id: "hero-watch",
      name: "ساعة الجيب",
      category: "timepiece",
      importance: "hero",
      description: "",
      englishDesc: "antique brass pocket watch",
      visualSpec: watchSpec,
      referenceUrl: null,
      defaultScreenTemplate: "clock",
    },
    {
      id: "generic-cup",
      name: "كوب ماء",
      category: "other",
      importance: "shared-generic",
      description: "",
      englishDesc: "ordinary glass cup of water",
      referenceUrl: null,
    },
  ]);

  assert.equal(sheet.grid.label, "1x1");
  assert.match(sheet.prompt, /antique brass pocket watch/i);
  assert.match(sheet.prompt, /NO hands, NO numbers/i);
  assert.doesNotMatch(sheet.prompt, /ordinary glass cup/i);
  assert.match(sheet.negativePrompt, /clock hands/i);
});

test("reconcileProjectPropsAndLandmarks merges duplicates, populates default visualSpec, and is idempotent", () => {
  const project = {
    id: "proj-dedup",
    title: "تحقيق الساعة الصفرية",
    characters: [],
    environments: [],
    chapters: [],
    props: [
      {
        id: "a",
        name: "صورة/نسخة التذكرة المخرومة",
        category: "document",
        description: "",
        englishDesc: "punched ticket",
        referenceUrl: null,
        sourceKind: "manual",
      },
      {
        id: "b",
        name: "نسخة التذكرة المخرومة للبوابة الرابعة",
        category: "document",
        description: "نسخة مخرومة للبوابة الرابعة",
        englishDesc: "punched ticket gate four",
        referenceUrl: null,
        sourceKind: "manual",
      },
      {
        id: "c",
        name: "كوب ماء",
        category: "other",
        description: "",
        englishDesc: "water cup",
        referenceUrl: null,
        sourceKind: "manual",
      },
    ],
  } as unknown as StudioProject;

  const first = reconcileProjectPropsAndLandmarks(project);
  assert.equal(first.changed, true);
  assert.equal(first.mergedDuplicatesCount, 1);
  assert.equal(first.genericSkippedCount, 1);
  assert.equal(first.project.props?.length, 2);
  assert.equal(first.project.props?.[0].importance, "hero");
  assert.equal(first.project.props?.[1].importance, "shared-generic");
  assert.equal(hasRichVisualSpec(first.project.props![0]), true);

  const second = reconcileProjectPropsAndLandmarks(first.project);
  assert.equal(second.changed, false);
});


