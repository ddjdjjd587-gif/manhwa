import { Clock, FileText, MapPin, MessageSquare, PhoneCall, ShieldAlert, Video } from "lucide-react";
import type React from "react";
import { computeAnalogClockAngles } from "../lib/clockOverlayMath";
import type { LanguageMode, ScreenOverlaySpec } from "../types/studio";

interface ScreenOverlayLayerProps {
  overlays?: ScreenOverlaySpec[];
  languageMode?: LanguageMode;
  interactive?: boolean;
  selectedId?: string | null;
  onOverlayPointerDown?: (overlay: ScreenOverlaySpec, e: React.PointerEvent) => void;
}

const THEME_STYLES: Record<
  NonNullable<ScreenOverlaySpec["theme"]>,
  { bg: string; border: string; text: string; muted: string; accent: string }
> = {
  dark: {
    bg: "rgba(9, 13, 22, 0.96)",
    border: "rgba(148, 163, 184, 0.4)",
    text: "#f8fafc",
    muted: "#94a3b8",
    accent: "#38bdf8",
  },
  light: {
    bg: "rgba(252, 250, 245, 0.97)",
    border: "rgba(30, 41, 59, 0.55)",
    text: "#0f172a",
    muted: "#475569",
    accent: "#b45309",
  },
  amber: {
    bg: "rgba(18, 14, 9, 0.96)",
    border: "rgba(217, 169, 89, 0.65)",
    text: "#fef3c7",
    muted: "#d6b984",
    accent: "#f59e0b",
  },
  crimson: {
    bg: "rgba(26, 9, 13, 0.96)",
    border: "rgba(244, 63, 94, 0.6)",
    text: "#ffe4e6",
    muted: "#fda4af",
    accent: "#fb7185",
  },
};

function resolveOverlayBody(ov: ScreenOverlaySpec, mode: LanguageMode): { primary: string; secondary?: string; dir: "rtl" | "ltr" } {
  const ar = (ov.bodyAr || "").trim();
  const en = (ov.bodyEn || "").trim();
  if (mode === "en") {
    return { primary: en || ar, dir: en ? "ltr" : "rtl" };
  }
  if (mode === "both" && ar && en) {
    return { primary: ar, secondary: en, dir: "rtl" };
  }
  return { primary: ar || en, dir: ar ? "rtl" : "ltr" };
}

/**
 * Code-rendered crisp Arabic/English UI screens, pocket watches, documents, CCTV stamps,
 * and notifications overlaid directly over clean blank surfaces drawn by image models.
 * Zero extra image generation cost; identical across Editor, Reader, and Canvas export.
 */
export function ScreenOverlayLayer({
  overlays,
  languageMode = "ar",
  interactive = false,
  selectedId,
  onOverlayPointerDown,
}: ScreenOverlayLayerProps) {
  if (!overlays || overlays.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 12 }}>
      {overlays.map((ov) => {
        const theme = THEME_STYLES[ov.theme || (ov.template === "document" ? "light" : "dark")];
        const body = resolveOverlayBody(ov, languageMode);
        const rot = typeof ov.rotation === "number" ? ov.rotation : 0;
        const opacity = typeof ov.opacity === "number" ? Math.max(0.2, Math.min(1, ov.opacity)) : 1;
        const isSelected = selectedId === ov.id;

        const baseStyle: React.CSSProperties = {
          position: "absolute",
          left: `${ov.xPercent}%`,
          top: `${ov.yPercent}%`,
          width: `${Math.max(12, Math.min(92, ov.widthPercent || 34))}%`,
          transform: rot !== 0 ? `rotate(${rot}deg)` : undefined,
          opacity,
          background: theme.bg,
          borderColor: isSelected ? "#f59e0b" : theme.border,
          color: theme.text,
          boxShadow: isSelected
            ? "0 0 0 2px rgba(245,158,11,0.55), 0 12px 30px rgba(0,0,0,0.55)"
            : "0 10px 26px rgba(0,0,0,0.52), 0 0 18px rgba(56,189,248,0.12)",
        };

        const interactiveCls = interactive
          ? "pointer-events-auto cursor-move touch-none"
          : "pointer-events-none";

        if (ov.template === "clock") {
          const isAnalog = ov.clockStyle === "analog";
          if (isAnalog) {
            const angles = computeAnalogClockAngles(ov.timestampText);
            const clockTheme = ov.theme || "amber";
            const dialFace =
              clockTheme === "light"
                ? "#faf6ec"
                : clockTheme === "amber"
                  ? "#f4ecdc"
                  : clockTheme === "crimson"
                    ? "#1f0e13"
                    : "#11161f";
            const dialTick =
              clockTheme === "light" || clockTheme === "amber" ? "#292524" : "#cbd5e1";
            const handMain =
              clockTheme === "light" || clockTheme === "amber" ? "#1c1917" : "#f8fafc";
            const bezelRing =
              clockTheme === "amber"
                ? "#b58946"
                : clockTheme === "crimson"
                  ? "#be123c"
                  : clockTheme === "light"
                    ? "#475569"
                    : "#64748b";
            return (
              <div
                key={ov.id}
                data-sifr-overlay-id={ov.id}
                style={{
                  position: "absolute",
                  left: `${ov.xPercent}%`,
                  top: `${ov.yPercent}%`,
                  width: `${Math.max(12, Math.min(82, ov.widthPercent || 22))}%`,
                  transform: rot !== 0 ? `rotate(${rot}deg)` : undefined,
                  opacity,
                }}
                onPointerDown={(e) => interactive && onOverlayPointerDown?.(ov, e)}
                dir="ltr"
                className={`flex flex-col items-center select-none ${interactiveCls}`}
              >
                <svg
                  viewBox="0 0 120 120"
                  className="w-full h-auto drop-shadow-[0_6px_14px_rgba(0,0,0,0.48)]"
                  aria-label={`Analog clock showing ${angles.formattedTime}`}
                >
                  <circle
                    cx="60"
                    cy="60"
                    r="56"
                    fill={dialFace}
                    stroke={isSelected ? "#f59e0b" : bezelRing}
                    strokeWidth={isSelected ? "5.5" : "4.5"}
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="50.5"
                    fill="none"
                    stroke={bezelRing}
                    strokeOpacity="0.4"
                    strokeWidth="1"
                  />
                  {Array.from({ length: 12 }).map((_, idx) => {
                    const isQuarter = idx % 3 === 0;
                    const deg = idx * 30;
                    return (
                      <line
                        key={idx}
                        x1="60"
                        y1={isQuarter ? "13" : "15"}
                        x2="60"
                        y2={isQuarter ? "22" : "19.5"}
                        stroke={dialTick}
                        strokeWidth={isQuarter ? "2.6" : "1.5"}
                        strokeLinecap="round"
                        transform={`rotate(${deg} 60 60)`}
                      />
                    );
                  })}
                  <line
                    x1="60"
                    y1="65"
                    x2="60"
                    y2="34"
                    stroke={handMain}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    transform={`rotate(${angles.hourDeg} 60 60)`}
                  />
                  <line
                    x1="60"
                    y1="67"
                    x2="60"
                    y2="20"
                    stroke={handMain}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    transform={`rotate(${angles.minuteDeg} 60 60)`}
                  />
                  {angles.hasSeconds && (
                    <line
                      x1="60"
                      y1="72"
                      x2="60"
                      y2="17"
                      stroke={theme.accent}
                      strokeWidth="1.2"
                      strokeLinecap="round"
                      transform={`rotate(${angles.secondDeg} 60 60)`}
                    />
                  )}
                  <circle cx="60" cy="60" r="4" fill={bezelRing} />
                  <circle cx="60" cy="60" r="1.8" fill={handMain} />
                </svg>
                {(ov.title || body.primary) && (
                  <div
                    className="mt-1 px-1.5 py-0.5 rounded text-[9px] leading-tight text-center font-medium tabular-nums"
                    style={{
                      background: theme.bg,
                      color: theme.text,
                      border: `1px solid ${theme.border}`,
                    }}
                  >
                    {ov.title && <span className="block tracking-wider">{ov.title}</span>}
                    {body.primary && (
                      <span dir={body.dir} style={{ color: theme.muted }}>
                        {body.primary}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              key={ov.id}
              data-sifr-overlay-id={ov.id}
              style={baseStyle}
              onPointerDown={(e) => interactive && onOverlayPointerDown?.(ov, e)}
              dir="ltr"
              className={`rounded-xl border px-3 py-2 text-center backdrop-blur-sm select-none ${interactiveCls}`}
            >
              <div className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-widest opacity-80" style={{ color: theme.accent }}>
                <Clock className="w-3 h-3" />
                <span>{ov.title || "STOPPED TIME"}</span>
              </div>
              <div className="mt-0.5 font-mono text-xl md:text-2xl font-bold tracking-[0.14em] tabular-nums">
                {ov.timestampText || "23:49"}
              </div>
              {body.primary && (
                <div dir={body.dir} className="mt-0.5 text-[10px] leading-snug" style={{ color: theme.muted }}>
                  {body.primary}
                </div>
              )}
            </div>
          );
        }

        if (ov.template === "cctv") {
          return (
            <div
              key={ov.id}
              data-sifr-overlay-id={ov.id}
              style={{ ...baseStyle, background: "rgba(5, 8, 12, 0.82)" }}
              onPointerDown={(e) => interactive && onOverlayPointerDown?.(ov, e)}
              dir="ltr"
              className={`rounded border px-2.5 py-1.5 font-mono text-[10px] select-none ${interactiveCls}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  <Video className="w-3 h-3" />
                  {ov.title || "CAM-04"}
                </span>
                <span className="tabular-nums text-slate-200">{ov.timestampText || "23:49:12"}</span>
              </div>
              {body.primary && (
                <div dir={body.dir} className="mt-1 text-[10px] text-slate-300 leading-snug">
                  {body.primary}
                </div>
              )}
            </div>
          );
        }

        const Icon =
          ov.template === "call"
            ? PhoneCall
            : ov.template === "document"
              ? FileText
              : ov.template === "map"
                ? MapPin
                : ov.template === "notification"
                  ? ShieldAlert
                  : MessageSquare;

        return (
          <div
            key={ov.id}
            data-sifr-overlay-id={ov.id}
            style={baseStyle}
            onPointerDown={(e) => interactive && onOverlayPointerDown?.(ov, e)}
            dir={body.dir}
            className={`rounded-lg border p-2.5 backdrop-blur-sm select-none ${interactiveCls}`}
          >
            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b" style={{ borderColor: theme.border }}>
              <div className="flex items-center gap-1.5 min-w-0">
                <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                <span className="text-[11px] font-bold truncate">
                  {ov.sender || ov.title || (ov.template === "document" ? "تقرير رسمي" : "رسالة واردة")}
                </span>
              </div>
              {ov.timestampText && (
                <span dir="ltr" className="text-[10px] font-mono tabular-nums shrink-0" style={{ color: theme.muted }}>
                  {ov.timestampText}
                </span>
              )}
            </div>
            {ov.subtitle && (
              <div className="text-[10px] font-semibold mb-0.5" style={{ color: theme.accent }}>
                {ov.subtitle}
              </div>
            )}
            <div className="text-[11px] md:text-[12px] leading-relaxed whitespace-pre-line font-medium">
              {body.primary}
            </div>
            {body.secondary && (
              <div dir="ltr" className="mt-1 pt-1 border-t text-[10px] leading-snug opacity-80" style={{ borderColor: theme.border }}>
                {body.secondary}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
