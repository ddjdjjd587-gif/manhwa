import { useEffect, useId, useRef, useState } from "react";
import { getBubbleDirection, getBubbleDisplayText } from "../lib/bilingualBubbles";
import { resolveEffectiveBubbleTheme } from "../lib/bubbleMoodEngine";
import type { DialogueBubble, LanguageMode, TimelineMode } from "../types/studio";

interface ComicBubbleProps {
  bubble: DialogueBubble;
  theme?: "dark" | "white" | "sepia";
  panelMood?: string;
  panelLighting?: string;
  panelAction?: string;
  panelTimelineMode?: TimelineMode;
  languageMode?: LanguageMode;
  interactive?: boolean;
  selected?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * Generates ONE seamless continuous SVG path for an authentic Korean manhwa
 * speech balloon (organic Clip Studio Paint superellipse + integrated curved tail).
 * ZERO broken seams, ZERO masked patches, ZERO rectangular chat-app look.
 */
function buildSeamlessOvalBalloonPath(
  w: number,
  h: number,
  pad: number,
  tail: NonNullable<DialogueBubble["tail"]>,
): string {
  const x0 = pad;
  const y0 = pad;
  const x1 = w - pad;
  const y1 = h - pad;
  const cx = w / 2;
  const cy = h / 2;
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  const k = 0.62;
  const tl = tail === "top-left";
  const tr = tail === "top-right";
  const bl = tail === "left";
  const br = tail === "right";
  const bc = tail === "center";
  const tailLen = Math.min(20, Math.max(13, h * 0.24));

  const pts: string[] = [];

  if (tr) {
    const txBase1 = cx + rx * 0.24;
    const txTip = cx + rx * 0.64;
    const txBase2 = cx + rx * 0.56;
    pts.push(`M ${cx.toFixed(1)},${y0.toFixed(1)}`);
    pts.push(`Q ${txBase1.toFixed(1)},${y0.toFixed(1)} ${txBase1.toFixed(1)},${(y0 + 1).toFixed(1)}`);
    pts.push(`Q ${(txBase1 + 6).toFixed(1)},${(y0 - tailLen * 0.55).toFixed(1)} ${txTip.toFixed(1)},${(y0 - tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 + 4).toFixed(1)},${(y0 - tailLen * 0.45).toFixed(1)} ${txBase2.toFixed(1)},${(y0 + ry * 0.1).toFixed(1)}`);
    pts.push(`C ${(x1 - rx * (1 - k) * 0.2).toFixed(1)},${(y0 + ry * 0.22).toFixed(1)} ${x1.toFixed(1)},${(cy - ry * k).toFixed(1)} ${x1.toFixed(1)},${cy.toFixed(1)}`);
  } else {
    pts.push(`M ${cx.toFixed(1)},${y0.toFixed(1)}`);
    pts.push(`C ${(cx + rx * k).toFixed(1)},${y0.toFixed(1)} ${x1.toFixed(1)},${(cy - ry * k).toFixed(1)} ${x1.toFixed(1)},${cy.toFixed(1)}`);
  }

  if (br) {
    const txBase1 = cx + rx * 0.56;
    const txTip = cx + rx * 0.66;
    const txBase2 = cx + rx * 0.24;
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(x1 - rx * (1 - k) * 0.25).toFixed(1)},${(y1 - ry * 0.2).toFixed(1)} ${txBase1.toFixed(1)},${(y1 - ry * 0.08).toFixed(1)}`);
    pts.push(`Q ${(txBase1 + 3).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${txTip.toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 + 10).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${txBase2.toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(cx + rx * 0.12).toFixed(1)},${y1.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)}`);
  } else if (bc) {
    const spread = Math.min(14, rx * 0.16);
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx + rx * k).toFixed(1)},${y1.toFixed(1)} ${(cx + spread).toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(cx + spread * 0.45).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${(cx - 1).toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(cx - spread * 0.18).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${(cx - spread * 0.85).toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
  } else {
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx + rx * k).toFixed(1)},${y1.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)}`);
  }

  if (bl) {
    const txBase1 = cx - rx * 0.24;
    const txTip = cx - rx * 0.66;
    const txBase2 = cx - rx * 0.56;
    pts.push(`Q ${(cx - rx * 0.12).toFixed(1)},${y1.toFixed(1)} ${txBase1.toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(txBase1 - 10).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${txTip.toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 - 3).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${txBase2.toFixed(1)},${(y1 - ry * 0.08).toFixed(1)}`);
    pts.push(`C ${(x0 + rx * (1 - k) * 0.25).toFixed(1)},${(y1 - ry * 0.2).toFixed(1)} ${x0.toFixed(1)},${(cy + ry * k).toFixed(1)} ${x0.toFixed(1)},${cy.toFixed(1)}`);
  } else {
    pts.push(`C ${(cx - rx * k).toFixed(1)},${y1.toFixed(1)} ${x0.toFixed(1)},${(cy + ry * k).toFixed(1)} ${x0.toFixed(1)},${cy.toFixed(1)}`);
  }

  if (tl) {
    const txBase1 = cx - rx * 0.56;
    const txTip = cx - rx * 0.64;
    const txBase2 = cx - rx * 0.24;
    pts.push(`C ${x0.toFixed(1)},${(cy - ry * k).toFixed(1)} ${(x0 + rx * (1 - k) * 0.2).toFixed(1)},${(y0 + ry * 0.22).toFixed(1)} ${txBase1.toFixed(1)},${(y0 + ry * 0.1).toFixed(1)}`);
    pts.push(`Q ${(txBase1 - 4).toFixed(1)},${(y0 - tailLen * 0.45).toFixed(1)} ${txTip.toFixed(1)},${(y0 - tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 - 6).toFixed(1)},${(y0 - tailLen * 0.55).toFixed(1)} ${txBase2.toFixed(1)},${(y0 + 1).toFixed(1)}`);
    pts.push(`Q ${(cx - rx * 0.12).toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y0.toFixed(1)}`);
  } else {
    pts.push(`C ${x0.toFixed(1)},${(cy - ry * k).toFixed(1)} ${(cx - rx * k).toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y0.toFixed(1)}`);
  }

  pts.push("Z");
  return pts.join(" ");
}

/**
 * Generates an authentic sharp irregular Korean manhwa shout/explosion starburst polygon.
 */
function buildShoutBurstPath(w: number, h: number, seedHash: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 2;
  const ry = h / 2 - 2;
  const spikes = 18;
  const total = spikes * 2;
  const d: string[] = [];
  for (let i = 0; i < total; i++) {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const isOuter = i % 2 === 0;
    const jitter = Math.sin(i * 4.7 + seedHash) * 0.08;
    const factor = isOuter ? 1.0 + jitter * 0.6 : 0.72 + jitter * 0.5;
    const px = cx + Math.cos(angle) * rx * factor;
    const py = cy + Math.sin(angle) * ry * factor;
    d.push(`${i === 0 ? "M" : "L"} ${px.toFixed(1)},${py.toFixed(1)}`);
  }
  d.push("Z");
  return d.join(" ");
}

/**
 * Generates delicate radiating speed-lines around a thought oval
 * (the signature Korean manhwa internal-monologue "flash" balloon).
 */
function buildThoughtFlashRays(w: number, h: number): string[] {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 3;
  const ry = h / 2 - 3;
  const rays: string[] = [];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const isLong = i % 3 === 0;
    const innerMul = isLong ? 0.8 : 0.88;
    const outerMul = isLong ? 1.04 : 0.99;
    const x1 = cx + Math.cos(angle) * rx * innerMul;
    const y1 = cy + Math.sin(angle) * ry * innerMul;
    const x2 = cx + Math.cos(angle) * rx * outerMul;
    const y2 = cy + Math.sin(angle) * ry * outerMul;
    rays.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} L ${x2.toFixed(1)},${y2.toFixed(1)}`);
  }
  return rays;
}

/**
 * Simple wavy dark-aura speech oval for tense/menacing dialogue in manhwa.
 */
function buildDarkAuraPath(w: number, h: number, seedHash: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 4;
  const ry = h / 2 - 4;
  const steps = 28;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const wave = 0.93 + Math.sin(i * 3.1 + seedHash) * 0.055;
    pts.push({
      x: cx + Math.cos(angle) * rx * wave,
      y: cy + Math.sin(angle) * ry * wave,
    });
  }
  let d = `M ${((pts[steps - 1].x + pts[0].x) / 2).toFixed(1)},${((pts[steps - 1].y + pts[0].y) / 2).toFixed(1)}`;
  for (let i = 0; i < steps; i++) {
    const next = pts[(i + 1) % steps];
    const mx = (pts[i].x + next.x) / 2;
    const my = (pts[i].y + next.y) / 2;
    d += ` Q ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  return d + " Z";
}

function useBoxSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, size };
}

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 97) * 0.37;
}

export function ComicBubble({
  bubble,
  theme = "dark",
  panelMood,
  panelLighting,
  panelAction,
  panelTimelineMode,
  languageMode = "ar",
  interactive = false,
  selected = false,
  onPointerDown,
}: ComicBubbleProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { ref, size } = useBoxSize<HTMLDivElement>();
  const seedHash = hashId(bubble.id);
  const display = getBubbleDisplayText(bubble, languageMode);
  const resolvedDir = getBubbleDirection(bubble, languageMode);
  const effectiveLang: "ar" | "en" = resolvedDir === "ltr" ? "en" : "ar";

  const moodTheme = resolveEffectiveBubbleTheme(
    bubble,
    {
      colorMood: panelMood,
      lighting: panelLighting,
      action: panelAction,
      canvasTheme: theme,
      timelineMode: panelTimelineMode,
    },
    languageMode,
  );

  const primaryFontFamily = effectiveLang === "en" ? moodTheme.fontEn : moodTheme.fontAr;

  const renderContent = () => (
    <>
      {bubble.showSpeaker && bubble.speaker ? (
        <span className={`font-bold opacity-75 ${display.isRtl ? "ml-1" : "mr-1"}`}>
          {bubble.speaker}:
        </span>
      ) : null}
      {display.primary}
      {display.secondary ? (
        <span
          dir="ltr"
          style={{
            fontFamily: moodTheme.fontEn,
            letterSpacing: moodTheme.letterSpacingEn,
          }}
          className="block mt-1 pt-1 border-t border-current/20 text-[0.82em] opacity-85 font-medium"
        >
          {display.secondary}
        </span>
      ) : null}
    </>
  );

  const rotation =
    typeof bubble.rotation === "number"
      ? bubble.rotation
      : bubble.kind === "sfx"
        ? -7
        : 0;

  const sizeClass =
    bubble.fontSize === "lg"
      ? "text-[14px] md:text-[16px]"
      : bubble.fontSize === "sm"
        ? "text-[11px] md:text-[12.5px]"
        : "text-[12.5px] md:text-[14px]";

  const basePosStyle: React.CSSProperties = {
    left: `${bubble.xPercent}%`,
    top: `${bubble.yPercent}%`,
    width: `${bubble.widthPercent}%`,
    transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
  };

  const cursorClass = interactive ? "cursor-move touch-none" : "";
  const selectRing = selected
    ? "ring-2 ring-accent ring-offset-2 ring-offset-transparent rounded-xl"
    : "";
  const fontStyle: React.CSSProperties = {
    fontFamily: primaryFontFamily,
    fontWeight: moodTheme.fontWeight,
    letterSpacing: effectiveLang === "en" ? moodTheme.letterSpacingEn : undefined,
  };

  /* ── 1. AUTHENTIC DYNAMIC MANHWA SFX ── */
  if (bubble.kind === "sfx") {
    const pal = moodTheme.sfxPalette;
    const svgFontSize =
      bubble.fontSize === "sm" ? "36px" : bubble.fontSize === "lg" ? "56px" : "46px";
    return (
      <div
        dir={resolvedDir}
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب المؤثر الصوتي لتحريكه بحرية" : undefined}
        className={`absolute select-none ${interactive ? "" : "pointer-events-none"} ${cursorClass} ${selectRing}`}
      >
        <svg
          viewBox="0 0 280 96"
          className="w-full h-auto overflow-visible"
          style={{ filter: "drop-shadow(0px 3px 4px rgba(0,0,0,0.65))" }}
          aria-label={display.primary}
        >
          <defs>
            <linearGradient id={`sfx-g-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={pal.top} />
              <stop offset="100%" stopColor={pal.bot} />
            </linearGradient>
          </defs>
          <text
            x="140"
            y="64"
            textAnchor="middle"
            direction={resolvedDir === "ltr" ? "ltr" : "rtl"}
            fill={`url(#sfx-g-${uid})`}
            stroke={pal.stroke}
            strokeWidth="7.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{ ...fontStyle, fontSize: svgFontSize, fontWeight: 700 }}
          >
            {display.primary}
          </text>
        </svg>
      </div>
    );
  }

  /* ── 2. AUTHENTIC MANHWA NARRATION (Mood-tinted caption card OR dramatic void float) ── */
  if (bubble.kind === "narration") {
    if (moodTheme.isVoidNarration) {
      return (
        <div
          dir={resolvedDir}
          style={{
            ...basePosStyle,
            ...fontStyle,
            color: moodTheme.text,
            textShadow: moodTheme.glowShadow,
          }}
          onPointerDown={onPointerDown}
          title={interactive ? "اسحب نص السرد لتحريكه بحرية" : undefined}
          className={`absolute select-none px-2 py-1 text-center font-semibold leading-[1.7] whitespace-pre-line text-balance ${sizeClass === "text-[11px] md:text-[12.5px]" ? "text-[12.5px] md:text-[13.5px]" : "text-[13.5px] md:text-[15.5px]"} ${cursorClass} ${selectRing}`}
        >
          {renderContent()}
        </div>
      );
    }

    return (
      <div
        dir={resolvedDir}
        style={{
          ...basePosStyle,
          ...fontStyle,
          background: moodTheme.fill,
          color: moodTheme.text,
          border: `1.8px solid ${moodTheme.stroke}`,
          boxShadow: moodTheme.glowShadow,
        }}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب صندوق السرد لتحريكه بحرية" : undefined}
        className={`absolute select-none px-3.5 py-2 text-center font-semibold leading-[1.55] whitespace-pre-line rounded-[3px] text-balance ${sizeClass} ${cursorClass} ${selectRing}`}
      >
        {renderContent()}
      </div>
    );
  }

  /* ── 3. AUTHENTIC MANHWA INTERNAL MONOLOGUE (Mood-tinted Radial-Line Flash Oval or Whisper) ── */
  if (bubble.kind === "thought" && moodTheme.shape !== "whisper-dashed") {
    const rays = size.w > 0 && size.h > 0 ? buildThoughtFlashRays(size.w, size.h) : [];

    return (
      <div
        ref={ref}
        dir={resolvedDir}
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة التفكير الداخلي لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-6 py-4 flex items-center justify-center"
          style={{ filter: `drop-shadow(${moodTheme.glowShadow})` }}
        >
          {size.w > 0 && size.h > 0 ? (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <ellipse
                cx={size.w / 2}
                cy={size.h / 2}
                rx={Math.max(10, size.w / 2 - 4)}
                ry={Math.max(10, size.h / 2 - 4)}
                fill={moodTheme.fill}
              />
              {rays.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  stroke={moodTheme.stroke}
                  strokeWidth={i % 3 === 0 ? "1.35" : "0.95"}
                  strokeLinecap="round"
                />
              ))}
            </svg>
          ) : (
            <div
              className="absolute inset-0 rounded-[50%]"
              style={{
                background: moodTheme.fill,
                border: `1.8px solid ${moodTheme.stroke}`,
              }}
            />
          )}
          <div
            style={{ ...fontStyle, color: moodTheme.text }}
            className={`relative z-10 text-center leading-[1.45] whitespace-pre-line font-medium text-balance ${sizeClass}`}
          >
            {renderContent()}
          </div>
        </div>
      </div>
    );
  }

  /* ── 4. EXPRESSIVE MOOD-ADAPTIVE SPEECH / WHISPER / SHOUT / HUD BALLOONS ── */
  const tail = bubble.tail || "none";

  // 4A. DRAMATIC MANHWA SHOUT STARBURST
  if (moodTheme.shape === "shout-burst") {
    const burstPath =
      size.w > 0 && size.h > 0 ? buildShoutBurstPath(size.w, size.h, seedHash) : "";
    return (
      <div
        ref={ref}
        dir={resolvedDir}
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة الصرخة لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-7 py-5 flex items-center justify-center"
          style={{ filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.42))" }}
        >
          {burstPath && (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <path
                d={burstPath}
                fill={moodTheme.fill}
                stroke={moodTheme.stroke}
                strokeWidth="2.5"
                strokeLinejoin="miter"
              />
            </svg>
          )}
          <div
            style={{ ...fontStyle, color: moodTheme.text }}
            className={`relative z-10 text-center font-extrabold whitespace-pre-line leading-[1.36] text-balance ${sizeClass}`}
          >
            {renderContent()}
          </div>
        </div>
      </div>
    );
  }

  // 4B. KOREAN RPG / SYSTEM STATUS WINDOW
  if (moodTheme.shape === "electronic-hud") {
    return (
      <div
        dir={resolvedDir}
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب نافذة النظام لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          style={{
            background: moodTheme.fill,
            borderColor: moodTheme.stroke,
            color: moodTheme.text,
            boxShadow: moodTheme.glowShadow,
            ...fontStyle,
          }}
          className={`relative border-[1.8px] rounded-[4px] px-4 py-3 text-center font-semibold whitespace-pre-line leading-[1.5] text-balance backdrop-blur-[4px] ${sizeClass}`}
        >
          <span
            style={{ borderColor: moodTheme.stroke }}
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 border-t-2 border-r-2 pointer-events-none"
          />
          <span
            style={{ borderColor: moodTheme.stroke }}
            className="absolute -top-0.5 -left-0.5 w-2.5 h-2.5 border-t-2 border-l-2 pointer-events-none"
          />
          <span
            style={{ borderColor: moodTheme.stroke }}
            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 border-b-2 border-r-2 pointer-events-none"
          />
          <span
            style={{ borderColor: moodTheme.stroke }}
            className="absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 border-b-2 border-l-2 pointer-events-none"
          />
          {renderContent()}
        </div>
      </div>
    );
  }

  // 4C. MENACING DARK AURA BALLOON
  if (moodTheme.shape === "pointed-dark" && tail === "none") {
    const auraPath =
      size.w > 0 && size.h > 0 ? buildDarkAuraPath(size.w, size.h, seedHash) : "";
    return (
      <div
        ref={ref}
        dir={resolvedDir}
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة التوتر لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-5 py-3.5 flex items-center justify-center"
          style={{ filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.65))" }}
        >
          {auraPath && (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <path
                d={auraPath}
                fill={moodTheme.fill}
                stroke={moodTheme.stroke}
                strokeWidth="2.0"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <div
            style={{ ...fontStyle, color: moodTheme.text }}
            className={`relative z-10 text-center font-bold whitespace-pre-line leading-[1.46] text-balance ${sizeClass}`}
          >
            {renderContent()}
          </div>
        </div>
      </div>
    );
  }

  // 4D. WHISPER / CLASSIC / MOOD-TINTED SINGLE-PATH SVG MANHWA OVAL BALLOON
  const pathD =
    size.w > 0 && size.h > 0
      ? buildSeamlessOvalBalloonPath(size.w, size.h, 2, tail)
      : "";
  const isWhisper = moodTheme.shape === "whisper-dashed";

  return (
    <div
      ref={ref}
      dir={resolvedDir}
      style={basePosStyle}
      onPointerDown={onPointerDown}
      title={interactive ? "اسحب فقاعة الحوار لتحريكها بحرية" : undefined}
      className={`absolute select-none ${cursorClass} ${selectRing}`}
    >
      <div
        className="relative px-5 py-3.5 flex items-center justify-center"
        style={{
          filter: isWhisper
            ? "drop-shadow(0 2px 6px rgba(0,0,0,0.22))"
            : "drop-shadow(0 3px 9px rgba(0,0,0,0.34))",
        }}
      >
        {pathD ? (
          <svg
            width={size.w}
            height={size.h}
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="absolute inset-0 overflow-visible pointer-events-none"
            aria-hidden="true"
          >
            <path
              d={pathD}
              fill={moodTheme.fill}
              stroke={moodTheme.stroke}
              strokeWidth={moodTheme.strokeWidth}
              strokeDasharray={moodTheme.strokeDasharray}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <div
            className="absolute inset-0 rounded-[50%]"
            style={{
              background: moodTheme.fill,
              border: `${moodTheme.strokeWidth}px ${isWhisper ? "dashed" : "solid"} ${moodTheme.stroke}`,
            }}
          />
        )}
        <div
          style={{ ...fontStyle, color: moodTheme.text }}
          className={`relative z-10 text-center whitespace-pre-line leading-[1.46] text-balance ${isWhisper ? "font-medium opacity-95" : "font-semibold"} ${sizeClass}`}
        >
          {renderContent()}
        </div>
      </div>
    </div>
  );
}
