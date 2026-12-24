import assert from "node:assert/strict";
import test from "node:test";
import { getBubbleDirection, getBubbleFontFamilyCss } from "./bilingualBubbles.ts";
import {
  resolveEffectiveBubbleTheme,
  resolvePanelMoodKey,
} from "./bubbleMoodEngine.ts";
import type { DialogueBubble } from "../types/studio.ts";

function makeBubble(partial: Partial<DialogueBubble> = {}): DialogueBubble {
  return {
    id: "b1",
    kind: "speech",
    speaker: "خالد",
    text: "تحقق من الساعة الآن.",
    textEn: "Check the clock now.",
    xPercent: 10,
    yPercent: 10,
    widthPercent: 40,
    palette: "auto",
    ...partial,
  };
}

test("resolvePanelMoodKey classifies AR and EN panel moods accurately", () => {
  assert.equal(
    resolvePanelMoodKey({ colorMood: "كحلي بارد مع ضباب ليلي", lighting: "إضاءة قمرية خافتة" }),
    "ice",
  );
  assert.equal(
    resolvePanelMoodKey({ colorMood: "Scarlet danger glow", lighting: "Red emergency siren" }),
    "crimson",
  );
  assert.equal(
    resolvePanelMoodKey({ colorMood: "عنبر دافئ لذكريات قديمة", lighting: "ضوء شموع غروب" }),
    "amber",
  );
  assert.equal(
    resolvePanelMoodKey({ colorMood: "ظلام حالك وفراغ خانق", lighting: "black abyss shadow" }),
    "ink",
  );
  assert.equal(
    resolvePanelMoodKey({ colorMood: "HUD digital hologram", lighting: "شاشة مراقبة إلكترونية" }),
    "electronic",
  );
  assert.equal(
    resolvePanelMoodKey({ colorMood: "نهار طبيعي هادئ", lighting: "إضاءة معتدلة" }),
    "neutral",
  );
});

test("resolveEffectiveBubbleTheme adapts colors & fonts to panel mood and dialogue register", () => {
  const iceSpeech = resolveEffectiveBubbleTheme(
    makeBubble({ register: "speech-sharp" }),
    { colorMood: "تحقيق ليلي أزرق بارد", lighting: "ضوء بارد" },
    "both",
  );
  assert.equal(iceSpeech.moodKey, "ice");
  assert.equal(iceSpeech.isAutoMood, true);
  assert.equal(iceSpeech.shape, "speech");
  assert.equal(iceSpeech.fill, "#eef8ff");
  assert.ok(iceSpeech.fontAr.includes("Alexandria"));
  assert.ok(iceSpeech.fontEn.includes("Plus Jakarta Sans"));

  const whisperTheme = resolveEffectiveBubbleTheme(
    makeBubble({ register: "inner-monologue", bubbleStyle: "whisper" }),
    { colorMood: "خطر قرمزي" },
    "ar",
  );
  assert.equal(whisperTheme.moodKey, "crimson");
  assert.equal(whisperTheme.shape, "whisper-dashed");
  assert.equal(whisperTheme.strokeDasharray, "6 4");
  assert.ok(whisperTheme.fontAr.includes("Amiri"));
  assert.ok(whisperTheme.fontEn.includes("Cormorant Garamond"));

  const shoutTheme = resolveEffectiveBubbleTheme(
    makeBubble({ register: "shout-impact" }),
    { colorMood: "أحمر قرمزي دموي" },
    "en",
  );
  assert.equal(shoutTheme.shape, "shout-burst");
  assert.ok(shoutTheme.fontEn.includes("Bangers"));

  const hudTheme = resolveEffectiveBubbleTheme(
    makeBubble({ register: "system-electronic" }),
    { colorMood: "نهار عادي" },
    "both",
  );
  assert.equal(hudTheme.moodKey, "electronic");
  assert.equal(hudTheme.shape, "electronic-hud");
  assert.ok(hudTheme.fontEn.includes("IBM Plex Mono"));
});

test("explicit manual palette, bubbleStyle, and fontFamily overrides always take precedence", () => {
  const overridden = resolveEffectiveBubbleTheme(
    makeBubble({
      palette: "amber",
      bubbleStyle: "dark",
      fontFamily: "sfx",
      register: "speech-sharp",
    }),
    { colorMood: "أزرق جليدي بارد" },
    "both",
  );
  assert.equal(overridden.isAutoMood, false);
  assert.equal(overridden.moodKey, "amber");
  assert.equal(overridden.shape, "pointed-dark");
  assert.ok(overridden.fontAr.includes("Lalezar"));
  assert.ok(overridden.fontEn.includes("Bangers"));
});

test("narration adapts between mood caption card and void floating text", () => {
  const iceNarration = resolveEffectiveBubbleTheme(
    makeBubble({ kind: "narration", register: "cold-narrator" }),
    { colorMood: "أزرق جليدي", lighting: "ليل" },
  );
  assert.equal(iceNarration.shape, "caption-box");
  assert.equal(iceNarration.isVoidNarration, false);
  assert.equal(iceNarration.fill, "#0a1b2b");

  const inkNarration = resolveEffectiveBubbleTheme(
    makeBubble({ kind: "narration", register: "cold-narrator" }),
    { colorMood: "ظلام حالك", lighting: "shadow void" },
  );
  assert.equal(inkNarration.shape, "void-float");
  assert.equal(inkNarration.isVoidNarration, true);
});

test("bilingual directions and font stacks map cleanly across AR and EN", () => {
  const b = makeBubble({ text: "انتظر لحظة", textEn: "Wait a second." });
  assert.equal(getBubbleDirection(b, "ar"), "rtl");
  assert.equal(getBubbleDirection(b, "en"), "ltr");
  assert.ok(getBubbleFontFamilyCss(undefined, "cold-narrator", "en").includes("Cormorant Garamond"));
  assert.ok(getBubbleFontFamilyCss(undefined, "speech-sharp", "en").includes("Plus Jakarta Sans"));
  assert.ok(getBubbleFontFamilyCss(undefined, "sfx", "ar").includes("Lalezar"));
});

test("resolveEffectiveBubbleTheme adapts narration & dialogue mood automatically for flashback, future, and parallel timelines", () => {
  const flashbackNarration = resolveEffectiveBubbleTheme(
    makeBubble({ kind: "narration", text: "قبل خمس سنوات في الشتاء" }),
    { colorMood: "إضاءة معتدلة", lighting: "متوازن", timelineMode: "flashback" },
    "ar",
  );
  assert.equal(flashbackNarration.moodKey, "amber");
  assert.equal(flashbackNarration.shape, "caption-box");
  assert.equal(flashbackNarration.isVoidNarration, false);
  assert.equal(flashbackNarration.fill, "#fbf4e4");

  const futureNarration = resolveEffectiveBubbleTheme(
    makeBubble({ kind: "narration", text: "بعد ثلاث سنوات" }),
    { colorMood: "إضاءة عادية", lighting: "متوازن", timelineMode: "future" },
    "ar",
  );
  assert.equal(futureNarration.moodKey, "ink");
  assert.equal(futureNarration.shape, "caption-box");
  assert.equal(futureNarration.fill, "#0b0f17");

  const parallelNarration = resolveEffectiveBubbleTheme(
    makeBubble({ kind: "narration", text: "في الجانب الآخر من المدينة" }),
    { colorMood: "إضاءة عادية", lighting: "متوازن", timelineMode: "parallel" },
    "ar",
  );
  assert.equal(parallelNarration.moodKey, "ice");
  assert.equal(parallelNarration.shape, "caption-box");
  assert.equal(parallelNarration.fill, "#0a1b2b");
});
