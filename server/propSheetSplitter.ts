import sharp from "sharp";
import type { PropEntry, StudioProject } from "../src/types/studio";

export interface PropGridSpec {
  cols: number;
  rows: number;
  label: string;
  aspectRatio: string;
  size: string;
}

export function getPropSheetGridSpec(count: number): PropGridSpec {
  const n = Math.max(1, Math.min(6, Math.round(count)));
  if (n <= 1) return { cols: 1, rows: 1, label: "1x1", aspectRatio: "1:1", size: "1024x1024" };
  if (n === 2) return { cols: 2, rows: 1, label: "2x1", aspectRatio: "16:9", size: "1280x720" };
  if (n <= 4) return { cols: 2, rows: 2, label: "2x2", aspectRatio: "1:1", size: "1024x1024" };
  return { cols: 3, rows: 2, label: "3x2", aspectRatio: "3:2", size: "1536x1024" };
}

function isWhiteOrFlatPixel(r: number, g: number, b: number): boolean {
  return r >= 236 && g >= 236 && b >= 236;
}

async function trimCellMargin(cellBuffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(cellBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * ch;
      if (data[idx + 3] > 20 && !isWhiteOrFlatPixel(data[idx], data[idx + 1], data[idx + 2])) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return sharp(cellBuffer).jpeg({ quality: 92 }).toBuffer();
  }

  const pad = Math.max(8, Math.round(Math.min(w, h) * 0.05));
  const left = Math.max(0, minX - pad);
  const top = Math.max(0, minY - pad);
  const width = Math.min(w - left, maxX - minX + 1 + pad * 2);
  const height = Math.min(h - top, maxY - minY + 1 + pad * 2);

  if (width < 48 || height < 48) {
    return sharp(cellBuffer).jpeg({ quality: 92 }).toBuffer();
  }

  return sharp(cellBuffer)
    .extract({ left, top, width, height })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 92 })
    .toBuffer();
}

/**
 * Splits a single generated Prop Sheet image (2x1, 2x2, or 3x2 grid on a pure white background)
 * into clean, standalone trimmed prop images locally using sharp (<40ms, zero AI cost).
 */
export async function splitPropSheetGrid(
  inputBuffer: Buffer,
  expectedCount: number,
): Promise<{ crops: Buffer[]; grid: PropGridSpec }> {
  const count = Math.max(1, Math.min(6, Math.round(expectedCount)));
  const grid = getPropSheetGridSpec(count);
  const meta = await sharp(inputBuffer).metadata();
  const fullW = meta.width || 0;
  const fullH = meta.height || 0;
  if (fullW < 120 || fullH < 120) {
    throw new Error("أبعاد ورقة المقتنيات صغيرة جدًا ولا يمكن تقسيمها.");
  }

  const cellW = Math.floor(fullW / grid.cols);
  const cellH = Math.floor(fullH / grid.rows);
  const insetX = Math.max(2, Math.round(cellW * 0.025));
  const insetY = Math.max(2, Math.round(cellH * 0.025));

  const crops: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const left = Math.max(0, col * cellW + insetX);
    const top = Math.max(0, row * cellH + insetY);
    const width = Math.min(fullW - left, Math.max(40, cellW - insetX * 2));
    const height = Math.min(fullH - top, Math.max(40, cellH - insetY * 2));

    const rawCell = await sharp(inputBuffer)
      .extract({ left, top, width, height })
      .toBuffer();
    const trimmed = await trimCellMargin(rawCell);
    crops.push(trimmed);
  }

  return { crops, grid };
}

/**
 * Applies a fast, zero-cost local Manhwa Cel/Ink stylization filter via sharp:
 * crisp ink contours + boosted cel-like contrast + clean simplified tonal steps.
 */
export async function applyManhwaInkFilter(inputBuffer: Buffer): Promise<Buffer> {
  const resized = await sharp(inputBuffer)
    .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .toBuffer();

  const { data: gray, info } = await sharp(resized)
    .grayscale()
    .blur(0.7)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  // Build RGBA ink overlay where strong Sobel edges become crisp dark ink strokes
  const inkRgba = Buffer.alloc(w * h * 4);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -gray[idx - w - 1] +
        gray[idx - w + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + w - 1] +
        gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] -
        2 * gray[idx - w] -
        gray[idx - w + 1] +
        gray[idx + w - 1] +
        2 * gray[idx + w] +
        gray[idx + w + 1];
      const mag = Math.sqrt(gx * gx + gy * gy);
      const outIdx = idx * 4;
      if (mag > 42) {
        inkRgba[outIdx] = 18;
        inkRgba[outIdx + 1] = 20;
        inkRgba[outIdx + 2] = 28;
        inkRgba[outIdx + 3] = Math.min(220, Math.round((mag - 40) * 1.9));
      }
    }
  }

  const inkOverlay = await sharp(inkRgba, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toBuffer();

  // Simplified slightly punchier cel colors + composited dark ink edges
  return sharp(resized)
    .modulate({ saturation: 0.88, brightness: 1.04 })
    .linear(1.22, -16)
    .median(3)
    .composite([{ input: inkOverlay, blend: "over" }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

/**
 * Compiles one cost-saving Prop Reference Sheet prompt grouping 1-6 hero props in the
 * exact project art style so a single image generation supplies the whole chapter/project.
 */
export function buildPropSheetPrompt(
  project: StudioProject,
  props: PropEntry[],
): { prompt: string; negativePrompt: string; grid: PropGridSpec } {
  const heroOnly = props.filter((p) => p.importance !== "shared-generic");
  const chosen = (heroOnly.length > 0 ? heroOnly : props).slice(0, 6);
  const grid = getPropSheetGridSpec(chosen.length);

  const cellSlots = chosen.map((p, idx) => {
    const col = (idx % grid.cols) + 1;
    const row = Math.floor(idx / grid.cols) + 1;
    const originCue =
      p.propOrigin === "scene-found"
        ? " (story clue object, natural weathered/scene-found texture)"
        : " (personal carried prop)";

    const isClock = p.defaultScreenTemplate === "clock" || p.category === "timepiece";
    const isDevice =
      p.defaultScreenTemplate === "notification" ||
      p.defaultScreenTemplate === "chat" ||
      p.defaultScreenTemplate === "call" ||
      p.defaultScreenTemplate === "cctv";
    const isDocument = p.defaultScreenTemplate === "document" || p.defaultScreenTemplate === "map";

    const cleanScreenNote = isClock
      ? " (CRITICAL: blank empty clock dial face with NO hands, NO numbers, NO tick labels — analog hands are composited accurately in code)"
      : isDevice
        ? " (CRITICAL: completely blank dark matte glass screen, zero text, zero icons, zero numbers)"
        : isDocument
          ? " (CRITICAL: blank unprinted paper surface, zero text, zero letters, zero numbers)"
          : " (zero text or labels)";

    const spec = p.visualSpec;
    const primaryDesc = spec?.compiledEnglishPrompt?.trim() || p.englishDesc || p.name;
    const structuredBits = spec
      ? [
          spec.materialAndFinish ? `Material: ${spec.materialAndFinish}` : "",
          spec.colorPalette ? `Colors: ${spec.colorPalette}` : "",
          spec.scaleAndSize ? `Scale: ${spec.scaleAndSize}` : "",
          spec.shapeAndParts ? `Parts: ${spec.shapeAndParts}` : "",
          spec.distinctiveMarks ? `Marks: ${spec.distinctiveMarks}` : "",
          spec.conditionAndWear ? `Wear: ${spec.conditionAndWear}` : "",
          spec.sheetViewAngle ? `Angle: ${spec.sheetViewAngle}` : "",
        ]
          .filter(Boolean)
          .join(" | ")
      : "";

    return `Slot [Row ${row}, Col ${col}]: ${primaryDesc}${structuredBits && !spec?.compiledEnglishPrompt ? ` | ${structuredBits}` : ""}${originCue}${cleanScreenNote}`;
  });

  const artStyle =
    project.styleProfile?.lineworkAndTone || "clean Korean manhwa webtoon lineart with crisp cel shading";
  const palette =
    project.styleProfile?.colorPaletteDesc || "balanced cool slate and warm metallic accents";

  const prompt = [
    `Professional manhwa/webtoon PROP TURNAROUND REFERENCE SHEET arranged in a clean, strictly aligned ${grid.cols}x${grid.rows} grid (${grid.label}) with wide pure solid white #FFFFFF empty margins separating each item so each slot can be cropped cleanly.`,
    `STYLE: ${artStyle}. Palette mood: ${palette}. Crisp uniform ink line thickness, clean flat cel shading, isolated object studio lighting.`,
    `EXACT GRID ITEMS (draw exactly ONE isolated object centered inside its grid quadrant, NO overlap, NO people, NO hands, NO grid border lines):`,
    ...cellSlots,
    `Pure solid white #FFFFFF background everywhere between objects. Zero written text, zero labels, zero captions, zero panel numbers, zero clock hands or dial numerals, zero watermarks, zero boxes or frames around items.`,
  ].join("\n");

  const negativePrompt =
    "people, characters, hands, fingers, human silhouettes, text, words, letters, labels, numbers, clock hands, watch hands, dial numerals, tick labels, watermarks, grid borders, black frames, cluttered background, overlapping objects, merged props, photorealistic photo collage";

  return { prompt, negativePrompt, grid };
}
