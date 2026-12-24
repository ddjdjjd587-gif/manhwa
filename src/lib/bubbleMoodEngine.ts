import type {
  BubbleRegister,
  DialogueBubble,
  LanguageMode,
  TimelineMode,
} from "../types/studio";

export type BubbleMoodKey =
  | "neutral"
  | "ice"
  | "crimson"
  | "amber"
  | "ink"
  | "electronic";

export type EffectiveBubbleStyleShape =
  | "speech"
  | "whisper-dashed"
  | "thought-flash"
  | "shout-burst"
  | "pointed-dark"
  | "caption-box"
  | "void-float"
  | "electronic-hud";

export interface PanelMoodContext {
  colorMood?: string;
  lighting?: string;
  action?: string;
  canvasTheme?: "dark" | "white" | "sepia";
  timelineMode?: TimelineMode;
}

export interface EffectiveBubbleTheme {
  moodKey: BubbleMoodKey;
  paletteKey: "neutral" | "amber" | "crimson" | "ice" | "ink" | "parchment" | "electronic";
  moodLabelAr: string;
  isAutoMood: boolean;
  shape: EffectiveBubbleStyleShape;
  comicalStyle: "speech" | "caption" | "thought" | "shout" | "pointedArcs" | "ellipse";
  fill: string;
  stroke: string;
  text: string;
  strokeWidth: number;
  strokeDasharray?: string;
  glowShadow: string;
  sfxPalette: { top: string; bot: string; stroke: string };
  fontAr: string;
  fontEn: string;
  fontWeight: number;
  letterSpacingEn?: string;
  isVoidNarration: boolean;
}

export const MOOD_THEME_LABELS_AR: Record<BubbleMoodKey, string> = {
  neutral: "كلاسيكي صافي",
  ice: "ليلي جليدي",
  crimson: "خطر قرمزي",
  amber: "رق دافئ / فلاشباك",
  ink: "ظلام درامي",
  electronic: "رقمي تقني",
};

const MOOD_PATTERNS: { key: Exclude<BubbleMoodKey, "neutral">; re: RegExp }[] = [
  {
    key: "electronic",
    re: /رقمي|تقني|شاش[ةه]|هاتف|ساع[ةه]|سيبر|مراقب|بيانات|إلكترون|هولوجرام|نيون|رادار|hud|screen|phone|digital|cyber|cctv|monitor|terminal|neon|glitch|hologram|data|system|radar/i,
  },
  {
    key: "crimson",
    re: /قرمز|دموي|دماء|خطر|انفجار|صدم|قتال|مواجه|غضب|إنذار|حريق|أحمر|ناري|قاتل|ذعر|crimson|blood|danger|scarlet|red\b|explosion|rage|panic|alert|combat|threat|horror|fierce|slash|flare|fury/i,
  },
  {
    key: "amber",
    re: /عنبر|ذهب|ذكرى|فلاشباك|دافئ|شموع|غروب|قديم|ورق|ماضي|حنين|أصفر|برتقالي|نحاس|تراث|amber|golden?|warm|memory|flashback|sepia|parchment|sunset|candle|nostalgia|vintage|past|ochre|brass|torch/i,
  },
  {
    key: "ice",
    re: /جليد|بارد|ثلج|أزرق|فولاذ|مطر|تحقيق|ليل|كحلي|ضباب|صقيع|غامض|قمر|شتاء|ice|icy|cold|blue|frost|steel|noir|rain|night|slate|cyan|fog|mist|moon|chilly|detective|bleak|teal/i,
  },
  {
    key: "ink",
    re: /ظلام|حالك|فراغ|سوداو|كابوس|رعب|مختنق|مظلم|أسود|ظلال|هاوية|كئيب|void|pitch|darkness|abyss|shadow|grim|nightmare|terror|obsidian|ink\b|black|menacing|dread|ominous/i,
  },
];

function matchMoodInText(text: string): BubbleMoodKey {
  const clean = (text || "").trim();
  if (!clean) return "neutral";
  for (const entry of MOOD_PATTERNS) {
    if (entry.re.test(clean)) return entry.key;
  }
  return "neutral";
}

/**
 * Deterministic <1ms classifier converting panel colorMood + lighting (+ optional action)
 * into one of 6 contrast-verified visual moods.
 */
export function resolvePanelMoodKey(ctx?: PanelMoodContext): BubbleMoodKey {
  if (!ctx) return "neutral";
  const primarySignal = [ctx.colorMood || "", ctx.lighting || ""].join(" ").trim();
  const primaryMatch = matchMoodInText(primarySignal);
  if (primaryMatch !== "neutral") return primaryMatch;
  if (ctx.timelineMode === "flashback") return "amber";
  if (ctx.timelineMode === "future") return "ink";
  if (ctx.timelineMode === "parallel") return "ice";
  if (ctx.action) {
    return matchMoodInText(ctx.action);
  }
  return "neutral";
}

function mapPalettePropToMood(palette?: DialogueBubble["palette"]): BubbleMoodKey | null {
  switch (palette) {
    case "ice":
      return "ice";
    case "crimson":
      return "crimson";
    case "amber":
    case "parchment":
      return "amber";
    case "ink":
      return "ink";
    default:
      return null;
  }
}

const SFX_MOOD_PALETTES: Record<BubbleMoodKey, { top: string; bot: string; stroke: string }> = {
  neutral: { top: "#fef08a", bot: "#ea580c", stroke: "#0b0f19" },
  amber: { top: "#fef3c7", bot: "#b45309", stroke: "#1c1917" },
  crimson: { top: "#fda4af", bot: "#be123c", stroke: "#140508" },
  ice: { top: "#e0f2fe", bot: "#0284c7", stroke: "#06111e" },
  ink: { top: "#f8fafc", bot: "#64748b", stroke: "#020617" },
  electronic: { top: "#bae6fd", bot: "#0ea5e9", stroke: "#041222" },
};

function resolveFontPairing(
  bubble: Pick<DialogueBubble, "kind" | "fontFamily" | "register" | "bubbleStyle">,
  moodKey: BubbleMoodKey,
): { fontAr: string; fontEn: string; fontWeight: number; letterSpacingEn?: string } {
  // Explicit user font selection always wins
  if (bubble.fontFamily === "sfx") {
    return {
      fontAr: '"Lalezar", "Alexandria", sans-serif',
      fontEn: '"Bangers", "Plus Jakarta Sans", sans-serif',
      fontWeight: 700,
      letterSpacingEn: "0.04em",
    };
  }
  if (bubble.fontFamily === "serif") {
    return {
      fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
      fontEn: '"Cormorant Garamond", "Amiri", Georgia, serif',
      fontWeight: 600,
      letterSpacingEn: "0.01em",
    };
  }
  if (bubble.fontFamily === "comic") {
    return {
      fontAr: '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
      fontEn: '"Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif',
      fontWeight: 600,
    };
  }

  // Automatic register & mood pairing
  if (bubble.kind === "sfx" || bubble.register === "sfx") {
    return {
      fontAr: '"Lalezar", "Alexandria", sans-serif',
      fontEn: '"Bangers", "Plus Jakarta Sans", sans-serif',
      fontWeight: 700,
      letterSpacingEn: "0.04em",
    };
  }

  if (
    bubble.bubbleStyle === "electronic" ||
    bubble.register === "system-electronic" ||
    (moodKey === "electronic" && bubble.kind === "narration")
  ) {
    return {
      fontAr: '"IBM Plex Sans Arabic", "Alexandria", sans-serif',
      fontEn: '"IBM Plex Mono", "Plus Jakarta Sans", monospace',
      fontWeight: 600,
      letterSpacingEn: "0.015em",
    };
  }

  if (bubble.bubbleStyle === "shout" || bubble.register === "shout-impact") {
    return {
      fontAr:
        moodKey === "crimson" || moodKey === "ink"
          ? '"Lalezar", "Alexandria", sans-serif'
          : '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
      fontEn: '"Bangers", "Plus Jakarta Sans", sans-serif',
      fontWeight: 800,
      letterSpacingEn: "0.035em",
    };
  }

  if (
    bubble.kind === "narration" ||
    bubble.kind === "thought" ||
    bubble.register === "cold-narrator" ||
    bubble.register === "inner-monologue" ||
    bubble.bubbleStyle === "whisper" ||
    moodKey === "amber"
  ) {
    return {
      fontAr: '"Amiri", "IBM Plex Sans Arabic", serif',
      fontEn: '"Cormorant Garamond", "Amiri", Georgia, serif',
      fontWeight: bubble.bubbleStyle === "whisper" ? 500 : 600,
    };
  }

  return {
    fontAr: '"Alexandria", "IBM Plex Sans Arabic", sans-serif',
    fontEn: '"Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif',
    fontWeight: 600,
  };
}

function resolveColorsForMoodAndShape(
  moodKey: BubbleMoodKey,
  kind: DialogueBubble["kind"],
  shape: EffectiveBubbleStyleShape,
  explicitPalette: DialogueBubble["palette"],
): { fill: string; stroke: string; text: string; glowShadow: string } {
  if (shape === "electronic-hud") {
    if (moodKey === "crimson") {
      return {
        fill: "rgba(26, 7, 13, 0.94)",
        stroke: "#fb7185",
        text: "#ffe4e6",
        glowShadow: "0 0 18px rgba(251,113,133,0.3)",
      };
    }
    if (moodKey === "amber") {
      return {
        fill: "rgba(24, 17, 7, 0.94)",
        stroke: "#f59e0b",
        text: "#fef3c7",
        glowShadow: "0 0 18px rgba(245,158,11,0.28)",
      };
    }
    return {
      fill: "rgba(7, 19, 36, 0.94)",
      stroke: "#38bdf8",
      text: "#e0f2fe",
      glowShadow: "0 0 20px rgba(56,189,248,0.28)",
    };
  }

  if (shape === "void-float") {
    const colorMap: Record<BubbleMoodKey, string> = {
      neutral: "#f8f6f0",
      ice: "#e0f2fe",
      crimson: "#ffe4e6",
      amber: "#fef3c7",
      ink: "#f8f6f0",
      electronic: "#bae6fd",
    };
    return {
      fill: "transparent",
      stroke: "transparent",
      text: colorMap[moodKey],
      glowShadow: "0 2px 10px rgba(0,0,0,0.95), 0 0 22px rgba(0,0,0,0.8)",
    };
  }

  if (kind === "narration") {
    if (explicitPalette === "parchment" || moodKey === "amber") {
      return {
        fill: "#fbf4e4",
        stroke: "#78350f",
        text: "#291808",
        glowShadow: "0 3px 0 rgba(41,24,8,0.22)",
      };
    }
    if (moodKey === "crimson") {
      return {
        fill: "#1d0b11",
        stroke: "#fb7185",
        text: "#ffe4e6",
        glowShadow: "0 4px 14px rgba(190,18,60,0.3)",
      };
    }
    if (moodKey === "ice") {
      return {
        fill: "#0a1b2b",
        stroke: "#38bdf8",
        text: "#e0f2fe",
        glowShadow: "0 4px 14px rgba(2,132,199,0.26)",
      };
    }
    if (moodKey === "electronic") {
      return {
        fill: "#071324",
        stroke: "#38bdf8",
        text: "#e0f2fe",
        glowShadow: "0 0 14px rgba(56,189,248,0.25)",
      };
    }
    if (moodKey === "ink") {
      return {
        fill: "#0b0f17",
        stroke: "#d4af6a",
        text: "#faf3e3",
        glowShadow: "0 4px 14px rgba(0,0,0,0.45)",
      };
    }
    return {
      fill: "#ffffff",
      stroke: "#111827",
      text: "#111827",
      glowShadow: "0 3px 0 rgba(0,0,0,0.26)",
    };
  }

  if (shape === "whisper-dashed") {
    switch (moodKey) {
      case "ice":
        return {
          fill: "rgba(240, 249, 255, 0.92)",
          stroke: "#0284c7",
          text: "#0c4a6e",
          glowShadow: "0 2px 10px rgba(2,132,199,0.22)",
        };
      case "crimson":
        return {
          fill: "rgba(255, 241, 242, 0.92)",
          stroke: "#be123c",
          text: "#881337",
          glowShadow: "0 2px 10px rgba(190,18,60,0.22)",
        };
      case "amber":
        return {
          fill: "rgba(254, 249, 235, 0.92)",
          stroke: "#92400e",
          text: "#451a03",
          glowShadow: "0 2px 10px rgba(146,64,14,0.18)",
        };
      case "ink":
        return {
          fill: "rgba(13, 18, 30, 0.9)",
          stroke: "#94a3b8",
          text: "#e2e8f0",
          glowShadow: "0 3px 12px rgba(0,0,0,0.5)",
        };
      case "electronic":
        return {
          fill: "rgba(7, 19, 36, 0.9)",
          stroke: "#38bdf8",
          text: "#bae6fd",
          glowShadow: "0 0 12px rgba(56,189,248,0.22)",
        };
      default:
        return {
          fill: "rgba(255, 255, 255, 0.92)",
          stroke: "#475569",
          text: "#1e293b",
          glowShadow: "0 2px 8px rgba(15,23,42,0.2)",
        };
    }
  }

  if (shape === "pointed-dark" || moodKey === "ink") {
    return {
      fill: "#0b0f17",
      stroke:
        moodKey === "crimson"
          ? "#fb7185"
          : moodKey === "ice"
            ? "#38bdf8"
            : "#e2c285",
      text: "#faf5ea",
      glowShadow: "0 4px 16px rgba(0,0,0,0.65)",
    };
  }

  if (kind === "thought") {
    switch (moodKey) {
      case "ice":
        return {
          fill: "#f0f9ff",
          stroke: "#0369a1",
          text: "#082f49",
          glowShadow: "0 3px 10px rgba(2,132,199,0.28)",
        };
      case "crimson":
        return {
          fill: "#fff1f2",
          stroke: "#9f1239",
          text: "#4c0519",
          glowShadow: "0 3px 10px rgba(190,18,60,0.28)",
        };
      case "amber":
        return {
          fill: "#fcf6e6",
          stroke: "#78350f",
          text: "#291808",
          glowShadow: "0 3px 10px rgba(120,53,15,0.24)",
        };
      case "electronic":
        return {
          fill: "#071324",
          stroke: "#38bdf8",
          text: "#e0f2fe",
          glowShadow: "0 0 14px rgba(56,189,248,0.28)",
        };
      default:
        return {
          fill: "#ffffff",
          stroke: "#111827",
          text: "#111827",
          glowShadow: "0 3px 10px rgba(0,0,0,0.34)",
        };
    }
  }

  // Classic & Shout speech balloons colored by mood
  switch (moodKey) {
    case "ice":
      return {
        fill: "#eef8ff",
        stroke: "#0369a1",
        text: "#082f49",
        glowShadow: "0 3px 10px rgba(3,105,161,0.26)",
      };
    case "crimson":
      return {
        fill: "#fff2f3",
        stroke: "#9f1239",
        text: "#4c0519",
        glowShadow: "0 3px 12px rgba(159,18,57,0.28)",
      };
    case "amber":
      return {
        fill: "#fcf6e6",
        stroke: "#78350f",
        text: "#291808",
        glowShadow: "0 3px 10px rgba(120,53,15,0.24)",
      };
    case "electronic":
      return {
        fill: "rgba(7, 19, 36, 0.94)",
        stroke: "#38bdf8",
        text: "#e0f2fe",
        glowShadow: "0 0 16px rgba(56,189,248,0.28)",
      };
    default:
      return {
        fill: "#ffffff",
        stroke: "#0f172a",
        text: "#0f172a",
        glowShadow: "0 3px 9px rgba(0,0,0,0.32)",
      };
  }
}

function ctxShouldUseVoidNarration(
  moodKey: BubbleMoodKey,
  panelCtx?: PanelMoodContext,
): boolean {
  if (
    panelCtx?.timelineMode === "flashback" ||
    panelCtx?.timelineMode === "future" ||
    panelCtx?.timelineMode === "parallel"
  ) {
    return false;
  }
  return moodKey === "ink" || (moodKey === "neutral" && panelCtx?.canvasTheme === "dark");
}

/**
 * Resolves the complete adaptive visual theme (colors, borders, shape, bilingual AR/EN fonts)
 * for any dialogue bubble, honoring explicit manual overrides while intelligently adapting
 * automatic ("auto") bubbles to panel colorMood, lighting, timelineMode, and dialogue register.
 */
export function resolveEffectiveBubbleTheme(
  bubble: DialogueBubble,
  panelCtx?: PanelMoodContext,
  _languageMode: LanguageMode = "ar",
): EffectiveBubbleTheme {
  const inferredPanelMood = resolvePanelMoodKey(panelCtx);
  const manualPaletteMood = mapPalettePropToMood(bubble.palette);
  const isAutoMood = !bubble.palette || bubble.palette === "auto";

  // Effective mood selection: manual palette wins, else register hints (electronic), else timeline/panel mood
  let moodKey: BubbleMoodKey = manualPaletteMood ?? inferredPanelMood;
  if (isAutoMood && bubble.register === "system-electronic") {
    moodKey = "electronic";
  } else if (isAutoMood && bubble.bubbleStyle === "electronic") {
    moodKey = "electronic";
  } else if (isAutoMood && bubble.bubbleStyle === "dark") {
    moodKey = "ink";
  } else if (
    isAutoMood &&
    panelCtx?.timelineMode === "flashback" &&
    (bubble.kind === "narration" || bubble.kind === "thought") &&
    moodKey !== "crimson" &&
    moodKey !== "electronic"
  ) {
    moodKey = "amber";
  } else if (
    isAutoMood &&
    panelCtx?.timelineMode === "future" &&
    bubble.kind === "narration" &&
    moodKey !== "crimson" &&
    moodKey !== "electronic"
  ) {
    moodKey = "ink";
  } else if (
    isAutoMood &&
    panelCtx?.timelineMode === "parallel" &&
    bubble.kind === "narration" &&
    moodKey === "neutral"
  ) {
    moodKey = "ice";
  }

  // Expressive shape resolution (manual bubbleStyle wins over inferred register/mood shape)
  let shape: EffectiveBubbleStyleShape = "speech";
  let comicalStyle: EffectiveBubbleTheme["comicalStyle"] = "speech";

  if (bubble.kind === "sfx") {
    shape = "shout-burst";
    comicalStyle = "shout";
  } else if (bubble.kind === "narration") {
    const useVoid =
      bubble.palette === "ink" ||
      (isAutoMood &&
        ctxShouldUseVoidNarration(moodKey, panelCtx));
    shape = useVoid ? "void-float" : "caption-box";
    comicalStyle = "caption";
  } else if (bubble.kind === "thought") {
    if (bubble.bubbleStyle === "whisper") {
      shape = "whisper-dashed";
      comicalStyle = "ellipse";
    } else if (bubble.bubbleStyle === "dark") {
      shape = "pointed-dark";
      comicalStyle = "thought";
    } else {
      shape = "thought-flash";
      comicalStyle = "thought";
    }
  } else {
    // Speech balloon
    if (bubble.bubbleStyle === "electronic") {
      shape = "electronic-hud";
      comicalStyle = "caption";
    } else if (bubble.bubbleStyle === "shout") {
      shape = "shout-burst";
      comicalStyle = "shout";
    } else if (bubble.bubbleStyle === "whisper") {
      shape = "whisper-dashed";
      comicalStyle = "ellipse";
    } else if (bubble.bubbleStyle === "dark") {
      shape = "pointed-dark";
      comicalStyle = "pointedArcs";
    } else if (bubble.bubbleStyle === "classic") {
      shape = "speech";
      comicalStyle = "speech";
    } else {
      // No manual bubbleStyle set: infer from register & mood
      if (bubble.register === "system-electronic") {
        shape = "electronic-hud";
        comicalStyle = "caption";
      } else if (bubble.register === "shout-impact") {
        shape = "shout-burst";
        comicalStyle = "shout";
      } else if (bubble.register === "inner-monologue") {
        shape = "whisper-dashed";
        comicalStyle = "ellipse";
      } else if (moodKey === "ink" && (!bubble.tail || bubble.tail === "none")) {
        shape = "pointed-dark";
        comicalStyle = "pointedArcs";
      } else {
        shape = "speech";
        comicalStyle = "speech";
      }
    }
  }

  const colors = resolveColorsForMoodAndShape(moodKey, bubble.kind, shape, bubble.palette);
  const typography = resolveFontPairing(bubble, moodKey);

  const paletteKey: EffectiveBubbleTheme["paletteKey"] =
    bubble.palette === "parchment"
      ? "parchment"
      : moodKey === "amber"
        ? "amber"
        : moodKey === "crimson"
          ? "crimson"
          : moodKey === "ice"
            ? "ice"
            : moodKey === "ink"
              ? "ink"
              : moodKey === "electronic"
                ? "electronic"
                : "neutral";

  const strokeWidth =
    shape === "shout-burst"
      ? 2.2
      : shape === "whisper-dashed"
        ? 1.4
        : shape === "void-float"
          ? 0
          : 1.65;

  return {
    moodKey,
    paletteKey,
    moodLabelAr: MOOD_THEME_LABELS_AR[moodKey],
    isAutoMood,
    shape,
    comicalStyle,
    fill: colors.fill,
    stroke: colors.stroke,
    text: colors.text,
    strokeWidth,
    strokeDasharray: shape === "whisper-dashed" ? "6 4" : undefined,
    glowShadow: colors.glowShadow,
    sfxPalette: SFX_MOOD_PALETTES[moodKey] || SFX_MOOD_PALETTES.neutral,
    fontAr: typography.fontAr,
    fontEn: typography.fontEn,
    fontWeight: typography.fontWeight,
    letterSpacingEn: typography.letterSpacingEn,
    isVoidNarration: shape === "void-float",
  };
}
