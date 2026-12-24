import assert from "node:assert/strict";
import test from "node:test";
import {
  buildManhwaSuperellipsePath,
  buildManhwaTailPath,
  buildThoughtDots,
  resolveDefaultTailTargetPct,
} from "./manhwaBalloonPath";
import {
  adaptJointsForFrame,
  POSE_PRESETS,
  suggestPosePresetForPanel,
} from "./posePresets";
import {
  computePropCoreKey,
  findDuplicatePropMatch,
  resolveCanonicalPropIdsForText,
} from "./propAutoSync";
import type { DialogueBubble, PropEntry } from "../types/studio";

test("pose presets pick fitting safe poses and avoid consecutive repeats", () => {
  const running = suggestPosePresetForPanel({
    shotType: "full shot",
    action: "البطل يجري بسرعة في الممر المظلم",
  });
  assert.equal(running.id, "dynamic-run");

  const next = suggestPosePresetForPanel({
    shotType: "full shot",
    action: "يتابع النظر",
    previousPresetId: running.id,
  });
  assert.notEqual(next.id, running.id);
  assert.ok(POSE_PRESETS.length >= 12);
});

test("adaptJointsForFrame scales close-up larger and wider than wide shot", () => {
  const preset = POSE_PRESETS[0];
  const closeUp = adaptJointsForFrame(preset.jointsOffset, 500, "close-up");
  const wide = adaptJointsForFrame(preset.jointsOffset, 500, "wide");
  const closeShoulderSpan = Math.abs(closeUp.rShoulder[0] - closeUp.lShoulder[0]);
  const wideShoulderSpan = Math.abs(wide.rShoulder[0] - wide.lShoulder[0]);
  assert.ok(closeShoulderSpan > wideShoulderSpan);
});

test("manhwa balloon SVG helpers produce valid closed smooth paths and tails", () => {
  const body = buildManhwaSuperellipsePath(180, 90, 2, 2.3);
  assert.ok(body.startsWith("M ") && body.endsWith("Z"));
  assert.ok(body.includes(" Q "));

  const tail = buildManhwaTailPath(180, 90, 2, { tx: 145, ty: 130 });
  assert.ok(tail.tailStrokePath.startsWith("M ") && tail.tailStrokePath.includes("Q "));
  assert.ok(tail.tailFillPath.endsWith("Z"));

  const dots = buildThoughtDots(180, 90, { tx: 150, ty: 135 });
  assert.equal(dots.length, 3);
  assert.ok(dots[0].r > dots[2].r);

  const b: DialogueBubble = {
    id: "b1",
    kind: "speech",
    speaker: "طارق",
    text: "انتظر لحظة.",
    xPercent: 10,
    yPercent: 12,
    widthPercent: 40,
    tail: "right",
  };
  const target = resolveDefaultTailTargetPct(b);
  assert.ok(target.tx > b.xPercent && target.ty > b.yPercent);
});

test("prop deduplication catches Arabic synonyms, plurals, and near-duplicate names", () => {
  assert.equal(computePropCoreKey("رسالة غامضة"), computePropCoreKey("خطاب غامض"));
  assert.equal(computePropCoreKey("حقيبة جلدية"), computePropCoreKey("شنطة جلدية"));
  assert.equal(computePropCoreKey("خاتم فضي"), computePropCoreKey("خواتم فضية"));
  assert.equal(computePropCoreKey("سلسلة ذهبية"), computePropCoreKey("قلادة ذهبية"));

  const existing: PropEntry[] = [
    {
      id: "prop-1",
      name: "نسخة التذكرة المخرومة للبوابة الرابعة",
      category: "evidence",
      importance: "hero",
      description: "",
      englishDesc: "punched ticket",
      referenceUrl: null,
    },
    {
      id: "prop-2",
      name: "ساعة الجيب المتوقفة",
      category: "timepiece",
      importance: "hero",
      description: "",
      englishDesc: "stopped pocket watch",
      referenceUrl: null,
      defaultScreenTemplate: "clock",
    },
    {
      id: "prop-3",
      name: "مفاتيح عادية",
      category: "other",
      importance: "shared-generic",
      description: "",
      englishDesc: "keys",
      referenceUrl: null,
    },
  ];

  const dup = findDuplicatePropMatch("تذكرة مخرومة قديمة", existing);
  assert.equal(dup?.id, "prop-1");

  const resolved = resolveCanonicalPropIdsForText(
    "يرفع ساعة الجيب المتوقفة ويتأمل مفاتيح عادية",
    existing,
  );
  assert.deepEqual(resolved, ["prop-2"]);
});
