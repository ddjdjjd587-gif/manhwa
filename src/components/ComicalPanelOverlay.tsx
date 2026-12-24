import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getBubbleDirection, getBubbleDisplayText } from "../lib/bilingualBubbles";
import {
  resolveEffectiveBubbleTheme,
  type EffectiveBubbleTheme,
  type PanelMoodContext,
} from "../lib/bubbleMoodEngine";
import {
  buildManhwaSuperellipsePath,
  buildManhwaTailPath,
  buildThoughtDots,
  resolveDefaultTailTargetPct,
} from "../lib/manhwaBalloonPath";
import {
  buildAbyssVortexPath,
  buildClockworkTicks,
  buildImpactBurstPath,
  buildOminousSpikeRingPaths,
  buildPetalBokehDots,
  buildSunburstHaloPaths,
  getBubblePresetById,
  type BubbleStylePresetSpec,
} from "../lib/manhwaBubbleLibrary";
import type {
  DialogueBubble,
  LanguageMode,
  ScreenOverlaySpec,
  TimelineMode,
} from "../types/studio";
import { ComicBubble } from "./ComicBubble";
import { ScreenOverlayLayer } from "./ScreenOverlayLayer";

interface ComicalPanelOverlayProps {
  bubbles: DialogueBubble[];
  screenOverlays?: ScreenOverlaySpec[];
  panelMood?: string;
  panelLighting?: string;
  panelAction?: string;
  panelTimelineMode?: TimelineMode;
  languageMode?: LanguageMode;
  theme?: "dark" | "white" | "sepia";
  paperGrain?: boolean;
  interactive?: boolean;
  selectedOverlayId?: string | null;
  onOverlayPointerDown?: (overlay: ScreenOverlaySpec, e: React.PointerEvent) => void;
  onBubblePointerDown?: (
    bubble: DialogueBubble,
    e: React.PointerEvent<HTMLDivElement>,
  ) => void;
  onBubbleTailPointerDown?: (
    bubble: DialogueBubble,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => void;
}

/**
 * Determines whether a bubble uses the unified crisp Korean manhwa SVG balloon
 * engine (including all 12 curated presets) vs legacy floating overlays.
 */
function isManhwaSvgManaged(b: DialogueBubble, moodTheme: EffectiveBubbleTheme): boolean {
  if (b.stylePresetId && getBubblePresetById(b.stylePresetId)) return true;
  if (b.kind === "sfx") return false;
  if (moodTheme.shape === "electronic-hud") return false;
  if (moodTheme.shape === "void-float") return false;
  if (moodTheme.shape === "whisper-dashed") return false;
  if (moodTheme.shape === "shout-burst") return false;
  if (moodTheme.shape === "pointed-dark" && (!b.tail || b.tail === "none")) return false;
  if (
    b.kind === "thought" &&
    typeof b.tailTargetX !== "number" &&
    (!b.tail || b.tail === "none")
  ) {
    return false;
  }
  return true;
}

function resolveManhwaPaperColors(
  b: DialogueBubble,
  moodTheme: EffectiveBubbleTheme,
  canvasTheme?: "dark" | "white" | "sepia",
  preset?: BubbleStylePresetSpec,
): { fill: string; stroke: string; text: string; accent?: string } {
  if (preset) {
    if (b.bubbleFill === "dark" && !preset.isDarkSurface) {
      return { fill: "#111622", stroke: preset.accent || "#d9c292", text: "#faf7f0", accent: preset.accent };
    }
    if (b.bubbleFill === "ivory" && !preset.isDarkSurface) {
      return { fill: "#faf7f0", stroke: preset.stroke, text: preset.text, accent: preset.accent };
    }
    if (b.bubbleFill === "tint") {
      return { fill: moodTheme.fill, stroke: preset.stroke, text: moodTheme.text, accent: preset.accent };
    }
    return { fill: preset.fill, stroke: preset.stroke, text: preset.text, accent: preset.accent };
  }

  const hasExplicitPalette = Boolean(b.palette && b.palette !== "auto");
  const wantsDark =
    b.bubbleFill === "dark" ||
    b.bubbleStyle === "dark" ||
    (hasExplicitPalette && b.palette === "ink");

  if (wantsDark) {
    return { fill: "#111622", stroke: "#d9c292", text: "#faf7f0" };
  }
  if (b.bubbleFill === "tint" || hasExplicitPalette) {
    return {
      fill: moodTheme.fill,
      stroke: moodTheme.stroke,
      text: moodTheme.text,
    };
  }
  if (b.kind === "narration") {
    return {
      fill: canvasTheme === "sepia" ? "#fbf5e8" : "#fcfbf8",
      stroke: "#181d27",
      text: "#141820",
    };
  }
  if (b.bubbleFill === "ivory" || canvasTheme === "sepia") {
    return {
      fill: "#faf7f0",
      stroke: "#181d27",
      text: "#141820",
    };
  }
  return {
    fill: "#ffffff",
    stroke: "#161b24",
    text: "#141820",
  };
}

interface MeasuredBox {
  w: number;
  h: number;
  left: number;
  top: number;
}

interface ManhwaBalloonItemProps {
  bubble: DialogueBubble;
  moodTheme: EffectiveBubbleTheme;
  canvasTheme?: "dark" | "white" | "sepia";
  languageMode: LanguageMode;
  interactive: boolean;
  panelSize: { w: number; h: number };
  onPointerDown?: (bubble: DialogueBubble, e: React.PointerEvent<HTMLDivElement>) => void;
}

function ManhwaBalloonItem({
  bubble,
  moodTheme,
  canvasTheme,
  languageMode,
  interactive,
  panelSize,
  onPointerDown,
}: ManhwaBalloonItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<MeasuredBox>({ w: 120, h: 60, left: 0, top: 0 });

  const preset = getBubblePresetById(bubble.stylePresetId);
  const ornament = preset?.ornament || "none";

  const display = getBubbleDisplayText(bubble, languageMode);
  const resolvedDir = getBubbleDirection(bubble, languageMode);
  const effectiveLang: "ar" | "en" = resolvedDir === "ltr" ? "en" : "ar";
  const primaryFont = preset
    ? effectiveLang === "en"
      ? preset.fontEn
      : preset.fontAr
    : effectiveLang === "en"
      ? moodTheme.fontEn
      : moodTheme.fontAr;
  const colors = resolveManhwaPaperColors(bubble, moodTheme, canvasTheme, preset);
  const rot = typeof bubble.rotation === "number" ? bubble.rotation : 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next: MeasuredBox = {
        w: Math.max(52, el.offsetWidth),
        h: Math.max(38, el.offsetHeight),
        left: el.offsetLeft,
        top: el.offsetTop,
      };
      setBox((prev) =>
        Math.abs(prev.w - next.w) > 0.5 ||
        Math.abs(prev.h - next.h) > 0.5 ||
        Math.abs(prev.left - next.left) > 0.5 ||
        Math.abs(prev.top - next.top) > 0.5
          ? next
          : prev,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    display.primary,
    display.secondary,
    bubble.xPercent,
    bubble.yPercent,
    bubble.widthPercent,
    bubble.fontSize,
    bubble.stylePresetId,
    panelSize.w,
    panelSize.h,
  ]);

  const isRectBox =
    bubble.kind === "narration" &&
    ornament !== "ominous-spikes" &&
    ornament !== "golden-sunburst" &&
    ornament !== "petal-bokeh" &&
    ornament !== "clockwork-ticks" &&
    ornament !== "abyss-vortex" &&
    ornament !== "impact-burst" ||
    ornament === "double-rule" ||
    ornament === "glass-hud" ||
    ornament === "dossier-stamp" ||
    ornament === "void-scrim";

  const isThought =
    (bubble.kind === "thought" || ornament === "petal-bokeh") && !isRectBox;
  const effectiveTail =
    isRectBox ||
    ornament === "ominous-spikes" ||
    ornament === "impact-burst" ||
    ornament === "golden-sunburst" ||
    ornament === "abyss-vortex"
      ? "none"
      : bubble.tail || (isThought ? "center" : "none");
  const hasTail = effectiveTail !== "none" && panelSize.w > 20 && panelSize.h > 20;

  const tailDefaults = resolveDefaultTailTargetPct(bubble);
  const targetPctX =
    typeof bubble.tailTargetX === "number" ? bubble.tailTargetX : tailDefaults.tx;
  const targetPctY =
    typeof bubble.tailTargetY === "number" ? bubble.tailTargetY : tailDefaults.ty;
  const localTx = (targetPctX / 100) * panelSize.w - box.left;
  const localTy = (targetPctY / 100) * panelSize.h - box.top;

  const strokeW = preset ? preset.strokeWidth : isRectBox ? 1.45 : isThought ? 1.5 : 1.65;
  const inset = Math.max(1.5, strokeW);
  const bodyPath =
    ornament === "ominous-spikes"
      ? buildOminousSpikeRingPaths(box.w, box.h, bubble.id).innerOval
      : ornament === "abyss-vortex"
        ? buildAbyssVortexPath(box.w, box.h, bubble.id)
        : ornament === "impact-burst"
          ? buildImpactBurstPath(box.w, box.h, bubble.id).burstPath
          : isRectBox
            ? null
            : buildManhwaSuperellipsePath(box.w, box.h, inset, isThought ? 2.15 : 2.3);

  const spikeRing =
    ornament === "ominous-spikes" ? buildOminousSpikeRingPaths(box.w, box.h, bubble.id) : null;
  const sunburst = ornament === "golden-sunburst" ? buildSunburstHaloPaths(box.w, box.h) : null;
  const impactTicks =
    ornament === "impact-burst" ? buildImpactBurstPath(box.w, box.h, bubble.id).speedTicks : null;
  const petalDots =
    ornament === "petal-bokeh" ? buildPetalBokehDots(box.w, box.h, bubble.id) : null;
  const clockTicks = ornament === "clockwork-ticks" ? buildClockworkTicks(box.w, box.h) : null;

  const tailPaths =
    hasTail && !isThought && bodyPath
      ? buildManhwaTailPath(box.w, box.h, inset, {
          tx: localTx,
          ty: localTy,
          curve: bubble.tailCurve,
        })
      : null;
  const thoughtDots =
    hasTail && isThought
      ? buildThoughtDots(box.w, box.h, { tx: localTx, ty: localTy })
      : [];

  const fontSizeCls =
    bubble.fontSize === "lg"
      ? "text-[14px] md:text-[15.5px]"
      : bubble.fontSize === "sm"
        ? "text-[11px] md:text-[12px]"
        : "text-[12.5px] md:text-[13.5px]";

  const padCls =
    ornament === "ominous-spikes" || ornament === "impact-burst"
      ? "px-6 py-4"
      : ornament === "golden-sunburst" || isThought
        ? "px-5 py-3.5"
        : isRectBox
          ? "px-4 py-2.5"
          : "px-4.5 py-3";

  const hasGradientSurface =
    (preset?.id === "noir-abyss" ||
      preset?.id === "glass-hud" ||
      preset?.id === "golden-sunburst" ||
      preset?.id === "sifr-dossier" ||
      preset?.id === "editorial-caption") &&
    bubble.bubbleFill !== "tint" &&
    bubble.bubbleFill !== "ivory";
  const gradDomId = `sifr-bgrad-${bubble.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const surfaceFill = hasGradientSurface ? `url(#${gradDomId})` : colors.fill;

  const filterShadow = preset
    ? ornament === "void-scrim"
      ? undefined
      : `drop-shadow(${preset.glowShadow.split(",")[0].trim()})`
    : isRectBox
      ? "drop-shadow(0 2px 6px rgba(10,15,28,0.14))"
      : "drop-shadow(0 3px 10px rgba(10,15,28,0.16))";

  return (
    <div
      ref={ref}
      data-sifr-bubble-id={bubble.id}
      data-bubble-preset={preset?.id || "classic-oval"}
      dir={resolvedDir}
      onPointerDown={(e) => {
        if (interactive && onPointerDown) {
          onPointerDown(bubble, e);
        }
      }}
      style={{
        position: "absolute",
        left: `${bubble.xPercent}%`,
        top: `${bubble.yPercent}%`,
        width: `${bubble.widthPercent}%`,
        zIndex: 4,
        color: colors.text,
        fontFamily: primaryFont,
        fontWeight: preset ? preset.fontWeight : 600,
        letterSpacing: effectiveLang === "en" ? moodTheme.letterSpacingEn : undefined,
        transform: rot !== 0 ? `rotate(${rot}deg)` : undefined,
        filter: filterShadow,
        textShadow: ornament === "void-scrim" ? preset?.glowShadow : undefined,
      }}
      className={`text-center whitespace-pre-line text-balance leading-[1.56] select-none min-w-[82px] ${fontSizeCls} ${padCls} ${
        interactive ? "pointer-events-auto cursor-move touch-none" : "pointer-events-none"
      }`}
    >
      {/* Pure Zero-Flicker Vector SVG Balloon & Ornamental Layer */}
      {ornament !== "void-scrim" && (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${box.w} ${box.h}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ overflow: "visible", zIndex: 0 }}
        >
          {hasGradientSurface && (
            <defs>
              <linearGradient id={gradDomId} x1="0" y1="0" x2="0" y2="1">
                {preset?.id === "noir-abyss" && (
                  <>
                    <stop offset="0%" stopColor="#131b33" />
                    <stop offset="100%" stopColor="#070a14" />
                  </>
                )}
                {preset?.id === "glass-hud" && (
                  <>
                    <stop offset="0%" stopColor="rgba(12, 36, 70, 0.93)" />
                    <stop offset="100%" stopColor="rgba(6, 17, 36, 0.88)" />
                  </>
                )}
                {preset?.id === "golden-sunburst" && (
                  <>
                    <stop offset="0%" stopColor="#fffef8" />
                    <stop offset="100%" stopColor="#fef3c7" />
                  </>
                )}
                {preset?.id === "sifr-dossier" && (
                  <>
                    <stop offset="0%" stopColor="rgba(28, 31, 40, 0.96)" />
                    <stop offset="100%" stopColor="rgba(15, 17, 23, 0.94)" />
                  </>
                )}
                {preset?.id === "editorial-caption" && (
                  <>
                    <stop offset="0%" stopColor="#fcf8ee" />
                    <stop offset="100%" stopColor="#f2e6cf" />
                  </>
                )}
              </linearGradient>
            </defs>
          )}
          {/* Ominous radial black spike burst behind crisp white oval */}
          {spikeRing &&
            spikeRing.spikePaths.map((d, idx) => (
              <path key={idx} d={d} fill={colors.accent || colors.stroke} stroke="none" />
            ))}

          {/* RoFan golden sunburst halo rays + diamond sparkles */}
          {sunburst && (
            <g opacity={0.72}>
              {sunburst.rays.map((d, idx) => (
                <path
                  key={idx}
                  d={d}
                  stroke={colors.accent || "#eab308"}
                  strokeWidth={idx % 2 === 0 ? 1.5 : 0.9}
                  strokeLinecap="round"
                />
              ))}
              {sunburst.sparkles.map((sp, idx) => (
                <path
                  key={`sp-${idx}`}
                  d={`M ${sp.cx},${sp.cy - sp.r * 1.4} L ${sp.cx + sp.r * 0.45},${sp.cy - sp.r * 0.45} L ${sp.cx + sp.r * 1.4},${sp.cy} L ${sp.cx + sp.r * 0.45},${sp.cy + sp.r * 0.45} L ${sp.cx},${sp.cy + sp.r * 1.4} L ${sp.cx - sp.r * 0.45},${sp.cy + sp.r * 0.45} L ${sp.cx - sp.r * 1.4},${sp.cy} L ${sp.cx - sp.r * 0.45},${sp.cy - sp.r * 0.45} Z`}
                  fill={colors.accent || "#eab308"}
                />
              ))}
            </g>
          )}

          {/* Impact action speed ticks */}
          {impactTicks &&
            impactTicks.map((d, idx) => (
              <path
                key={idx}
                d={d}
                stroke={colors.accent || colors.stroke}
                strokeWidth={1.6}
                strokeLinecap="round"
                opacity={0.78}
              />
            ))}

          {/* Dream pastel bokeh/petal halo dots */}
          {petalDots &&
            petalDots.map((dot, idx) => (
              <circle
                key={idx}
                cx={dot.cx}
                cy={dot.cy}
                r={dot.r}
                fill={colors.accent || "#f9a8d4"}
                opacity={dot.o}
              />
            ))}

          {isRectBox ? (
            <>
              <rect
                x={inset / 2}
                y={inset / 2}
                width={Math.max(4, box.w - inset)}
                height={Math.max(4, box.h - inset)}
                rx={ornament === "glass-hud" ? 4 : 2}
                ry={ornament === "glass-hud" ? 4 : 2}
                fill={surfaceFill}
                stroke={colors.stroke}
                strokeWidth={strokeW}
              />
              {/* Double-ruled editorial parchment inner frame */}
              {ornament === "double-rule" && (
                <>
                  <rect
                    x={5}
                    y={5}
                    width={Math.max(4, box.w - 10)}
                    height={Math.max(4, box.h - 10)}
                    rx={1}
                    fill="none"
                    stroke={colors.accent || colors.stroke}
                    strokeWidth={0.85}
                    opacity={0.82}
                  />
                  {[
                    [4, 4],
                    [box.w - 4, 4],
                    [4, box.h - 4],
                    [box.w - 4, box.h - 4],
                  ].map(([cx, cy], idx) => (
                    <circle key={idx} cx={cx} cy={cy} r={1.8} fill={colors.accent || colors.stroke} />
                  ))}
                </>
              )}
              {/* Holographic Glass HUD corner brackets */}
              {ornament === "glass-hud" && (
                <g stroke={colors.accent || colors.stroke} strokeWidth={2.2} fill="none">
                  <path d={`M 0,10 L 0,0 L 10,0`} />
                  <path d={`M ${box.w - 10},0 L ${box.w},0 L ${box.w},10`} />
                  <path d={`M 0,${box.h - 10} L 0,${box.h} L 10,${box.h}`} />
                  <path d={`M ${box.w - 10},${box.h} L ${box.w},${box.h} L ${box.w},${box.h - 10}`} />
                </g>
              )}
              {/* Sifr signature Case-File Dossier brass top rail & corner notch */}
              {ornament === "dossier-stamp" && (
                <g>
                  <line
                    x1={0}
                    y1={3.5}
                    x2={box.w}
                    y2={3.5}
                    stroke={colors.accent || "#f59e0b"}
                    strokeWidth={2.2}
                    opacity={0.85}
                  />
                  <line
                    x1={8}
                    y1={box.h - 4}
                    x2={box.w - 8}
                    y2={box.h - 4}
                    stroke={colors.accent || "#f59e0b"}
                    strokeWidth={0.75}
                    strokeDasharray="3 3"
                    opacity={0.55}
                  />
                </g>
              )}
            </>
          ) : (
            <>
              {tailPaths && (
                <>
                  <path
                    d={tailPaths.tailStrokePath}
                    fill="none"
                    stroke={colors.stroke}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d={tailPaths.tailFillPath} fill={surfaceFill} stroke="none" />
                </>
              )}
              {bodyPath && (
                <path
                  d={bodyPath}
                  fill={surfaceFill}
                  stroke={colors.stroke}
                  strokeWidth={strokeW}
                  strokeDasharray={preset?.strokeDasharray}
                  strokeLinejoin={ornament === "impact-burst" ? "miter" : "round"}
                />
              )}
              {/* Double gold inner rim for RoFan Golden Sunburst */}
              {ornament === "golden-sunburst" && (
                <path
                  d={buildManhwaSuperellipsePath(box.w, box.h, inset + 4.5, 2.25)}
                  fill="none"
                  stroke={colors.accent || "#eab308"}
                  strokeWidth={0.85}
                  opacity={0.7}
                />
              )}
              {/* Subtle brass clockwork dial ticks */}
              {clockTicks &&
                clockTicks.map((d, idx) => (
                  <path
                    key={idx}
                    d={d}
                    stroke={colors.accent || "#b45309"}
                    strokeWidth={idx % 3 === 0 ? 1.5 : 0.9}
                    strokeLinecap="round"
                    opacity={0.75}
                  />
                ))}
              {tailPaths && (
                <path d={tailPaths.tailFillPath} fill={surfaceFill} stroke="none" />
              )}
              {tailPaths && (
                <path
                  d={tailPaths.tailStrokePath}
                  fill="none"
                  stroke={colors.stroke}
                  strokeWidth={strokeW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {thoughtDots.map((dot, idx) => (
                <circle
                  key={idx}
                  cx={dot.cx}
                  cy={dot.cy}
                  r={dot.r}
                  fill={surfaceFill}
                  stroke={colors.stroke}
                  strokeWidth={strokeW * 0.9}
                />
              ))}
            </>
          )}
        </svg>
      )}

      {/* Subtle dark atmospheric scrim behind borderless Silent Void narration */}
      {ornament === "void-scrim" && (
        <div
          aria-hidden="true"
          className="absolute -inset-x-3 -inset-y-2 rounded-full pointer-events-none"
          style={{
            background: "radial-gradient(ellipse at center, rgba(6,8,14,0.72) 0%, rgba(6,8,14,0) 74%)",
            zIndex: 0,
          }}
        />
      )}

      {/* Bubble typography centered cleanly above SVG fill */}
      <div className="relative z-10">
        {ornament === "dossier-stamp" && (
          <div className="text-[9px] tracking-[0.14em] uppercase opacity-75 font-mono mb-0.5 text-amber-400">
            CASE NOTE · {bubble.speaker || "ARCHIVE"}
          </div>
        )}
        {bubble.showSpeaker && bubble.speaker && ornament !== "dossier-stamp" ? (
          <span
            className={`font-bold opacity-65 text-[0.86em] ${
              display.isRtl ? "ml-1" : "mr-1"
            }`}
          >
            {bubble.speaker}:
          </span>
        ) : null}
        {display.primary}
        {display.secondary ? (
          <span
            dir="ltr"
            style={{
              fontFamily: preset ? preset.fontEn : moodTheme.fontEn,
              letterSpacing: moodTheme.letterSpacingEn,
            }}
            className="block mt-1 pt-1 border-t border-current/15 text-[0.8em] opacity-80 font-medium leading-[1.35]"
          >
            {display.secondary}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ComicalPanelOverlay({
  bubbles,
  screenOverlays,
  panelMood,
  panelLighting,
  panelAction,
  panelTimelineMode,
  languageMode = "ar",
  theme = "dark",
  paperGrain = false,
  interactive = false,
  selectedOverlayId,
  onOverlayPointerDown,
  onBubblePointerDown,
  onBubbleTailPointerDown,
}: ComicalPanelOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [panelSize, setPanelSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setPanelSize((prev) =>
        Math.abs(prev.w - w) > 1 || Math.abs(prev.h - h) > 1 ? { w, h } : prev,
      );
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const panelCtx: PanelMoodContext = {
    colorMood: panelMood,
    lighting: panelLighting,
    action: panelAction,
    canvasTheme: theme,
    timelineMode: panelTimelineMode,
  };

  const resolvedMap = new Map<string, EffectiveBubbleTheme>();
  for (const b of bubbles) {
    resolvedMap.set(b.id, resolveEffectiveBubbleTheme(b, panelCtx, languageMode));
  }

  const managedBubbles = bubbles.filter((b) => isManhwaSvgManaged(b, resolvedMap.get(b.id)!));
  const overlayBubbles = bubbles.filter((b) => !isManhwaSvgManaged(b, resolvedMap.get(b.id)!));

  // Build delicate linked-sequence bridges between consecutive linked bubbles
  const linkedBridges: Array<{ x1: number; y1: number; x2: number; y2: number; stroke: string }> = [];
  for (let i = 0; i < managedBubbles.length - 1; i++) {
    const curr = managedBubbles[i];
    const next = managedBubbles[i + 1];
    if (
      curr.stylePresetId === "linked-sequence" ||
      next.stylePresetId === "linked-sequence" ||
      curr.linkedToNext
    ) {
      const p1x = curr.xPercent + curr.widthPercent * 0.5;
      const p1y = curr.yPercent + 9;
      const p2x = next.xPercent + next.widthPercent * 0.5;
      const p2y = next.yPercent + 4;
      linkedBridges.push({
        x1: p1x,
        y1: p1y,
        x2: p2x,
        y2: p2y,
        stroke: getBubblePresetById(curr.stylePresetId)?.stroke || "#1e293b",
      });
    }
  }

  return (
    <div ref={containerRef} className="absolute inset-0 pointer-events-none">
      {/* Subtle editorial paper/film grain unifying panel artwork and vector balloons */}
      {paperGrain && (
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ opacity: 0.055, mixBlendMode: "overlay", zIndex: 15 }}
        >
          <filter id="sifr-paper-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#sifr-paper-grain)" />
        </svg>
      )}

      {/* Delicate linked-sequence connecting bridges */}
      {linkedBridges.length > 0 && (
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 3 }}
        >
          {linkedBridges.map((br, idx) => (
            <g key={idx}>
              <line
                x1={br.x1}
                y1={br.y1}
                x2={br.x2}
                y2={br.y2}
                stroke={br.stroke}
                strokeWidth={2.2}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={br.x1}
                y1={br.y1}
                x2={br.x2}
                y2={br.y2}
                stroke="#ffffff"
                strokeWidth={1.3}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
        </svg>
      )}

      {/* Unified crisp Korean manhwa vector balloon stage (all 12 presets) */}
      <div className="absolute inset-0" data-bubble-engine="sifr-manhwa-svg">
        {managedBubbles.map((b) => (
          <ManhwaBalloonItem
            key={b.id}
            bubble={b}
            moodTheme={resolvedMap.get(b.id)!}
            canvasTheme={theme}
            languageMode={languageMode}
            interactive={interactive}
            panelSize={panelSize}
            onPointerDown={onBubblePointerDown}
          />
        ))}
      </div>

      {/* Interactive draggable tail-aim dots */}
      {interactive &&
        onBubbleTailPointerDown &&
        managedBubbles.map((b) => {
          const preset = getBubblePresetById(b.stylePresetId);
          const noTailOrnament =
            preset?.ornament === "ominous-spikes" ||
            preset?.ornament === "golden-sunburst" ||
            preset?.ornament === "impact-burst" ||
            preset?.ornament === "glass-hud" ||
            preset?.ornament === "double-rule" ||
            preset?.ornament === "dossier-stamp" ||
            preset?.ornament === "void-scrim";
          const hasTail =
            b.kind !== "narration" &&
            !noTailOrnament &&
            (b.bubbleStyle || "classic") !== "shout" &&
            Boolean(b.tail && b.tail !== "none");
          if (!hasTail) return null;
          const defaults = resolveDefaultTailTargetPct(b);
          const tx = typeof b.tailTargetX === "number" ? b.tailTargetX : defaults.tx;
          const ty = typeof b.tailTargetY === "number" ? b.tailTargetY : defaults.ty;
          return (
            <button
              key={`tail-handle-${b.id}`}
              type="button"
              title="اسحب لتوجيه ذيل الفقاعة نحو فم الشخصية"
              aria-label="توجيه ذيل الفقاعة"
              onPointerDown={(e) => {
                e.stopPropagation();
                onBubbleTailPointerDown(b, e);
              }}
              style={{ left: `${tx}%`, top: `${ty}%`, zIndex: 20 }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 shadow-md pointer-events-auto cursor-grab active:cursor-grabbing hover:scale-125 transition-transform"
            />
          );
        })}

      {/* Code-rendered crisp Arabic/English Screen, Document, Clock & CCTV Overlays */}
      {screenOverlays && screenOverlays.length > 0 && (
        <ScreenOverlayLayer
          overlays={screenOverlays}
          languageMode={languageMode}
          interactive={interactive}
          selectedId={selectedOverlayId}
          onOverlayPointerDown={onOverlayPointerDown}
        />
      )}

      {/* Specialized Legacy Floating Overlays: SFX, Void Narration, Dashed Whispers, Starburst Shouts, HUD Windows */}
      {overlayBubbles.map((b) => (
        <ComicBubble
          key={b.id}
          bubble={b}
          theme={theme}
          panelMood={panelMood}
          panelLighting={panelLighting}
          panelAction={panelAction}
          panelTimelineMode={panelTimelineMode}
          languageMode={languageMode}
          interactive={interactive}
          onPointerDown={(e) => {
            if (interactive && onBubblePointerDown) {
              onBubblePointerDown(b, e);
            }
          }}
        />
      ))}
    </div>
  );
}
