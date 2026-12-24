import { Sparkles } from "lucide-react";
import {
  MANHWA_BUBBLE_PRESETS,
  suggestBubblePresetForContext,
  type BubbleStylePresetSpec,
} from "../lib/manhwaBubbleLibrary";
import type {
  BubbleStylePresetId,
  DialogueBubble,
  TimelineMode,
} from "../types/studio";

interface BubbleStyleGalleryProps {
  bubble: DialogueBubble;
  panelMood?: string;
  panelLighting?: string;
  panelTimelineMode?: TimelineMode;
  genre?: string;
  onSelectPreset: (preset: BubbleStylePresetSpec) => void;
}

function MiniBubblePreview({ preset }: { preset: BubbleStylePresetSpec }) {
  const sampleText =
    preset.category === "hud"
      ? "إشعار"
      : preset.category === "caption"
        ? "سرد"
        : preset.id === "impact-burst"
          ? "توقف!"
          : preset.id === "ominous-spikes"
            ? "ماذا؟"
            : preset.id === "sifr-dossier"
              ? "دليل #1"
              : preset.id === "sifr-clockwork"
                ? "23:49"
                : preset.id === "linked-sequence"
                  ? "أولًا.."
                  : "حوار";

  const isRect =
    preset.ornament === "double-rule" ||
    preset.ornament === "glass-hud" ||
    preset.ornament === "dossier-stamp" ||
    preset.ornament === "void-scrim";

  return (
    <div
      className={`relative w-full h-10 flex items-center justify-center overflow-hidden rounded border ${
        preset.isDarkSurface
          ? "bg-slate-950/90 border-slate-700/70"
          : "bg-slate-800/45 border-line/70"
      }`}
    >
      {preset.ornament === "ominous-spikes" && (
        <svg viewBox="0 0 80 40" className="absolute inset-0 w-full h-full" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => {
            const a = (i / 24) * Math.PI * 2;
            const x1 = 40 + Math.cos(a) * 26;
            const y1 = 20 + Math.sin(a) * 12;
            const x2 = 40 + Math.cos(a) * (34 + (i % 2) * 3);
            const y2 = 20 + Math.sin(a) * (18 + (i % 2) * 2);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#09090b" strokeWidth="2.4" />;
          })}
        </svg>
      )}
      {preset.ornament === "golden-sunburst" && (
        <svg viewBox="0 0 80 40" className="absolute inset-0 w-full h-full" aria-hidden="true">
          {Array.from({ length: 16 }).map((_, i) => {
            const a = (i / 16) * Math.PI * 2;
            return (
              <line
                key={i}
                x1={40 + Math.cos(a) * 24}
                y1={20 + Math.sin(a) * 11}
                x2={40 + Math.cos(a) * 36}
                y2={20 + Math.sin(a) * 18}
                stroke="#eab308"
                strokeWidth="1"
                strokeOpacity="0.55"
              />
            );
          })}
        </svg>
      )}
      {preset.ornament === "impact-burst" && (
        <svg viewBox="0 0 80 40" className="absolute inset-0 w-full h-full" aria-hidden="true">
          <polygon
            points="40,3 47,11 58,6 56,14 70,13 60,20 71,27 57,26 59,35 47,29 40,37 33,29 21,35 23,26 9,27 20,20 10,13 24,14 22,6 33,11"
            fill={preset.fill}
            stroke={preset.stroke}
            strokeWidth="1.4"
          />
        </svg>
      )}
      {preset.ornament === "petal-bokeh" && (
        <svg viewBox="0 0 80 40" className="absolute inset-0 w-full h-full" aria-hidden="true">
          <circle cx="14" cy="11" r="3" fill="#f9a8d4" opacity="0.55" />
          <circle cx="67" cy="12" r="2.5" fill="#f9a8d4" opacity="0.5" />
          <circle cx="64" cy="30" r="3.2" fill="#f9a8d4" opacity="0.45" />
          <circle cx="18" cy="30" r="2" fill="#f9a8d4" opacity="0.55" />
        </svg>
      )}
      {preset.ornament === "linked-bridge" && (
        <span
          aria-hidden="true"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border border-slate-700 bg-white/95"
        />
      )}

      <span
        style={{
          background:
            preset.ornament === "impact-burst" ? "transparent" : preset.fill,
          color: preset.text,
          borderColor:
            preset.ornament === "impact-burst" ? "transparent" : preset.stroke,
          borderStyle: preset.strokeDasharray ? "dashed" : "solid",
          borderWidth:
            preset.ornament === "void-scrim" || preset.ornament === "impact-burst"
              ? 0
              : preset.ornament === "double-rule"
                ? 2
                : 1.35,
          outline:
            preset.ornament === "double-rule"
              ? `1px solid ${preset.accent || preset.stroke}`
              : undefined,
          outlineOffset: preset.ornament === "double-rule" ? "-3.5px" : undefined,
          boxShadow:
            preset.ornament === "abyss-vortex" || preset.ornament === "glass-hud"
              ? `0 0 8px ${preset.stroke}`
              : undefined,
          fontFamily: preset.fontAr,
          textShadow: preset.ornament === "void-scrim" ? "0 1px 6px #000" : undefined,
        }}
        className={`relative z-10 px-2.5 py-0.5 text-[10px] leading-tight font-semibold whitespace-nowrap ${
          isRect ? "rounded-[3px]" : "rounded-full"
        }`}
      >
        {sampleText}
      </span>

      {preset.ornament === "clockwork-ticks" && (
        <span
          aria-hidden="true"
          className="absolute right-1.5 bottom-1 text-[8px] font-mono text-amber-700/80"
        >
          12
        </span>
      )}
    </div>
  );
}

export function BubbleStyleGallery({
  bubble,
  panelMood,
  panelLighting,
  panelTimelineMode,
  genre,
  onSelectPreset,
}: BubbleStyleGalleryProps) {
  const activeId: BubbleStylePresetId = bubble.stylePresetId || "classic-oval";
  const suggested = suggestBubblePresetForContext({
    kind: bubble.kind,
    register: bubble.register,
    text: bubble.text,
    colorMood: panelMood,
    lighting: panelLighting,
    timelineMode: panelTimelineMode,
    genre,
  });

  return (
    <div className="space-y-2 pt-2 border-t border-line/60">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-medium text-ink">
          مكتبة ستايلات الفقاعات ({MANHWA_BUBBLE_PRESETS.length})
        </span>
        <button
          type="button"
          onClick={() => onSelectPreset(suggested)}
          className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
        >
          <Sparkles className="w-3 h-3" />
          <span>اقتراح للمشهد: {suggested.shortLabelAr}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
        {MANHWA_BUBBLE_PRESETS.map((preset) => {
          const isActive = preset.id === activeId;
          return (
            <button
              key={preset.id}
              type="button"
              title={`${preset.nameAr} — ${preset.descriptionAr}`}
              onClick={() => onSelectPreset(preset)}
              className={`p-1.5 rounded-md border text-right transition-colors cursor-pointer space-y-1 ${
                isActive
                  ? "border-accent bg-accent/10 text-ink"
                  : "border-line bg-sheet hover:border-ink/40 text-muted hover:text-ink"
              }`}
            >
              <MiniBubblePreview preset={preset} />
              <div className="flex items-center justify-between gap-1 px-0.5">
                <span className="text-[10px] font-medium truncate text-ink">
                  {preset.shortLabelAr}
                </span>
                <span className="text-[9px] text-muted shrink-0">
                  {preset.isSignature ? "خاص" : preset.bestForAr.split(" / ")[0]}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
