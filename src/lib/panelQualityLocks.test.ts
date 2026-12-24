import assert from "node:assert/strict";
import { test } from "node:test";
import { createSeedProject } from "../data/seedProject";
import {
  buildMandatoryLandmarksLock,
  buildOutfitAndAccessoryLock,
  buildPhysicsGroundingLock,
  compilePanelPrompt,
  runLocalContinuityAudit,
  sanitizeRagSnippetForImagePrompt,
} from "./promptCompiler";
import type { CharacterEntry, OutfitVersion } from "../types/studio";
import { compileEnvironmentSheetPrompt } from "./chapterAutoBinder";

test("sanitizeRagSnippetForImagePrompt removes Gutenberg boilerplate and keeps visual cues", () => {
  const dirty =
    "E-text prepared by Louise Hope, Project Gutenberg Online Distributed Proofreading Team (https://www.pgdp.net/c/) [This text uses utf-8]. Strong notan contrast and dramatic rim lighting guide focal depth; perspective horizon anchors every shadow cleanly.";
  const cleaned = sanitizeRagSnippetForImagePrompt(dirty);
  assert.doesNotMatch(cleaned, /gutenberg|pgdp|louise hope|utf-8|http/i);
  assert.match(cleaned, /notan contrast|rim lighting|perspective/i);
});

test("sanitizeRagSnippetForImagePrompt returns empty string for pure boilerplate", () => {
  const dirty = "Produced by Jonathan Ingram. Project Gutenberg. https://www.pgdp.net/c/";
  assert.equal(sanitizeRagSnippetForImagePrompt(dirty), "");
});

test("buildOutfitAndAccessoryLock locks colors, enforces max 1 watch, and skips non-humans", () => {
  const seed = createSeedProject();
  const baseChar = seed.characters[0];
  const human: CharacterEntry = {
    ...baseChar,
    id: "char-human",
    canonicalName: "راشد",
    entityType: "human",
    visualFixed: {
      ...baseChar.visualFixed,
      marks: "small scar on left brow, worn wristwatch on left wrist",
    },
  };
  const dragon: CharacterEntry = {
    ...baseChar,
    id: "char-dragon",
    canonicalName: "أزور",
    role: "guardian",
    entityType: "dragon",
    visualFixed: {
      ...baseChar.visualFixed,
      ageLook: "ancient dragon",
      hair: "none",
      faceAndEyes: "amber slit eyes",
      build: "massive winged reptile",
      marks: "scales",
    },
  };
  const outfit: OutfitVersion = {
    id: "out-lock-1",
    characterId: human.id,
    versionTag: "v1",
    label: "معطف التحقيق",
    validFromChapter: 1,
    validToChapter: 5,
    frontDesc: "معطف كحلي طويل فوق قميص أبيض وبنطال رمادي مع ساعة يد فضية",
    backDesc: "ظهر المعطف الكحلي بحزام واحد بسيط",
    materialsAndColors: "كحلي وأبيض ورمادي",
    conditionState: "clean",
  };
  const res = buildOutfitAndAccessoryLock([human, dragon], (id) =>
    id === human.id ? outfit : undefined,
  );
  assert.match(res.lockBlock, /midnight indigo/i);
  assert.match(res.lockBlock, /white/i);
  assert.match(res.lockBlock, /EXACTLY 1 wristwatch on LEFT wrist only/i);
  assert.doesNotMatch(res.lockBlock, /أزور/);
  assert.ok(res.negatives.includes("two watches"));
  assert.ok(res.negatives.includes("changed outfit color"));
});

test("buildPhysicsGroundingLock enforces flat resting book with dark contact shadow", () => {
  const seed = createSeedProject();
  const panel = {
    ...seed.chapters[0].panels[0],
    action: "راشد ينحني فوق كتاب قديم ساقط على الأرض المبللة",
  };
  const res = buildPhysicsGroundingLock(panel);
  assert.match(res.lockBlock, /Books, papers, and props MUST rest completely flat/i);
  assert.match(res.lockBlock, /dark contact shadows/i);
  assert.ok(res.negatives.includes("floating book"));
  assert.ok(res.negatives.includes("missing contact shadow"));
});

test("buildMandatoryLandmarksLock creates numbered checklist capped at 6", () => {
  const seed = createSeedProject();
  const env = {
    ...seed.environments[0],
    landmarks:
      "برج الساعة الحجري، عمود إنارة مكسور، درج رخامي عريض، لافتة محطة زرقاء، مقعد خشبي مبلل، بوابة حديدية صدئة، تمثال نحاسي قديم",
  };
  const res = buildMandatoryLandmarksLock(env, "establishing");
  assert.equal(res.landmarksList.length, 6);
  assert.match(res.lockBlock, /ESTABLISHING/);
  assert.match(res.lockBlock, /1\) برج الساعة الحجري/);
  assert.match(res.lockBlock, /6\) بوابة حديدية صدئة/);
  assert.doesNotMatch(res.lockBlock, /7\)/);
});

test("compilePanelPrompt injects all quality locks, retry hint, and strips Gutenberg noise", () => {
  const project = createSeedProject();
  const char = {
    ...project.characters[0],
    entityType: "human" as const,
    portraitUrl: "/api/media/char-1.jpg",
    visualFixed: {
      ...project.characters[0].visualFixed,
      marks: "small scar on left brow, worn wristwatch on left wrist",
    },
  };
  const env = {
    ...project.environments[0],
    referenceUrl: "/api/media/env-1.jpg",
    landmarks:
      "برج الساعة الحجري، عمود إنارة مكسور، درج رخامي عريض، لافتة محطة زرقاء، مقعد خشبي مبلل، بوابة حديدية صدئة، تمثال نحاسي قديم",
  };
  const chapter = project.chapters[0];
  const panel = {
    ...chapter.panels[0],
    characterIds: [char.id],
    environmentId: env.id,
    action: "ينحني فوق كتاب قديم ساقط على الأرض المبللة",
    retryBoostHint:
      "Keep jacket strictly midnight indigo and remove second wristwatch on right wrist.",
  };
  const readyProject = {
    ...project,
    characters: [char, ...project.characters.slice(1)],
    environments: [env, ...project.environments.slice(1)],
    knowledgeLibrary: [
      {
        ...project.knowledgeLibrary[0],
        id: "k-gut-1",
        title: "Composition Reference",
        approvalStatus: "approved" as const,
        collection: "color_light" as const,
        excerptOrNotes:
          "E-text prepared by Louise Hope and Online Distributed Proofreading Team (https://www.pgdp.net/c/) [This text uses utf-8]. Strong notan contrast and dramatic rim lighting sharpen focal depth in rainy perspective scenes.",
      },
    ],
  };

  const compiled = compilePanelPrompt(readyProject, panel, chapter);
  assert.ok(compiled.mandatoryLandmarks && compiled.mandatoryLandmarks.length === 6);
  assert.ok(compiled.outfitLockSummary && compiled.outfitLockSummary.includes("wristwatch"));
  assert.match(compiled.structuredText, /QC_RETRY_FIX/);
  assert.match(compiled.structuredText, /Keep jacket strictly midnight indigo/i);
  assert.match(compiled.structuredText, /FACE_IDENTITY_LOCK/);
  assert.match(compiled.structuredText, /OUTFIT_COLOR_AND_ACCESSORY_LOCK/);
  assert.match(compiled.structuredText, /PHYSICS_AND_GROUNDING_LOCK/);
  assert.match(compiled.structuredText, /MANDATORY_LANDMARKS_LOCK/);
  assert.doesNotMatch(compiled.compactImagePrompt, /gutenberg|pgdp|louise hope|utf-8/i);
  assert.match(compiled.negativePrompt, /two watches/i);
  assert.match(compiled.negativePrompt, /floating book/i);
});

test("buildPhysicsGroundingLock allows intentional floating in magical scenes and floating worlds", () => {
  const seed = createSeedProject();
  const floatingBookPanel = {
    ...seed.chapters[0].panels[0],
    action: "الكتاب القديم يطفو في الهواء بهالة سحر زرقاء أمام البطل",
  };
  const sceneFloat = buildPhysicsGroundingLock(floatingBookPanel, seed);
  assert.equal(sceneFloat.mode, "scene-intentional-float");
  assert.equal(sceneFloat.intentionalFloatAllowed, true);
  assert.ok(!sceneFloat.negatives.includes("floating book"));
  assert.ok(!sceneFloat.negatives.includes("floating objects"));

  const floatingWorldProject = {
    ...seed,
    discovery: {
      ...seed.discovery,
      worldTwist: "عالم يتكون من جزر طائرة فوق السحب",
    },
  };
  const groundedInFloatingWorld = {
    ...seed.chapters[0].panels[0],
    action: "يقف البطل على رصيف حجري ممسكًا بمصباح",
  };
  const worldFloat = buildPhysicsGroundingLock(groundedInFloatingWorld, floatingWorldProject);
  assert.equal(worldFloat.mode, "world-allows-float");
  assert.equal(worldFloat.intentionalFloatAllowed, true);
  assert.ok(!worldFloat.negatives.includes("floating objects"));
  assert.ok(worldFloat.negatives.includes("missing foreground contact shadow"));
});

test("runLocalContinuityAudit flags forbidden time jumps, flashbacks, and panel jumps", () => {
  const seed = createSeedProject();
  const strictProject = {
    ...seed,
    discovery: {
      ...seed.discovery,
      avoids: "قفزات زمنية، فلاش باك، ذكريات",
    },
  };
  const basePanel = seed.chapters[0].panels[0];
  const chapter = {
    ...seed.chapters[0],
    panels: [
      {
        ...basePanel,
        id: "p-a",
        orderIndex: 1,
        sceneIndex: 1,
        environmentId: "env-1",
        lighting: "night moonlight",
        action: "يقف أمام البوابة في الظلام",
        resultingState: "البوابة مفتوحة",
      },
      {
        ...basePanel,
        id: "p-b",
        orderIndex: 2,
        sceneIndex: 1,
        environmentId: "env-2",
        lighting: "sunny morning daylight",
        action: "يجلس في المقهى بهدوء",
        priorState: "",
      },
    ],
  };
  const issues = runLocalContinuityAudit(
    strictProject,
    chapter,
    "بعد سنوات من تلك الحادثة عاد إلى المدينة وبدأ فلاش باك قديم.",
  );
  assert.ok(issues.some((i) => i.severity === "error" && i.category.includes("قفزة زمنية")));
  assert.ok(issues.some((i) => i.severity === "error" && i.category.includes("فلاش باك")));
  assert.ok(issues.some((i) => i.category === "ربط تسلسل اللوحات"));
  assert.ok(issues.some((i) => i.category === "انتقال مكان مفاجئ"));
  assert.ok(issues.some((i) => i.category === "قفزة وقت/إضاءة داخل المشهد"));
});

test("compileEnvironmentSheetPrompt always enforces custom Arabic automated-complex landmarks even when spatialZones.midground is populated", () => {
  const seed = createSeedProject();
  const env = {
    ...seed.environments[0],
    name: "المجمع الآلي المركزي",
    landmarks: "تروس عملاقة نحاسية، حجرة التذاكر الزجاجية، ثلمة معدنية في الرصيف الرابع، أنابيب بخار",
    englishDesc: "",
    spatialZones: {
      foreground: "أرضية حجرية",
      midground: "جدار جانبي قديم",
      background: "ضباب ليلي",
    },
  };
  const sheet = compileEnvironmentSheetPrompt(seed, env);
  assert.match(sheet.prompt, /FIXED MANDATORY LANDMARKS/);
  assert.match(sheet.prompt, /حجرة التذاكر الزجاجية/);
  assert.match(sheet.prompt, /clockwork gears/i);
  assert.match(sheet.prompt, /ticket booth/i);
  assert.match(sheet.compactPrompt, /clockwork gears/i);
  assert.match(sheet.compactPrompt, /ticket booth/i);
  assert.match(sheet.compactPrompt, /steam pipes/i);
});

test("compilePanelPrompt places MANDATORY LANDMARKS early inside Flux Klein 1150-char budget and ignores junk placeholder landmarks", () => {
  const seed = createSeedProject();
  const envWithRealLandmarks = {
    ...seed.environments[0],
    landmarks: "تروس عملاقة نحاسية، حجرة التذاكر الزجاجية، أنابيب بخار",
  };
  const readyProject = {
    ...seed,
    environments: [envWithRealLandmarks, ...seed.environments.slice(1)],
  };
  const chapter = readyProject.chapters[0];
  const panel = {
    ...chapter.panels[0],
    environmentId: envWithRealLandmarks.id,
    characterIds: readyProject.characters.slice(0, 3).map((c) => c.id),
  };
  const compiled = compilePanelPrompt(readyProject, panel, chapter);
  const landmarksIdx = compiled.compactImagePrompt.indexOf("MANDATORY LANDMARKS");
  assert.ok(landmarksIdx >= 0 && landmarksIdx < 800, `Expected MANDATORY LANDMARKS early, got index ${landmarksIdx}`);
  assert.match(compiled.compactImagePrompt.slice(0, 1100), /clockwork gears/i);
  assert.match(compiled.compactImagePrompt.slice(0, 1100), /ticket booth/i);

  const junkLock = buildMandatoryLandmarksLock(
    { ...seed.environments[0], landmarks: "موقع من من خطة الفصل 1" },
    "establishing",
  );
  assert.equal(junkLock.landmarksList.length, 0);
  assert.equal(junkLock.compactCue, "");
});

