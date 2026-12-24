import assert from "node:assert/strict";
import test from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  buildCleanScriptText,
  buildMediaExportPlan,
  buildSrtFromPlan,
  computeCropRect,
  formatSrtTime,
} from "./mediaExportPack";

test("reels export plan keeps strict 1:1 clean panel ratio with zero extra crops", () => {
  const project = createSeedProject();
  const ch1 = project.chapters[0];
  const plan = buildMediaExportPlan(ch1, "reels", true);

  assert.equal(plan.totalPanels, ch1.panels.length);
  assert.equal(plan.totalShots, ch1.panels.length);
  assert.equal(plan.reusedCropCount, 0);
  assert.equal(plan.aiSavedPercent, 0);
  assert.ok(plan.beats.every((b) => b.outputFile.startsWith("images/")));
  assert.ok(plan.totalDurationSec > 20);
});

test("youtube export plan multiplies shots using local reused crops (>=50% AI saved)", () => {
  const project = createSeedProject();
  const ch1 = project.chapters[0];
  const plan = buildMediaExportPlan(ch1, "youtube", true);

  assert.equal(plan.totalPanels, ch1.panels.length);
  assert.ok(plan.totalShots > ch1.panels.length * 2, "expected >2x shots via local crops");
  assert.ok(plan.reusedCropCount >= ch1.panels.length);
  assert.ok(plan.aiSavedPercent >= 50, `expected >=50% saved, got ${plan.aiSavedPercent}%`);
  assert.ok(plan.beats.some((b) => b.outputFile.startsWith("crops/") && b.isReusedCrop));

  const withoutCrops = buildMediaExportPlan(ch1, "youtube", false);
  assert.equal(withoutCrops.reusedCropCount, 0);
  assert.equal(withoutCrops.totalShots, ch1.panels.length);
});

test("computeCropRect stays within source bounds for 9:16 -> 16:9 crops", () => {
  const full = computeCropRect(720, 1280, "full", 16 / 9);
  const focus = computeCropRect(720, 1280, "focus", 16 / 9);
  const detail = computeCropRect(720, 1280, "detail", 16 / 9);

  for (const r of [full, focus, detail]) {
    assert.ok(r.sx >= 0 && r.sy >= 0);
    assert.ok(r.sx + r.sw <= 720, `overflow X: ${r.sx}+${r.sw}`);
    assert.ok(r.sy + r.sh <= 1280, `overflow Y: ${r.sy}+${r.sh}`);
    assert.ok(r.sw > r.sh, "expected landscape 16:9 output crop");
  }
  assert.ok(focus.sy < detail.sy, "focus crop should sit above detail crop");
});

test("script and SRT builders emit clean ordered timestamps and Arabic narration", () => {
  const project = createSeedProject();
  const ch1 = project.chapters[0];
  const plan = buildMediaExportPlan(ch1, "youtube", true);
  const script = buildCleanScriptText(project.title, ch1, plan);
  const srt = buildSrtFromPlan(plan);

  assert.ok(script.includes(project.title));
  assert.ok(script.includes("images/01_"));
  assert.ok(script.includes("crops/01_"));
  assert.ok(script.includes("بدون أي فقاعات حوار"));
  assert.equal(formatSrtTime(65.5), "00:01:05,500");
  assert.ok(srt.includes("00:00:00,000 --> "));
});
