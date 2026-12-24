import assert from "node:assert/strict";
import test from "node:test";
import type { ContentGuardrails, DiscoveryAnswers, StoryArc } from "../types/studio";
import {
  applyIsolatedArcEditAndReconcile,
  applyIsolatedChapterEditAndReconcile,
  ensureArcsHaveChapterBeats,
  recommendMarketSizing,
} from "./seasonPlanner";

const baseDiscovery: DiscoveryAnswers = {
  format: "ويب تون عمودي",
  primaryGenre: "أكشن وفانتازيا داكنة",
  secondaryGenres: "بقاء",
  audience: "شباب 15+",
  rating: "PG-13",
  tone: "حماسي وسريع",
  centralQuestion: "كيف ينجو المنفي داخل مدينة تحكمها النقابة؟",
  protagonistGoalAndFlaw: "حماية أخته والاندفاع وحده",
  worldTwist: "الأختام تستنزف الذاكرة",
  avoids: "التكرار والتمطيط",
  lengthPlan: "",
  endingPreference: "حسم متدرج",
};

test("recommendMarketSizing adapts seasons and chapters by genre and respects guardrails", () => {
  const guardrails: ContentGuardrails = {
    enabled: true,
    modestClothing: true,
    noShirkOrOccult: true,
    noAlcoholGambling: true,
    noRomanceIntimacy: true,
    noProfanityOrGore: true,
    preferHijabForWomen: false,
    customForbidden: "",
  };

  const actionPlan = recommendMarketSizing(baseDiscovery, guardrails);
  assert.equal(actionPlan.recommendedSeasons, 3);
  assert.equal(actionPlan.season1Chapters, 40);
  assert.equal(actionPlan.arcCount, 4);
  assert.match(actionPlan.guardrailComplianceNote, /الاحتشام/);

  const mysteryPlan = recommendMarketSizing({
    ...baseDiscovery,
    primaryGenre: "غموض وتحقيق",
    secondaryGenres: "تشويق",
  });
  assert.equal(mysteryPlan.recommendedSeasons, 2);
  assert.equal(mysteryPlan.season1Chapters, 30);
  assert.equal(mysteryPlan.hookCadenceChapters, 5);
});

test("applyIsolatedChapterEditAndReconcile edits Ch2 and bridges to Ch3 WITHOUT altering Ch3..Ch10 plot beats", () => {
  const rawArcs: StoryArc[] = [
    {
      id: "arc-1",
      arcNumber: 1,
      name: "القوس الأول (فصول 1-10)",
      chapterRange: [1, 10],
      scientificOrWorldRule: "ثمن القرار",
      majorEvents: ["حدث 1", "حدث 2", "حدث 3", "حدث 4"],
      climaxAndHook: "ذروة الفصل العاشر",
    },
  ];
  const initialized = ensureArcsHaveChapterBeats(rawArcs, "غموض");
  assert.equal(initialized[0].chapters?.length, 10);

  const originalUpcomingPlots = (initialized[0].chapters || [])
    .filter((c) => c.chapterNumber >= 3)
    .map((c) => ({ num: c.chapterNumber, title: c.title, plot: c.plotBeat, rule: c.worldRuleApplied }));

  const edited = applyIsolatedChapterEditAndReconcile(initialized, "arc-1", 2, {
    title: "فصل 2: تفاوض سري في السوق",
    plotBeat: "يغيّر البطل خطته ويلتقي بالتاجر بدلاً من القتال المباشر.",
  });

  const ch2 = edited[0].chapters!.find((c) => c.chapterNumber === 2)!;
  const ch3 = edited[0].chapters!.find((c) => c.chapterNumber === 3)!;
  assert.equal(ch2.editedLocally, true);
  assert.match(ch2.transitionOut, /جسر انتقال محدّث/);
  assert.match(ch3.transitionIn, /يستوعب التعديل الجديد/);

  // Strictly guarantee Ch3..Ch10 titles, plotBeats, and worldRuleApplied stayed 100% untouched
  for (const orig of originalUpcomingPlots) {
    const after = edited[0].chapters!.find((c) => c.chapterNumber === orig.num)!;
    assert.equal(after.title, orig.title);
    assert.equal(after.plotBeat, orig.plot);
    assert.equal(after.worldRuleApplied, orig.rule);
  }
});

test("applyIsolatedArcEditAndReconcile bridges Arc1->Arc2 without mutating Arc2 events or chapters", () => {
  const arcs = ensureArcsHaveChapterBeats([
    {
      id: "arc-1",
      arcNumber: 1,
      name: "القوس 1",
      chapterRange: [1, 10],
      scientificOrWorldRule: "قاعدة 1",
      majorEvents: ["أ", "ب"],
      climaxAndHook: "نهاية 1",
    },
    {
      id: "arc-2",
      arcNumber: 2,
      name: "القوس 2",
      chapterRange: [11, 20],
      scientificOrWorldRule: "قاعدة 2",
      majorEvents: ["ج", "د"],
      climaxAndHook: "نهاية 2",
    },
  ]);

  const arc2Before = JSON.stringify({
    name: arcs[1].name,
    rule: arcs[1].scientificOrWorldRule,
    events: arcs[1].majorEvents,
    climax: arcs[1].climaxAndHook,
    chapters: arcs[1].chapters,
  });

  const updated = applyIsolatedArcEditAndReconcile(arcs, "arc-1", {
    scientificOrWorldRule: "قاعدة جديدة معدلة للقوس الأول",
  });

  const arc2After = JSON.stringify({
    name: updated[1].name,
    rule: updated[1].scientificOrWorldRule,
    events: updated[1].majorEvents,
    climax: updated[1].climaxAndHook,
    chapters: updated[1].chapters,
  });

  assert.equal(arc2After, arc2Before);
  assert.match(updated[0].transitionToNext || "", /تسليم محدّث/);
  assert.match(updated[1].transitionFromPrev || "", /ربط محلي محدّث/);
});
