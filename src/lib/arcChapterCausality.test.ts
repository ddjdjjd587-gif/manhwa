import assert from "node:assert/strict";
import { test } from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  normalizePlanScenesWithCausality,
  resolveChapterArcContext,
  validateChapterPlanAgainstArc,
} from "./arcChapterCausality";
import { parseComicScript } from "./comicScriptEngine";
import { compilePanelPrompt, runLocalContinuityAudit } from "./promptCompiler";

function buildArcFixtureProject() {
  const seed = createSeedProject();
  const ch1 = seed.chapters[0];
  return {
    ...seed,
    seasonArcs: [
      {
        id: "arc-1",
        arcNumber: 1,
        name: "لغز الرصيف الرابع",
        chapterRange: [1, 12] as [number, number],
        scientificOrWorldRule:
          "قاعدة التحقيق العادل والتوقيت الحقيقي: لا وجود لأي ظواهر خارقة أو سحر في عالم القصة؛ كل لغز يخضع لقوانين الملاحظة المادية.",
        majorEvents: ["وصول رسالة هاتفية مشفرة عند منتصف الليل"],
        climaxAndHook: "كشف آلية الساعة المزيفة",
        transitionFromPrev: "بداية الموسم",
        transitionToNext: "الموسم الثاني",
        chapters: [
          {
            id: "beat-1",
            chapterNumber: 1,
            title: "المحطة المطفأة عند منتصف الليل",
            plotBeat:
              "يصل طارق بالسيارة إلى المحطة بعد استلام رسالة هاتفية مجهولة مرفقة بصورة تذكرة مخرومة فيشاهد اختفاء يوسف.",
            worldRuleApplied: "التزام بالتوقيت الحقيقي والسببية المادية",
            transitionIn: "صوت إشعار الهاتف والقيادة ليلاً نحو المحطة",
            transitionOut: "تتوقف ساعة الجيب عند 23:49 ويسمع طرق حديدي",
          },
          {
            id: "beat-2",
            chapterNumber: 2,
            title: "خيط الحبر السري",
            plotBeat: "فحص سجل الشحن في الأرشيف البلدي.",
            worldRuleApplied: "فحص كيميائي بسيط",
            transitionIn: "من الرصيف الرابع إلى الأرشيف",
            transitionOut: "تظهر علامة مفقودة",
          },
        ],
      },
    ],
    chapters: [
      {
        ...ch1,
        number: 1,
        arcName: "لغز الرصيف الرابع",
      },
    ],
  };
}

test("resolveChapterArcContext binds StoryArc rule, ChapterPlanBeat, implied props, and arrival flag", () => {
  const project = buildArcFixtureProject();
  const ctx = resolveChapterArcContext(project, project.chapters[0]);

  assert.equal(ctx.arcName, "لغز الرصيف الرابع");
  assert.match(ctx.scientificOrWorldRule, /لا وجود لأي ظواهر خارقة/);
  assert.equal(ctx.chapterBeat?.title, "المحطة المطفأة عند منتصف الليل");
  assert.match(ctx.nextChapterBeatTitle || "", /خيط الحبر السري/);
  assert.equal(ctx.expectsArrivalCue, true);
  assert.ok(ctx.expectedPropsFromBeat.some((p) => /هاتف/.test(p)));
  assert.ok(ctx.expectedPropsFromBeat.some((p) => /تذكرة/.test(p)));
});

test("validateChapterPlanAgainstArc detects missing props, missing clockTime, backwards jumps, and no-magic breaks while allowing midnight wrap", () => {
  const project = buildArcFixtureProject();
  const ch = project.chapters[0];

  const brokenReport = validateChapterPlanAgainstArc(project, ch, {
    ...ch.plan,
    scenes: [
      {
        id: "sc-1",
        title: "لقاء في الرصيف",
        locationName: "الرصيف الرابع",
        timeOfDay: "ليل",
        clockTime: "00:15",
        charactersInScene: ["طارق"],
        conflict: "يدخل بقدرة سحر غامضة دون توضيح كيف وصل",
        outcomeShift: "يكتشف الممر",
      },
      {
        id: "sc-2",
        title: "ارتداد زمني",
        locationName: "مكتب التذاكر",
        timeOfDay: "ليل",
        clockTime: "00:05",
        charactersInScene: ["طارق"],
        conflict: "فحص السجل",
        outcomeShift: "نهاية",
      },
    ],
  });

  assert.equal(brokenReport.isAligned, false);
  assert.ok(brokenReport.missingBeatProps.length >= 2);
  assert.ok(brokenReport.issues.some((i) => i.id === "plan-missing-beat-props"));
  assert.ok(brokenReport.issues.some((i) => i.id === "plan-clock-backwards-sc-2"));
  assert.ok(brokenReport.issues.some((i) => i.id === "plan-missing-entry-sc-1"));
  assert.ok(brokenReport.issues.some((i) => i.id === "plan-arc-rule-magic"));

  const cleanScenes = normalizePlanScenesWithCausality(
    [
      {
        id: "sc-ok-1",
        title: "وصول بالسيارة وإشعار الهاتف",
        locationName: "بوابة المحطة",
        timeOfDay: "ليل",
        clockTime: "23:54",
        entryTransition: "يوقف طارق سيارته في الزقاق ويمشي تحت المطر",
        requiredProps: ["هاتف مضيء يعرض الرسالة النصية", "صورة التذكرة المخرومة"],
        causalLink: "الرسالة المجهولة تقوده للمحطة",
        charactersInScene: ["طارق"],
        conflict: "اختراق البوابة المغلقة",
        outcomeShift: "دخول الرصيف",
        panelBudget: 6,
      },
      {
        id: "sc-ok-2",
        title: "منتصف الليل على الرصيف",
        locationName: "الرصيف الرابع",
        timeOfDay: "منتصف الليل",
        clockTime: "00:02",
        entryTransition: "ينزل عبر الدرج المعدني للرصيف الرابع",
        requiredProps: ["ساعة الجيب المتوقفة"],
        causalLink: "تتبع آثار الخطوات المبللة",
        charactersInScene: ["طارق"],
        conflict: "مواجهة الظل",
        outcomeShift: "سماع الطرق الحديدي",
        panelBudget: 7,
      },
    ],
    resolveChapterArcContext(project, ch),
  );

  const validReport = validateChapterPlanAgainstArc(project, ch, {
    ...ch.plan,
    scenes: cleanScenes,
  });
  assert.equal(validReport.isAligned, true);
  assert.equal(validReport.issues.length, 0);
});

test("compilePanelPrompt injects scene clockTime, entryTransition, and translated requiredProps early into compactImagePrompt & structuredText", () => {
  const project = buildArcFixtureProject();
  const baseChapter = project.chapters[0];
  const chapter = {
    ...baseChapter,
    plan: {
      ...baseChapter.plan,
      scenes: [
        {
          id: "sc-1",
          title: "استلام الرسالة عند البوابة",
          locationName: project.environments[0]?.name || "المحطة",
          timeOfDay: "ليل",
          clockTime: "23:54",
          entryTransition: "يقود طارق سيارته ويتسلل نحو بوابة المحطة",
          requiredProps: ["رسالة هاتفية مضيئة", "تذكرة مخرومة"],
          causalLink: "الإشعار يستدعيه للمحطة",
          charactersInScene: [project.characters[0]?.canonicalName || "طارق"],
          conflict: "فتح البوابة",
          outcomeShift: "رصد الضوء الداخلي",
          panelBudget: 6,
        },
      ],
    },
    panels: [
      {
        ...baseChapter.panels[0],
        orderIndex: 1,
        sceneIndex: 1,
        action: "طارق يقف متوتراً أمام البوابة الحديدية",
      },
    ],
  };

  const compiled = compilePanelPrompt(project, chapter.panels[0], chapter);
  assert.match(compiled.structuredText, /Scene Clock: 23:54/);
  assert.match(compiled.structuredText, /ENTRY_TRANSITION:.*driving.*car/i);
  assert.match(compiled.structuredText, /Required Scene Props:.*smartphone/i);
  assert.match(compiled.compactImagePrompt, /Visible Props:.*smartphone.*ticket/i);
  assert.match(compiled.compactImagePrompt, /Arrival\/Entry:.*driving.*car/i);
  assert.match(compiled.compactImagePrompt, /Clock Time: 23:54/);
});

test("runLocalContinuityAudit reports missing scene props and arc magic violations in draft", () => {
  const project = buildArcFixtureProject();
  const baseChapter = project.chapters[0];
  const chapter = {
    ...baseChapter,
    plan: {
      ...baseChapter.plan,
      scenes: [
        {
          id: "sc-audit-1",
          title: "مشهد المكتب",
          locationName: "حجرة التذاكر",
          timeOfDay: "ليل",
          clockTime: "23:55",
          entryTransition: "يدلف عبر الممر الحديدي",
          requiredProps: ["هاتف مضيء بالرسالة", "تذكرة مخرومة"],
          charactersInScene: ["طارق"],
          conflict: "البحث عن يوسف",
          outcomeShift: "اختفاء غامض",
        },
      ],
    },
    panels: [],
  };

  const issues = runLocalContinuityAudit(
    project,
    chapter,
    "وقف طارق وسط الغرفة المظلمة وفسّر الاختفاء بأنه سحر غامض دون أن يفعل شيئًا.",
  );

  assert.ok(issues.some((i) => i.id.startsWith("loc-arc-nomagic-")));
  assert.ok(issues.some((i) => i.category === "غرض مرئي مفقود من المسودة"));
});

test("validateChapterPlanAgainstArc supports flashbacks, future visions, and parallel POV cuts without false clock-backwards errors", () => {
  const project = buildArcFixtureProject();
  project.characters[0] = {
    ...project.characters[0],
    currentInjuries: "ندبة حديثة على الجبهة",
  };
  const ch = project.chapters[0];
  const ctx = resolveChapterArcContext(project, ch);

  const normalizedScenes = normalizePlanScenesWithCausality(
    [
      {
        id: "sc-present-1",
        title: "وصول طارق إلى المحطة",
        locationName: "بوابة المحطة",
        timeOfDay: "ليل",
        clockTime: "23:54",
        timelineMode: "present",
        entryTransition: "يقود طارق سيارته ويدلف عبر البوابة الجانبية",
        requiredProps: ["هاتف مضيء يعرض الرسالة النصية", "صورة التذكرة المخرومة"],
        charactersInScene: [project.characters[0].canonicalName],
        conflict: "سباق الزمن",
        outcomeShift: "رؤية ساعة الجيب",
      },
      {
        id: "sc-flashback-2",
        title: "ذكرى حريق الأرشيف قبل 5 سنوات",
        locationName: "أرشيف المحطة",
        timeOfDay: "مساء",
        clockTime: "18:10",
        timelineMode: "flashback",
        timelineLabel: "قبل 5 سنوات",
        temporalStateDelta: "طارق أصغر بخمس سنوات، بلا ندبة الجبهة، معطف قصير",
        causalLink: "رؤية الساعة تثير استرجاع الحادثة القديمة",
        charactersInScene: [project.characters[0].canonicalName],
        conflict: "محاولة إنقاذ الدفتر",
        outcomeShift: "فهم أصل الساعة",
      },
      {
        id: "sc-parallel-3",
        title: "بالتوازي في غرفة المراقبة",
        locationName: "برج الإشارة",
        timeOfDay: "ليل",
        clockTime: "23:54",
        timelineMode: "parallel",
        timelineLabel: "بالتوازي · مسار يوسف",
        causalLink: "القطع المتزامن إلى ما يفعله الشاهد في اللحظة نفسها",
        charactersInScene: ["يوسف"],
        conflict: "قفل الصندوق المعدني",
        outcomeShift: "انقطاع البخار",
      },
      {
        id: "sc-present-4",
        title: "العودة للحاضر على الرصيف",
        locationName: "الرصيف الرابع",
        timeOfDay: "منتصف الليل",
        clockTime: "00:02",
        timelineMode: "present",
        entryTransition: "يركض طارق عبر الممر الحديدي نحو الرصيف",
        requiredProps: ["ساعة الجيب المتوقفة"],
        charactersInScene: [project.characters[0].canonicalName],
        conflict: "التقاط الساعة",
        outcomeShift: "مواجهة الظل",
      },
    ],
    ctx,
  );

  const okReport = validateChapterPlanAgainstArc(project, ch, {
    ...ch.plan,
    scenes: normalizedScenes,
  });
  assert.equal(okReport.isAligned, true);
  assert.equal(
    okReport.issues.some((i) => i.category === "ارتداد زمني بين المشاهد"),
    false,
  );
  assert.equal(
    okReport.issues.some((i) => i.id.startsWith("plan-missing-temporal-delta-")),
    false,
  );

  // Removing temporalStateDelta from the flashback scene containing injured hero triggers warning
  const missingDeltaReport = validateChapterPlanAgainstArc(project, ch, {
    ...ch.plan,
    scenes: normalizedScenes.map((s) =>
      s.id === "sc-flashback-2" ? { ...s, temporalStateDelta: undefined } : s,
    ),
  });
  assert.ok(missingDeltaReport.issues.some((i) => i.id === "plan-missing-temporal-delta-sc-flashback-2"));
});

test("compilePanelPrompt injects flashback warm sepia directives, temporal delta, and resets present lighting inheritance", () => {
  const project = buildArcFixtureProject();
  const baseChapter = project.chapters[0];
  const chapter = {
    ...baseChapter,
    plan: {
      ...baseChapter.plan,
      scenes: [
        {
          id: "sc-now",
          title: "الحاضر",
          locationName: "المحطة",
          timeOfDay: "ليل",
          clockTime: "23:54",
          timelineMode: "present" as const,
          charactersInScene: [project.characters[0].canonicalName],
          conflict: "تحقيق",
          outcomeShift: "ذكرى",
        },
        {
          id: "sc-past",
          title: "فلاش باك قبل 5 سنوات",
          locationName: "الأرشيف",
          timeOfDay: "غروب",
          clockTime: "18:00",
          timelineMode: "flashback" as const,
          timelineLabel: "قبل 5 سنوات",
          temporalStateDelta: "younger hero without forehead scar",
          charactersInScene: [project.characters[0].canonicalName],
          conflict: "حريق الأرشيف",
          outcomeShift: "خسارة المفتاح",
        },
      ],
    },
    panels: [
      {
        ...baseChapter.panels[0],
        id: "p1",
        orderIndex: 1,
        sceneIndex: 1,
        lighting: "إضاءة ليلية زرقاء باردة",
        colorMood: "كحلي بارد",
      },
      {
        ...baseChapter.panels[0],
        id: "p2",
        orderIndex: 2,
        sceneIndex: 2,
        lighting: "إضاءة ذاكرة دافئة",
        colorMood: "عنبر دافئ",
        action: "ينحني البطل وسط الدخان قبل 5 سنوات",
      },
    ],
  };

  const compiledFlashback = compilePanelPrompt(project, chapter.panels[1], chapter);
  assert.match(compiledFlashback.structuredText, /TIMELINE_MODE \(FLASHBACK \/ MEMORY/);
  assert.match(compiledFlashback.structuredText, /TEMPORAL_STATE_DELTA.*younger hero without forehead scar/i);
  assert.match(compiledFlashback.structuredText, /Timeline Cut from Panel 1 -> FLASHBACK/);
  assert.match(compiledFlashback.compactImagePrompt, /Flashback Memory Visuals: warm sepia amber/i);
});

test("runLocalContinuityAudit allows intentional planned flashbacks without clock-backwards error and parseComicScript detects timeline beat tags", () => {
  const project = buildArcFixtureProject();
  const baseChapter = project.chapters[0];
  const chapter = {
    ...baseChapter,
    plan: {
      ...baseChapter.plan,
      scenes: [
        {
          id: "sc-1",
          title: "بداية الحاضر",
          locationName: "المحطة",
          timeOfDay: "ليل",
          clockTime: "23:54",
          timelineMode: "present" as const,
          entryTransition: "يدلف عبر البوابة",
          requiredProps: ["هاتف مضيء"],
          charactersInScene: ["طارق"],
          conflict: "تحقيق",
          outcomeShift: "ذكرى",
        },
        {
          id: "sc-2",
          title: "فلاش باك - قبل 5 سنوات",
          locationName: "الأرشيف",
          timeOfDay: "نهار",
          clockTime: "14:20",
          timelineMode: "flashback" as const,
          timelineLabel: "قبل 5 سنوات",
          temporalStateDelta: "طارق أصغر وبلا ندبة",
          charactersInScene: ["طارق"],
          conflict: "الحريق",
          outcomeShift: "الدليل",
        },
      ],
    },
    panels: [],
  };

  const issues = runLocalContinuityAudit(
    project,
    chapter,
    "النبضة 1 (الساعة 23:54): رفع طارق هاتفه المضيء.\nالنبضة 2 (المشهد الثاني - فلاش باك - قبل 5 سنوات): تذكر طارق يوم الحريق القديم.",
  );
  assert.equal(issues.some((i) => i.id.startsWith("loc-scene-clock-back-")), false);
  assert.equal(issues.some((i) => i.id.startsWith("loc-flashback-")), false);

  const parsed = parseComicScript(
    "النبضة 1 (الساعة 23:54): يدلف طارق البوابة.\nالنبضة 2 (فلاش باك - قبل 5 سنوات): طارق شاب يحمل الدفتر.\nالنبضة 3 (مسار موازٍ - ليلى): ليلى تراقب الشاشة في الغرفة المجاورة.",
  );
  assert.equal(parsed.panels.length, 3);
  assert.equal(parsed.panels[1].timelineMode, "flashback");
  assert.equal(parsed.panels[1].timelineLabel, "فلاش باك - قبل 5 سنوات");
  assert.equal(parsed.panels[2].timelineMode, "parallel");
});
