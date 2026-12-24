import sharp from "sharp";

export interface SplitEnvAnglesResult {
  establishing: Buffer;
  reverse: Buffer;
  /** Legacy alias kept for compatibility — note: this is a detail/corridor RGB crop, NOT a depth map. */
  depth: Buffer;
  /** Explicit honest name for the 3rd RGB angle crop. */
  detail: Buffer;
  /** Free local Sobel/luminance architectural edge/lineart map extracted from the establishing plate (<20ms, zero AI cost). */
  edgeMap: Buffer;
  strategy: "gutter-detected" | "horizontal-3" | "template-fallback";
  splitBounds: {
    establishing: { left: number; top: number; width: number; height: number };
    reverse: { left: number; top: number; width: number; height: number };
    depth: { left: number; top: number; width: number; height: number };
  };
}

/**
 * Generates a clean architectural edge/lineart map locally using Sobel luminance gradients
 * (zero AI cost, <20ms) to help lock walls, doors, windows, and pillars across generations.
 */
export async function extractEdgeMapBuffer(inputBuffer: Buffer): Promise<Buffer> {
  const { data: gray, info } = await sharp(inputBuffer)
    .grayscale()
    .blur(0.8)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const out = Buffer.alloc(w * h);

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
      const mag = Math.min(255, Math.round(Math.sqrt(gx * gx + gy * gy)));
      // Boost crisp architectural contours and suppress faint noise
      out[idx] = mag > 26 ? Math.min(255, Math.round(mag * 1.45)) : 0;
    }
  }

  return sharp(out, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isFlatBorderPixel(r: number, g: number, b: number): boolean {
  // White/near-white gutter OR very pure black border frame
  const isWhite = r >= 232 && g >= 232 && b >= 232;
  const isPureBlack = r <= 12 && g <= 12 && b <= 12;
  return isWhite || isPureBlack;
}

function findFlatBandCenter(
  scores: number[],
  startIdx: number,
  endIdx: number,
  threshold: number,
): number | null {
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = Math.max(0, startIdx); i < Math.min(scores.length, endIdx); i++) {
    if (scores[i] >= threshold) {
      if (curStart < 0) curStart = i;
      curLen += 1;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  if (bestStart >= 0 && bestLen >= 1) {
    return Math.round(bestStart + bestLen / 2);
  }
  return null;
}

function trimUniformEdge(
  px: Buffer,
  probeW: number,
  probeH: number,
  ch: number,
  rect: Rect,
  fullW: number,
  fullH: number,
): Rect {
  const sx = Math.max(0, Math.floor((rect.left / fullW) * probeW));
  const ex = Math.min(probeW, Math.ceil(((rect.left + rect.width) / fullW) * probeW));
  const sy = Math.max(0, Math.floor((rect.top / fullH) * probeH));
  const ey = Math.min(probeH, Math.ceil(((rect.top + rect.height) / fullH) * probeH));
  const rw = Math.max(1, ex - sx);
  const rh = Math.max(1, ey - sy);

  const maxTrimX = Math.max(1, Math.floor(rw * 0.08));
  const maxTrimY = Math.max(1, Math.floor(rh * 0.08));

  const rowBorderRatio = (y: number) => {
    let flat = 0;
    for (let x = sx; x < ex; x++) {
      const i = (y * probeW + x) * ch;
      if (isFlatBorderPixel(px[i], px[i + 1], px[i + 2])) flat += 1;
    }
    return flat / rw;
  };
  const colBorderRatio = (x: number) => {
    let flat = 0;
    for (let y = sy; y < ey; y++) {
      const i = (y * probeW + x) * ch;
      if (isFlatBorderPixel(px[i], px[i + 1], px[i + 2])) flat += 1;
    }
    return flat / rh;
  };

  let tTop = sy;
  while (tTop < sy + maxTrimY && tTop < ey - 4 && rowBorderRatio(tTop) >= 0.85) tTop += 1;
  let tBot = ey - 1;
  while (tBot > ey - 1 - maxTrimY && tBot > tTop + 4 && rowBorderRatio(tBot) >= 0.85) tBot -= 1;
  let tLeft = sx;
  while (tLeft < sx + maxTrimX && tLeft < ex - 4 && colBorderRatio(tLeft) >= 0.85) tLeft += 1;
  let tRight = ex - 1;
  while (tRight > ex - 1 - maxTrimX && tRight > tLeft + 4 && colBorderRatio(tRight) >= 0.85) tRight -= 1;

  // Small safety inset (1px on probe scale) to eliminate residual antialiased border fringe
  const insetX = Math.max(0, Math.round(fullW * 0.004));
  const insetY = Math.max(0, Math.round(fullH * 0.004));

  const left = Math.max(0, Math.min(fullW - 16, Math.round((tLeft / probeW) * fullW) + insetX));
  const top = Math.max(0, Math.min(fullH - 16, Math.round((tTop / probeH) * fullH) + insetY));
  const right = Math.max(left + 16, Math.min(fullW, Math.round(((tRight + 1) / probeW) * fullW) - insetX));
  const bottom = Math.max(top + 16, Math.min(fullH, Math.round(((tBot + 1) / probeH) * fullH) - insetY));

  return {
    left,
    top,
    width: Math.max(16, right - left),
    height: Math.max(16, bottom - top),
  };
}

/**
 * Splits a 3-angle environment reference sheet into three clean, border-trimmed
 * standalone angle images: `establishing`, `reverse`, and `depth`.
 * Handles both the standard L-split (left main establishing + top-right reverse + bottom-right depth)
 * and 3-column horizontal sheets cleanly with deterministic fallback coordinates.
 */
export async function splitEnvironmentMultiAngleSheet(
  inputBuffer: Buffer,
): Promise<SplitEnvAnglesResult> {
  const meta = await sharp(inputBuffer).metadata();
  const fullW = meta.width || 0;
  const fullH = meta.height || 0;
  if (fullW < 60 || fullH < 40) {
    throw new Error("أبعاد ورقة الموقع صغيرة جدًا ولا يمكن تقسيمها.");
  }

  const probeW = Math.min(360, fullW);
  const probeH = Math.max(60, Math.round((fullH / fullW) * probeW));
  const { data: px, info } = await sharp(inputBuffer)
    .resize(probeW, probeH, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ch = info.channels;

  // Measure per-column white/flat ratio (gutters are heavily white across full height)
  const colFlatRatio = new Array<number>(probeW).fill(0);
  for (let x = 0; x < probeW; x++) {
    let flat = 0;
    for (let y = 0; y < probeH; y++) {
      const i = (y * probeW + x) * ch;
      if (isFlatBorderPixel(px[i], px[i + 1], px[i + 2])) flat += 1;
    }
    colFlatRatio[x] = flat / probeH;
  }

  // Case A: Standard L-split sheet (Left ~50-62% main establishing | Right top reverse / bottom depth)
  const mainSplitX = findFlatBandCenter(
    colFlatRatio,
    Math.floor(probeW * 0.42),
    Math.floor(probeW * 0.72),
    0.84,
  );

  let strategy: SplitEnvAnglesResult["strategy"] = "template-fallback";
  let rawEst: Rect;
  let rawRev: Rect;
  let rawDep: Rect;

  if (mainSplitX !== null) {
    // Detect horizontal gutter strictly inside the right zone
    const rightStart = Math.min(probeW - 4, mainSplitX + Math.max(2, Math.round(probeW * 0.01)));
    const rightWidth = Math.max(1, probeW - rightStart);
    const rowFlatRight = new Array<number>(probeH).fill(0);
    for (let y = 0; y < probeH; y++) {
      let flat = 0;
      for (let x = rightStart; x < probeW; x++) {
        const i = (y * probeW + x) * ch;
        if (isFlatBorderPixel(px[i], px[i + 1], px[i + 2])) flat += 1;
      }
      rowFlatRight[y] = flat / rightWidth;
    }
    const rightSplitY = findFlatBandCenter(
      rowFlatRight,
      Math.floor(probeH * 0.30),
      Math.floor(probeH * 0.70),
      0.82,
    );
    const splitPxX = Math.round((mainSplitX / probeW) * fullW);
    const splitPxY =
      rightSplitY !== null ? Math.round((rightSplitY / probeH) * fullH) : Math.round(fullH * 0.5);

    strategy = rightSplitY !== null ? "gutter-detected" : "template-fallback";
    rawEst = { left: 0, top: 0, width: splitPxX, height: fullH };
    rawRev = { left: splitPxX, top: 0, width: fullW - splitPxX, height: splitPxY };
    rawDep = { left: splitPxX, top: splitPxY, width: fullW - splitPxX, height: fullH - splitPxY };
  } else {
    // Case B: Check 3 equal horizontal columns
    const c1 = findFlatBandCenter(colFlatRatio, Math.floor(probeW * 0.24), Math.floor(probeW * 0.42), 0.84);
    const c2 = findFlatBandCenter(colFlatRatio, Math.floor(probeW * 0.58), Math.floor(probeW * 0.76), 0.84);
    if (c1 !== null && c2 !== null && c2 - c1 > probeW * 0.18) {
      const x1 = Math.round((c1 / probeW) * fullW);
      const x2 = Math.round((c2 / probeW) * fullW);
      strategy = "horizontal-3";
      rawEst = { left: 0, top: 0, width: x1, height: fullH };
      rawRev = { left: x1, top: 0, width: x2 - x1, height: fullH };
      rawDep = { left: x2, top: 0, width: fullW - x2, height: fullH };
    } else {
      // Deterministic L-split template fallback (matches 56% left / 44% right stacked)
      const splitPxX = Math.round(fullW * 0.56);
      const splitPxY = Math.round(fullH * 0.5);
      rawEst = { left: 0, top: 0, width: splitPxX, height: fullH };
      rawRev = { left: splitPxX, top: 0, width: fullW - splitPxX, height: splitPxY };
      rawDep = { left: splitPxX, top: splitPxY, width: fullW - splitPxX, height: fullH - splitPxY };
    }
  }

  const establishingBounds = trimUniformEdge(px, probeW, probeH, ch, rawEst, fullW, fullH);
  const reverseBounds = trimUniformEdge(px, probeW, probeH, ch, rawRev, fullW, fullH);
  const depthBounds = trimUniformEdge(px, probeW, probeH, ch, rawDep, fullW, fullH);

  const [establishing, reverse, detail] = await Promise.all([
    sharp(inputBuffer).extract(establishingBounds).jpeg({ quality: 92 }).toBuffer(),
    sharp(inputBuffer).extract(reverseBounds).jpeg({ quality: 92 }).toBuffer(),
    sharp(inputBuffer).extract(depthBounds).jpeg({ quality: 92 }).toBuffer(),
  ]);
  const edgeMap = await extractEdgeMapBuffer(establishing);

  return {
    establishing,
    reverse,
    depth: detail,
    detail,
    edgeMap,
    strategy,
    splitBounds: {
      establishing: establishingBounds,
      reverse: reverseBounds,
      depth: depthBounds,
    },
  };
}
