import type { PoseActorBlueprint, PoseBlueprint } from "../src/types/studio";
import {
  adaptJointsForFrame,
  getHandTaskPresetById,
  getPosePresetById,
  inferFrameFromShotType,
  suggestPosePresetForPanel,
} from "../src/lib/posePresets";

export interface RenderedPoseAssets {
  openPoseSvg: string;
  maskSvg: string;
  openPosePngBuffer: Buffer;
  maskPngBuffer: Buffer;
}

const DEFAULT_WIDTH = 768;
const DEFAULT_HEIGHT = 1024;

function clamp(v: number, min = 0, max = 1000): number {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : 500));
}

function toPx(pt: [number, number], w: number, h: number): [number, number] {
  return [Math.round((clamp(pt[0]) / 1000) * w), Math.round((clamp(pt[1]) / 1000) * h)];
}

/**
 * Generates a clean, anatomically safe, shot-framing-aware PoseBlueprint using
 * curated manhwa pose presets (strictly 2 arms, 2 hands, 2 legs).
 */
export function buildDefaultPoseBlueprint(params: {
  characterIds: string[];
  shotType?: string;
  action?: string;
  posePresetId?: string;
  leftHandTaskPreset?: string;
  rightHandTaskPreset?: string;
  previousPresetId?: string;
}): PoseBlueprint {
  const frame = inferFrameFromShotType(params.shotType);
  const preset =
    getPosePresetById(params.posePresetId) ||
    suggestPosePresetForPanel({
      shotType: params.shotType,
      action: params.action,
      previousPresetId: params.previousPresetId,
    });
  const leftTask = getHandTaskPresetById(params.leftHandTaskPreset || preset.defaultLeftHand);
  const rightTask = getHandTaskPresetById(params.rightHandTaskPreset || preset.defaultRightHand);

  const actorIds = params.characterIds.slice(0, 2);
  const actors: PoseActorBlueprint[] = actorIds.map((id, idx) => {
    const cx = actorIds.length === 1 ? 500 : idx === 0 ? 320 : 680;
    return {
      characterId: id,
      zone: actorIds.length === 1 ? "mg-center" : idx === 0 ? "mg-left" : "mg-right",
      facing: actorIds.length === 1 ? preset.facing : idx === 0 ? "3/4-right" : "3/4-left",
      stance: preset.id,
      joints: adaptJointsForFrame(preset.jointsOffset, cx, frame),
      leftHandTask: leftTask?.directiveEn || "relaxed naturally at side",
      rightHandTask: rightTask?.directiveEn || "relaxed naturally at side",
    };
  });

  return {
    frame,
    actors,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Generates an OpenPose-compatible color-coded skeleton SVG (black background, standard limb colors)
 * AND a matching black-background/white-actor Inpaint mask SVG for ComfyUI background locking.
 */
export function buildPoseSvgs(
  blueprint: PoseBlueprint,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
): { openPoseSvg: string; maskSvg: string } {
  const strokeW = Math.max(6, Math.round(Math.min(width, height) * 0.012));
  const jointR = Math.max(5, Math.round(strokeW * 0.72));

  const limbLines: string[] = [];
  const jointDots: string[] = [];
  const maskShapes: string[] = [];

  for (const actor of blueprint.actors.slice(0, 3)) {
    const j = actor.joints;
    const head = toPx(j.head, width, height);
    const neck = toPx(j.neck, width, height);
    const ls = toPx(j.lShoulder, width, height);
    const rs = toPx(j.rShoulder, width, height);
    const le = toPx(j.lElbow, width, height);
    const lw = toPx(j.lWrist, width, height);
    const re = toPx(j.rElbow, width, height);
    const rw = toPx(j.rWrist, width, height);
    const hip = toPx(j.hip, width, height);
    const lk = toPx(j.lKnee, width, height);
    const rk = toPx(j.rKnee, width, height);
    const la = toPx(j.lAnkle, width, height);
    const ra = toPx(j.rAnkle, width, height);

    // OpenPose standard color coding so ControlNet OpenPose reads left/right distinctly
    const segments: Array<[[number, number], [number, number], string]> = [
      [neck, head, "#ff0055"],
      [neck, rs, "#ff5500"],
      [rs, re, "#ffaa00"],
      [re, rw, "#ffff00"],
      [neck, ls, "#55ff00"],
      [ls, le, "#00ff55"],
      [le, lw, "#00ffaa"],
      [neck, hip, "#00aaff"],
      [hip, rk, "#0055ff"],
      [rk, ra, "#0000ff"],
      [hip, lk, "#aa00ff"],
      [lk, la, "#ff00aa"],
    ];

    for (const [a, b, color] of segments) {
      limbLines.push(
        `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round" />`,
      );
    }

    const pts: Array<[[number, number], string]> = [
      [head, "#ff0000"],
      [neck, "#ff5500"],
      [rs, "#ffaa00"],
      [re, "#ffff00"],
      [rw, "#aaff00"],
      [ls, "#55ff00"],
      [le, "#00ff55"],
      [lw, "#00ffaa"],
      [hip, "#00aaff"],
      [rk, "#0055ff"],
      [ra, "#5500ff"],
      [lk, "#aa00ff"],
      [la, "#ff00aa"],
    ];

    for (const [pt, color] of pts) {
      jointDots.push(`<circle cx="${pt[0]}" cy="${pt[1]}" r="${jointR}" fill="${color}" />`);
    }

    if (actor.propAnchor) {
      const propPt = toPx(actor.propAnchor.at, width, height);
      jointDots.push(
        `<rect x="${propPt[0] - 18}" y="${propPt[1] - 28}" width="36" height="56" rx="6" fill="none" stroke="#38bdf8" stroke-width="3" />`,
      );
    }

    // Bounding inpaint mask around actor so background landmarks outside remain 100% locked
    const xs = [head[0], ls[0], rs[0], le[0], re[0], lw[0], rw[0], lk[0], rk[0], la[0], ra[0]];
    const ys = [head[1], neck[1], lw[1], rw[1], hip[1], lk[1], rk[1], la[1], ra[1]];
    const padX = Math.round(width * 0.08);
    const padY = Math.round(height * 0.06);
    const minX = Math.max(0, Math.min(...xs) - padX);
    const maxX = Math.min(width, Math.max(...xs) + padX);
    const minY = Math.max(0, Math.min(...ys) - padY);
    const maxY = Math.min(height, Math.max(...ys) + padY);
    maskShapes.push(
      `<rect x="${minX}" y="${minY}" width="${Math.max(24, maxX - minX)}" height="${Math.max(24, maxY - minY)}" rx="28" fill="#ffffff" />`,
    );
  }

  const openPoseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#000000" />
  ${limbLines.join("\n  ")}
  ${jointDots.join("\n  ")}
</svg>`;

  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#000000" />
  ${maskShapes.join("\n  ")}
</svg>`;

  return { openPoseSvg, maskSvg };
}

/**
 * Renders both the OpenPose skeleton guide PNG and the Inpaint mask PNG locally using sharp (<15ms, zero AI cost).
 */
export async function renderPoseBlueprintToPngs(
  blueprint: PoseBlueprint,
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
): Promise<RenderedPoseAssets> {
  const sharp = (await import("sharp")).default;
  const { openPoseSvg, maskSvg } = buildPoseSvgs(blueprint, width, height);
  const [openPosePngBuffer, maskPngBuffer] = await Promise.all([
    sharp(Buffer.from(openPoseSvg)).png().toBuffer(),
    sharp(Buffer.from(maskSvg)).blur(8).png().toBuffer(),
  ]);
  return { openPoseSvg, maskSvg, openPosePngBuffer, maskPngBuffer };
}
