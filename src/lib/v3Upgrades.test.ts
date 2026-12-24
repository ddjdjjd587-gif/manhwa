import assert from "node:assert/strict";
import test from "node:test";
import { buildDefaultPoseBlueprint, buildPoseSvgs } from "../../server/poseRenderer";
import type { ChapterEntry, StoryboardPanel, StudioProject } from "../types/studio";
import { detectTextDirection, getBubbleDirection, getBubbleDisplayText } from "./bilingualBubbles";
import { resolveImageAdapter } from "./chapterAutoBinder";
import { mergeChapter } from "./projectMerge";
import {
  getImageProviderCapability,
  sanitizePromptForNoNegativeProvider,
  shouldDropStandingBodyRef,
} from "./providerCapabilities";
import { buildKeepaliveEntityPatches } from "./storeSync";

function makePanel(id: string, orderIndex: number, imageUrl?: string): StoryboardPanel {
  return {
    id,
    sceneIndex: 1,
    orderIndex,
    shotType: "medium",
    cameraAngle: "eye-level",
    blockingAxis: "center",
    action: "يتقدم بهدوء",
    priorState: "",
    resultingState: "",
    lighting: "cold fluorescent",
    colorMood: "cool slate",
    environmentId: "env-1",
    characterIds: ["char-1"],
    outfitNotes: "",
    exclusions: "",
    englishVisualPrompt: `panel ${orderIndex} scene`,
    imageUrl: imageUrl ?? null,
    seed: 100 + orderIndex,
    modelUsed: "gemini-image",
    workflowVersion: "v3",
    approvalStatus: "pending",
    bubbles: [],
  };
}

function makeProject(panelCount: number): StudioProject {
  const panels = Array.from({ length: panelCount }, (_, i) =>
    makePanel(`p-${i + 1}`, i + 1, `/api/media/panel_${i + 1}.jpg`),
  );
  return {
    id: "proj-1",
    title: "مشروع اختبار",
    premise: "فكرة اختبار",
    genre: "thriller",
    status: "active",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    styleProfile: {
      name: "manhwa",
      artStyle: "clean webtoon lineart",
      colorPalette: "cool slate",
      lightingPreset: "noir",
      forbiddenVisuals: "",
    },
    characters: [],
    environments: [],
    outfits: [],
    props: [],
    chapters: [
      {
        id: "ch-1",
        number: 1,
        title: "الفصل 1",
        goal: "هدف",
        summary: "ملخص",
        status: "drafting",
        standardSize: undefined,
        draftMarkdown: "",
        continuityIssues: [],
        panels,
      },
    ],
    knowledgeLibrary: [],
  } as unknown as StudioProject;
}

test("buildKeepaliveEntityPatches has no 12-patch cap and prioritizes panels first", () => {
  const prev = makeProject(15);
  const next = structuredClone(prev);
  for (const p of next.chapters[0].panels) {
    p.imageUrl = `${p.imageUrl}?v=2`;
    // Push full-chapter payload well over 55KB to verify per-panel splitting without a 12-patch cap
    p.englishVisualPrompt = `${p.englishVisualPrompt} `.repeat(350);
  }
  const patches = buildKeepaliveEntityPatches([prev], [next]);
  const panelPatches = patches.filter((x) => x.kind === "panel");
  assert.equal(panelPatches.length, 15, "all 15 panel image updates must be included without truncation");
  assert.equal(patches[0].kind, "panel", "panel patches must be ordered first");
});

function makeChapter(panels: StoryboardPanel[]): ChapterEntry {
  return {
    id: "ch-1",
    number: 1,
    title: "الفصل 1",
    arcName: "القوس الأول",
    status: "drafting",
    plan: {
      premise: "",
      hook: "",
      midpoint: "",
      cliffhanger: "",
      scenes: [],
      approvalStatus: "draft",
    } as unknown as ChapterEntry["plan"],
    revisions: [],
    activeRevisionId: null,
    panels,
    latestSnapshot: null,
    continuityIssues: [],
    editedAfterCanon: false,
  };
}

test("mergeChapter performs non-lossy union and keeps unmatched panels with images", () => {
  const localChapter = makeChapter([makePanel("p-1", 1, "/api/media/a.jpg")]);
  const remoteChapter = makeChapter([
    makePanel("p-1", 1),
    makePanel("p-2", 2, "/api/media/b.jpg"),
  ]);
  const merged = mergeChapter(localChapter, remoteChapter);
  assert.equal(merged.value.panels.length, 2, "unmatched panel with image must be preserved");
  assert.equal(merged.value.panels[0].imageUrl, "/api/media/a.jpg");
  assert.equal(merged.value.panels[1].imageUrl, "/api/media/b.jpg");
});

test("bilingual direction detection handles AR, EN, mixed, and both display mode", () => {
  assert.equal(detectTextDirection("لم يفتح الباب منذ الأمس."), "rtl");
  assert.equal(detectTextDirection("ERROR: SIGNAL LOST"), "ltr");
  assert.equal(detectTextDirection("باب رقم #402-B"), "rtl");
  assert.equal(detectTextDirection("باب ID: X"), "auto");

  const bubble = { text: "انتظر لحظة.", textEn: "Hold on a second." };
  assert.equal(getBubbleDirection(bubble, "ar"), "rtl");
  assert.equal(getBubbleDirection(bubble, "en"), "ltr");

  const both = getBubbleDisplayText(bubble, "both");
  assert.equal(both.primary, "انتظر لحظة.");
  assert.equal(both.secondary, "Hold on a second.");
  assert.equal(both.dir, "rtl");
});

test("sanitizePromptForNoNegativeProvider strips Avoid and defect words cleanly", () => {
  const raw = "A detective checking his phone. Avoid: extra hands, six fingers, mutated hands. Clean lighting.";
  const clean = sanitizePromptForNoNegativeProvider(raw);
  assert.equal(/extra hands|six fingers|mutated hands|Avoid:/i.test(clean), false);
  assert.equal(/exactly two arms and two hands/i.test(clean), true);
});

test("shouldDropStandingBodyRef protects flux-2-klein-4b on action/holding panels and keeps ComfyUI", () => {
  const klein = getImageProviderCapability("cloudflare-ai", "@cf/black-forest-labs/flux-2-klein-4b");
  const comfy = getImageProviderCapability("comfyui", "animagine-xl");

  assert.equal(
    shouldDropStandingBodyRef({
      capability: klein,
      shotType: "medium close-up",
      action: "holding a phone near his chest",
    }),
    true,
  );
  assert.equal(
    shouldDropStandingBodyRef({
      capability: comfy,
      shotType: "medium close-up",
      action: "holding a phone near his chest",
    }),
    false,
  );
});

test("resolveImageAdapter defaults safely to gemini-image instead of comfyui", () => {
  assert.equal(resolveImageAdapter(undefined), "gemini-image");
  assert.equal(resolveImageAdapter("unknown-provider"), "gemini-image");
  assert.equal(resolveImageAdapter("comfyui"), "comfyui");
});

test("buildPoseSvgs emits valid OpenPose and mask SVGs for 1-2 actors", () => {
  const bp = buildDefaultPoseBlueprint({
    characterIds: ["char-1", "char-2"],
    shotType: "medium",
    action: "holding phone",
  });
  const { openPoseSvg, maskSvg } = buildPoseSvgs(bp, 768, 1024);
  assert.ok(openPoseSvg.startsWith("<svg"));
  assert.ok(openPoseSvg.includes("#00aaff"));
  assert.ok(maskSvg.startsWith("<svg"));
  assert.ok(maskSvg.includes("#ffffff"));
});
