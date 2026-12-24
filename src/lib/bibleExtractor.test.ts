import assert from "node:assert/strict";
import test from "node:test";
import { createBlankProject } from "../data/seedProject";
import {
  countUnsyncedScriptEntities,
  extractBibleLocallyFromProject,
  mergeExtractedBible,
} from "./bibleExtractor";

test("extractBibleLocallyFromProject extracts characters, environments, outfits & worldFacts from synopsis, outline, and seasonArcs even with empty chapters", () => {
  const project = createBlankProject("تحقيق الساعة الصفرية");
  project.synopsis = {
    ...project.synopsis,
    logline:
      "عندما يختفي شهود قضية حريق قديم كل منتصف ليل داخل محطة الميناء القديم المهجورة، يتسلل المحقق الشاب طارق المنصور والصحفية ليلى الحسن لتفكيك خدعة الساعة الصفرية.",
    premise:
      "يعود المحاسب يوسف وندى للظهور في سجلات المحطة القديمة بينما يراقب المنسق الميداني مازن الدرويش التحرك.",
    endingNote: "تبرئة عامل التحويل المتقاعد سعد العتيبي واعتقال المنسق الميداني مازن الدرويش.",
  };
  project.outline = [
    {
      id: "b1",
      stageLabel: "المرحلة 1",
      summary: "في الرصيف الرابع تختفي آثار الشاهد يوسف ويحذر المحقق خالد رشيد من الاقتراب.",
      turningPoint: "الصحفية ليلى الحسن تكشف صورة أرشيفية قديمة.",
      status: "pending",
    },
  ];
  project.seasonArcs = [
    {
      id: "arc-1",
      arcNumber: 1,
      seasonNumber: 1,
      name: "لغز الرصيف الرابع",
      chapterRange: [1, 12],
      scientificOrWorldRule:
        "قاعدة التحقيق العادل والتوقيت الحقيقي: الساعة متقدمة 11 دقيقة ولا وجود لظواهر خارقة.",
      majorEvents: [
        "اختفاء الشاهد يوسف داخل محطة الميناء القديم.",
        "استجواب عامل التحويل المتقاعد سعد العتيبي في حجرة المرآب.",
      ],
      transitionFromPrev: "بداية الموسم",
      transitionToNext: "الموسم الثاني",
      climaxAndHook: "ضبط الساعة الحقيقية عند 23:49",
      locked: true,
      chapters: [
        {
          id: "cb-1",
          chapterNumber: 1,
          title: "ست دقائق قبل الاختفاء",
          plotBeat:
            "يتجه طارق المنصور إلى البوابة الرابعة بينما تصل أمينة الأرشيف ندى برسالة عاجلة، ويقابلان عامل التحويل المتقاعد ذو الندبة ويعيد ضبط الساعة.",
          worldRuleApplied: "الزرع البصري للأثر المادي قبل كشفه بثلاثة فصول.",
          transitionIn: "افتتاح",
          transitionOut: "يسقط مصباح المحقق خالد رشيد على الرصيف.",
        },
      ],
    },
  ];

  // Unsynced count should immediately detect story-level characters & environments
  const beforeSync = countUnsyncedScriptEntities(project);
  assert.ok(beforeSync.missingCharacters.length >= 4);
  assert.ok(beforeSync.missingEnvironments.length >= 2);

  const payload = extractBibleLocallyFromProject(project);
  const charNames = payload.characters.map((c) => c.canonicalName);
  const envNames = payload.environments.map((e) => e.name);

  assert.ok(charNames.some((n) => n.includes("طارق")));
  assert.ok(charNames.some((n) => n.includes("ليلى")));
  assert.ok(charNames.some((n) => n.includes("سعد")));
  assert.ok(charNames.some((n) => n.includes("خالد")));
  assert.ok(charNames.some((n) => n.includes("مازن")));
  assert.ok(charNames.some((n) => n.includes("ندى")));
  assert.equal(charNames.some((n) => n.includes("ذو الندبة")), false);
  assert.equal(charNames.some((n) => n.includes("ضبط الساعة")), false);
  assert.ok(envNames.some((n) => n.includes("محطة الميناء")));
  assert.ok(envNames.some((n) => n.includes("الرصيف الرابع")));
  assert.ok(envNames.some((n) => n.includes("البوابة الرابعة")));
  assert.ok(payload.worldFacts.some((f) => f.fact.includes("قاعدة التحقيق العادل")));
  assert.equal(payload.outfits.length, payload.characters.length);

  // Merge non-destructively and verify unsynced count clears
  const merged = mergeExtractedBible(project, payload, 1);
  assert.ok(merged.stats.addedCharacters >= 4);
  assert.ok(merged.stats.addedEnvironments >= 2);
  assert.ok(merged.stats.addedFacts >= 1);

  const afterSync = countUnsyncedScriptEntities(merged.project);
  assert.equal(afterSync.missingCharacters.length, 0);
  assert.equal(afterSync.missingEnvironments.length, 0);
});

test("mergeExtractedBible treats knownFromChapter <= 0 as null secret", () => {
  const project = createBlankProject("اختبار المعرفة");
  const { project: next } = mergeExtractedBible(
    project,
    {
      characters: [
        {
          canonicalName: "طارق المنصور",
          role: "البطل",
          knowledgeRules: [
            { secretOrFact: "ساعة المحطة مقدمة 11 دقيقة", knownFromChapter: 0 },
            { secretOrFact: "رسالة يوسف من البوابة الرابعة", knownFromChapter: 1 },
          ],
        },
      ],
      outfits: [],
      environments: [],
      worldFacts: [],
    },
    1,
  );
  assert.equal(next.characters[0]?.knowledgeMatrix[0]?.knownFromChapter, null);
  assert.equal(next.characters[0]?.knowledgeMatrix[1]?.knownFromChapter, 1);
});
