import assert from "node:assert/strict";
import test from "node:test";
import {
  sanitizeAndLockStoryText,
  selectPreviousPanelForChaining,
} from "./storyConsistencyGuard";
import type { CharacterEntry, OutfitVersion, StoryboardPanel } from "../types/studio";

test("sanitizeAndLockStoryText removes rule leaks, fixes anatomy typos, and enforces canonical coat color", () => {
  const chars: CharacterEntry[] = [
    {
      id: "char-tariq",
      canonicalName: "طارق المنصور",
      aliases: [],
      role: "بطل",
      externalGoal: "",
      internalNeed: "",
      flaw: "",
      voiceNotes: "",
      visualFixed: {
        ageLook: "28",
        build: "",
        faceAndEyes: "",
        hair: "",
        marks: "",
        palette: "كحلي داكن ورمادي بارد",
      },
      exclusions: [],
      portraitUrl: null,
      referenceApproved: false,
      referenceVersion: "v1",
      knowledgeMatrix: [],
      currentInjuries: "",
      currentItems: "",
      lockedFields: [],
    },
  ];
  const outfits: OutfitVersion[] = [
    {
      id: "out-1",
      characterId: "char-tariq",
      label: "معطف طارق الكحلي",
      versionTag: "v1",
      validFromChapter: 1,
      validToChapter: null,
      frontDesc: "معطف كحلي طويل محتشم",
      backDesc: "",
      materialsAndColors: "صوف كحلي داكن",
      conditionState: "clean",
    },
  ];

  const raw =
    "يدخل طارق المنصور بمعطفه الجملي القصير وعينه اليسرى توازن جسده، وتقرع الساعة معلنة منتصف الليل المزيف دون أي تفسير خارق.";
  const res = sanitizeAndLockStoryText(raw, chars, outfits);

  assert.ok(!res.text.includes("الجملي"));
  assert.ok(res.text.includes("معطفه الكحلي"));
  assert.ok(res.text.includes("ويده اليسرى توازن"));
  assert.ok(!res.text.includes("عينه اليسرى"));
  assert.ok(!res.text.includes("دون أي تفسير خارق"));
  assert.ok(!res.text.includes("منتصف الليل المزيف"));
  assert.ok(res.changes.length >= 4);
});

test("selectPreviousPanelForChaining returns prior rendered panel only within same scene, env, and timeline", () => {
  const basePanel = (overrides: Partial<StoryboardPanel>): StoryboardPanel => ({
    id: "p1",
    sceneIndex: 1,
    orderIndex: 1,
    shotType: "medium",
    cameraAngle: "eye-level",
    blockingAxis: "left-right",
    action: "",
    priorState: "",
    resultingState: "",
    lighting: "",
    colorMood: "",
    environmentId: "env-station",
    characterIds: ["char-tariq"],
    outfitNotes: "",
    exclusions: "",
    englishVisualPrompt: "",
    imageUrl: "/api/media/abc12345.png",
    seed: 1,
    modelUsed: "",
    workflowVersion: "",
    approvalStatus: "pending",
    bubbles: [],
    ...overrides,
  });

  const p1 = basePanel({ id: "p1", orderIndex: 1, imageUrl: "/api/media/p1.png" });
  const p2 = basePanel({ id: "p2", orderIndex: 2, imageUrl: null });
  const p3OptOut = basePanel({ id: "p3", orderIndex: 3, usePreviousPanelRef: false, imageUrl: null });
  const p4DiffScene = basePanel({ id: "p4", orderIndex: 4, sceneIndex: 2, imageUrl: null });
  const p5Flashback = basePanel({
    id: "p5",
    orderIndex: 5,
    sceneIndex: 1,
    timelineMode: "flashback",
    imageUrl: null,
  });

  const list = [p1, p2, p3OptOut, p4DiffScene, p5Flashback];
  assert.equal(selectPreviousPanelForChaining(list, p2)?.id, "p1");
  assert.equal(selectPreviousPanelForChaining(list, p3OptOut), null);
  assert.equal(selectPreviousPanelForChaining(list, p4DiffScene), null);
  assert.equal(selectPreviousPanelForChaining(list, p5Flashback), null);
});
