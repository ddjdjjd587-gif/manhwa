import { getStroke } from "perfect-freehand";
import { useEffect, useRef, useState } from "react";
import rough from "roughjs";
import type { FreehandInkStroke, MangaEffectKind } from "../types/studio";

interface MangaEffectsLayerProps {
  effect?: MangaEffectKind;
  inkStrokes?: FreehandInkStroke[];
  seed?: number;
}

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return "";
  const d = stroke.reduce<Array<string | number>>(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ["M", ...stroke[0], "Q"],
  );
  d.push("Z");
  return d.join(" ");
}

/**
 * Renders procedural hand-inked manga/manhwa visual FX using the open-source
 * GitHub libraries `roughjs` (MIT) and `perfect-freehand` (MIT).
 */
export function MangaEffectsLayer({
  effect = "none",
  inkStrokes = [],
  seed = 42,
}: MangaEffectsLayerProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!effect || effect === "none" || effect === "screentone") return;

    const rc = rough.svg(svg);
    const W = 400;
    const H = 640;

    if (effect === "speed-radial") {
      const cx = W / 2;
      const cy = H * 0.46;
      const count = 48;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (seed % 7) * 0.05;
        const innerR = 118 + ((i * 37 + seed) % 58);
        const outerR = 460;
        const x1 = cx + Math.cos(angle) * innerR;
        const y1 = cy + Math.sin(angle) * innerR * 1.25;
        const x2 = cx + Math.cos(angle) * outerR;
        const y2 = cy + Math.sin(angle) * outerR * 1.25;
        svg.appendChild(
          rc.line(x1, y1, x2, y2, {
            stroke: i % 4 === 0 ? "rgba(255,255,255,0.68)" : "rgba(10,14,22,0.72)",
            strokeWidth: i % 5 === 0 ? 2.4 : 1.15,
            roughness: 1.4,
            seed: seed + i,
          }),
        );
      }
    } else if (effect === "speed-vertical") {
      const count = 30;
      for (let i = 0; i < count; i++) {
        const x = ((i * 29 + seed * 13) % (W - 24)) + 12;
        const nearEdge = x < 92 || x > W - 92;
        if (!nearEdge && i % 2 === 0) continue;
        const y1 = (i * 41) % 140;
        const y2 = H - ((i * 31) % 120);
        svg.appendChild(
          rc.line(x, y1, x + ((i % 3) - 1) * 4, y2, {
            stroke: i % 3 === 0 ? "rgba(255,255,255,0.52)" : "rgba(8,12,20,0.62)",
            strokeWidth: i % 4 === 0 ? 2.2 : 1.1,
            roughness: 1.1,
            seed: seed + i * 3,
          }),
        );
      }
    } else if (effect === "dark-frame") {
      svg.appendChild(
        rc.rectangle(8, 8, W - 16, H - 16, {
          stroke: "#090c12",
          strokeWidth: 7,
          roughness: 2.2,
          bowing: 1.6,
          seed,
        }),
      );
      svg.appendChild(
        rc.rectangle(16, 16, W - 32, H - 32, {
          stroke: "rgba(255,255,255,0.22)",
          strokeWidth: 1.2,
          roughness: 1.5,
          seed: seed + 19,
        }),
      );
    } else if (effect === "impact-burst") {
      const cx = W / 2;
      const cy = H * 0.48;
      const spikes = 22;
      const pts: [number, number][] = [];
      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i / (spikes * 2)) * Math.PI * 2;
        const isOuter = i % 2 === 0;
        const rx = isOuter ? 210 : 142 + ((i * 19 + seed) % 24);
        const ry = isOuter ? 338 : 225 + ((i * 17 + seed) % 28);
        pts.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
      }
      svg.appendChild(
        rc.polygon(pts, {
          stroke: "#fef3c7",
          strokeWidth: 3.2,
          roughness: 1.9,
          seed: seed + 7,
        }),
      );
      svg.appendChild(
        rc.polygon(pts, {
          stroke: "#090d16",
          strokeWidth: 1.6,
          roughness: 1.2,
          seed: seed + 11,
        }),
      );
    }
  }, [effect, seed]);

  const hasContent = (effect && effect !== "none") || inkStrokes.length > 0;
  if (!hasContent) return null;

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-[1]">
      {effect === "screentone" && (
        <div
          className="absolute inset-0 opacity-30 mix-blend-multiply"
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(15,23,42,0.85) 1.15px, transparent 1.3px)",
            backgroundSize: "7px 7px",
            maskImage:
              "radial-gradient(ellipse at center, transparent 42%, black 98%)",
            WebkitMaskImage:
              "radial-gradient(ellipse at center, transparent 42%, black 98%)",
          }}
        />
      )}

      <svg
        ref={svgRef}
        viewBox="0 0 400 640"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
        data-manga-fx-engine="roughjs-mit"
      />

      {inkStrokes.length > 0 && (
        <svg
          viewBox="0 0 400 640"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
          data-ink-engine="perfect-freehand-mit"
        >
          {inkStrokes.map((s) => (
            <path
              key={s.id}
              d={s.path}
              fill={s.color}
              fillOpacity={s.opacity ?? 0.92}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

interface PanelInkPadProps {
  color: string;
  size: number;
  onAddStroke: (stroke: FreehandInkStroke) => void;
}

/**
 * Interactive pressure-sensitive ink brush overlay powered by
 * `perfect-freehand` (MIT) for sketching comic guides, action arrows, or ink slashes.
 */
export function PanelInkPad({ color, size, onAddStroke }: PanelInkPadProps) {
  const [points, setPoints] = useState<number[][]>([]);
  const drawingRef = useRef(false);

  const toNormalized = (e: React.PointerEvent<SVGSVGElement>): [number, number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 400;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 640;
    return [x, y, e.pressure > 0 ? e.pressure : 0.5];
  };

  const livePath =
    points.length > 1
      ? getSvgPathFromStroke(
          getStroke(points, {
            size,
            thinning: 0.65,
            smoothing: 0.55,
            streamline: 0.5,
          }),
        )
      : "";

  return (
    <svg
      viewBox="0 0 400 640"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full z-20 touch-none cursor-crosshair"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        drawingRef.current = true;
        setPoints([toNormalized(e)]);
      }}
      onPointerMove={(e) => {
        if (!drawingRef.current) return;
        e.stopPropagation();
        setPoints((prev) => [...prev, toNormalized(e)]);
      }}
      onPointerUp={(e) => {
        if (!drawingRef.current) return;
        e.stopPropagation();
        drawingRef.current = false;
        const finalPts = [...points, toNormalized(e)];
        if (finalPts.length >= 2) {
          const d = getSvgPathFromStroke(
            getStroke(finalPts, {
              size,
              thinning: 0.65,
              smoothing: 0.55,
              streamline: 0.5,
            }),
          );
          if (d) {
            onAddStroke({
              id: `ink-${Date.now()}`,
              path: d,
              color,
              opacity: 0.94,
            });
          }
        }
        setPoints([]);
      }}
      onPointerCancel={() => {
        drawingRef.current = false;
        setPoints([]);
      }}
    >
      {livePath && <path d={livePath} fill={color} fillOpacity={0.85} />}
    </svg>
  );
}
