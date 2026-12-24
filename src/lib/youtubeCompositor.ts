import type { StoryboardPanel } from "../types/studio";

export type YouTubeLayoutMode = "ambient" | "spread-2" | "spread-3" | "focal-crop" | "scroll-pan";

export const YOUTUBE_LAYOUT_META: {
  id: YouTubeLayoutMode;
  labelAr: string;
  shortDescAr: string;
}[] = [
  {
    id: "ambient",
    labelAr: "خلفية ضبابية (بدون قص)",
    shortDescAr: "اللوحة كاملة في المنتصف فوق خلفية ضبابية من نفس الصورة — لا يقص الرأس أو الأقدام.",
  },
  {
    id: "spread-2",
    labelAr: "عرض لوحتين متجاورتين",
    shortDescAr: "لوحتان عموديتان جنباً إلى جنب مع إبراز اللوحة النشطة وإعتام خفيف للأخرى.",
  },
  {
    id: "spread-3",
    labelAr: "عرض 3 لوحات (شريط كوميكس)",
    shortDescAr: "ثلاث لوحات متتالية تملأ شاشة 16:9 بسياق سينمائي متكامل دون فقدان أي تفصيلة.",
  },
  {
    id: "focal-crop",
    labelAr: "قصّ بؤري يدوي (16:9)",
    shortDescAr: "يملأ الإطار العرضي بالكامل مع شريط يدوي لتحديد الارتفاع البؤري (الرأس / الوجه / الحركة).",
  },
  {
    id: "scroll-pan",
    labelAr: "تمرير رأسي سينمائي",
    shortDescAr: "حركة كاميرا ناعمة من أعلى اللوحة لأسفلها داخل إطار 16:9 عند تصدير الفيديو (WebM / FFmpeg).",
  },
];

export function detectImageExtension(mimeOrType?: string | null, urlFallback?: string | null): string {
  const mime = (mimeOrType || "").toLowerCase();
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("gif")) return "gif";
  if (mime.includes("svg")) return "svg";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";

  const u = (urlFallback || "").toLowerCase();
  if (u.startsWith("data:image/png")) return "png";
  if (u.startsWith("data:image/webp")) return "webp";
  if (u.startsWith("data:image/jpeg") || u.startsWith("data:image/jpg")) return "jpg";
  const match = u.match(/\.([a-z0-9]{3,4})(?:[?#]|$)/);
  if (match && ["png", "jpg", "jpeg", "webp", "gif"].includes(match[1])) {
    return match[1] === "jpeg" ? "jpg" : match[1];
  }
  return "jpg";
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  focalYPercent = 50,
) {
  const srcW = Math.max(1, img.naturalWidth);
  const srcH = Math.max(1, img.naturalHeight);
  const srcAspect = srcW / srcH;
  const dstAspect = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstAspect;
    const maxSy = Math.max(0, srcH - sh);
    const clampedY = Math.max(0, Math.min(100, focalYPercent)) / 100;
    sy = maxSy * clampedY;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawAmbientBackground(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  w: number,
  h: number,
) {
  ctx.fillStyle = "#0a0d14";
  ctx.fillRect(0, 0, w, h);

  if (img) {
    ctx.save();
    ctx.filter = "blur(34px) saturate(1.18) brightness(0.46)";
    // Overscan slightly to hide blurred edge bleed
    drawCoverImage(ctx, img, -48, -32, w + 96, h + 64, 42);
    ctx.restore();
  }

  // Subtle radial vignette for editorial depth
  const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.68);
  grad.addColorStop(0, "rgba(0,0,0,0.06)");
  grad.addColorStop(1, "rgba(5,8,14,0.68)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawPlaceholderCard(
  ctx: CanvasRenderingContext2D,
  panel: StoryboardPanel,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  ctx.save();
  drawRoundedRectPath(ctx, dx, dy, dw, dh, 14);
  ctx.fillStyle = "#131926";
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#93c5fd";
  ctx.font = `bold ${Math.max(16, Math.round(dw * 0.08))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(`#${String(panel.orderIndex).padStart(2, "0")}`, dx + dw / 2, dy + dh / 2 - 12);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `${Math.max(12, Math.round(dw * 0.05))}px sans-serif`;
  const text = (panel.action || "لوحة بانتظار الرسم").slice(0, 34);
  ctx.fillText(text, dx + dw / 2, dy + dh / 2 + 22, dw - 24);
  ctx.restore();
}

export interface ComposeFrameOptions {
  mode: YouTubeLayoutMode;
  width: number;
  height: number;
  activePanel: StoryboardPanel;
  activeImage: HTMLImageElement | null;
  neighborPanels?: { panel: StoryboardPanel; image: HTMLImageElement | null }[];
  /** 0.0 -> 1.0 animation progress (used by scroll-pan and subtle Ken Burns) */
  progress?: number;
  focalYPercent?: number;
  captionText?: string;
}

/**
 * Pure local 16:9 compositor for YouTube frames — zero AI image calls.
 */
export function renderYouTubeFrame(
  ctx: CanvasRenderingContext2D,
  opts: ComposeFrameOptions,
): void {
  const {
    mode,
    width: w,
    height: h,
    activePanel,
    activeImage,
    neighborPanels = [],
    progress = 0.5,
    focalYPercent,
    captionText,
  } = opts;

  const effectiveFocalY =
    typeof focalYPercent === "number"
      ? focalYPercent
      : typeof activePanel.focalYPercent === "number"
        ? activePanel.focalYPercent
        : 22;

  if (mode === "focal-crop" && activeImage) {
    ctx.fillStyle = "#0a0d14";
    ctx.fillRect(0, 0, w, h);
    drawCoverImage(ctx, activeImage, 0, 0, w, h, effectiveFocalY);
  } else if (mode === "scroll-pan" && activeImage) {
    drawAmbientBackground(ctx, activeImage, w, h);
    // Smooth vertical pan inside a wide theatrical crop window
    const clampedP = Math.max(0, Math.min(1, progress));
    const targetH = Math.round(h * 0.94);
    const maxW = Math.round(w * 0.62);
    const srcAspect = Math.max(0.25, activeImage.naturalWidth / Math.max(1, activeImage.naturalHeight));
    const drawW = Math.min(maxW, Math.round(targetH * Math.max(srcAspect * 1.15, 0.72)));
    const dx = Math.round((w - drawW) / 2);
    const dy = Math.round((h - targetH) / 2);

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 32;
    drawRoundedRectPath(ctx, dx, dy, drawW, targetH, 12);
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, dx, dy, drawW, targetH, 12);
    ctx.clip();
    drawCoverImage(ctx, activeImage, dx, dy, drawW, targetH, clampedP * 100);
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, dx, dy, drawW, targetH, 12);
    ctx.stroke();
  } else if ((mode === "spread-2" || mode === "spread-3") && neighborPanels.length > 0) {
    drawAmbientBackground(ctx, activeImage, w, h);
    const count = mode === "spread-2" ? 2 : 3;
    const slots = neighborPanels.slice(0, count);
    const padX = Math.round(w * 0.045);
    const padY = Math.round(h * 0.075);
    const gutter = Math.round(w * 0.022);
    const totalGutter = gutter * Math.max(0, slots.length - 1);
    const slotW = Math.floor((w - padX * 2 - totalGutter) / Math.max(1, slots.length));
    const slotH = h - padY * 2;

    slots.forEach((slot, idx) => {
      const isCurrent = slot.panel.id === activePanel.id;
      const sx = padX + idx * (slotW + gutter);
      const sy = padY;

      ctx.save();
      ctx.globalAlpha = isCurrent ? 1 : 0.62;
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = isCurrent ? 28 : 14;
      drawRoundedRectPath(ctx, sx, sy, slotW, slotH, 12);
      ctx.fillStyle = "#0b0f17";
      ctx.fill();
      ctx.restore();

      if (slot.image) {
        ctx.save();
        drawRoundedRectPath(ctx, sx, sy, slotW, slotH, 12);
        ctx.clip();
        drawCoverImage(
          ctx,
          slot.image,
          sx,
          sy,
          slotW,
          slotH,
          typeof slot.panel.focalYPercent === "number" ? slot.panel.focalYPercent : 26,
        );
        if (!isCurrent) {
          ctx.fillStyle = "rgba(8,11,18,0.34)";
          ctx.fillRect(sx, sy, slotW, slotH);
        }
        ctx.restore();
      } else {
        drawPlaceholderCard(ctx, slot.panel, sx, sy, slotW, slotH);
      }

      ctx.save();
      drawRoundedRectPath(ctx, sx, sy, slotW, slotH, 12);
      ctx.strokeStyle = isCurrent ? "rgba(212,175,106,0.92)" : "rgba(255,255,255,0.16)";
      ctx.lineWidth = isCurrent ? 4 : 1.5;
      ctx.stroke();
      ctx.restore();
    });
  } else {
    // Default "ambient" Blur Stage: full uncropped vertical panel centered over blurred copy
    drawAmbientBackground(ctx, activeImage, w, h);
    const padY = Math.round(h * 0.055);
    const maxH = h - padY * 2;
    const maxW = Math.round(w * 0.78);

    if (activeImage) {
      const srcW = Math.max(1, activeImage.naturalWidth);
      const srcH = Math.max(1, activeImage.naturalHeight);
      const scale = Math.min(maxW / srcW, maxH / srcH);
      const drawW = Math.round(srcW * scale);
      const drawH = Math.round(srcH * scale);
      const dx = Math.round((w - drawW) / 2);
      const dy = Math.round((h - drawH) / 2);

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.68)";
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 12;
      drawRoundedRectPath(ctx, dx, dy, drawW, drawH, 14);
      ctx.fillStyle = "#0a0d14";
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, dx, dy, drawW, drawH, 14);
      ctx.clip();
      ctx.drawImage(activeImage, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, dx, dy, drawW, drawH, 14);
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    } else {
      const cardW = Math.round(maxH * 0.56);
      const dx = Math.round((w - cardW) / 2);
      drawPlaceholderCard(ctx, activePanel, dx, padY, cardW, maxH);
    }
  }

  // Optional clean bottom caption bar for preview clarity (never mutates stored panel art)
  if (captionText && captionText.trim().length > 0) {
    const clean = captionText.trim().slice(0, 120);
    const barH = Math.round(h * 0.11);
    const grad = ctx.createLinearGradient(0, h - barH * 1.4, 0, h);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - barH * 1.4, w, barH * 1.4);

    ctx.save();
    ctx.direction = "rtl";
    ctx.font = `600 ${Math.max(18, Math.round(h * 0.036))}px "Alexandria", "IBM Plex Sans Arabic", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8fafc";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 8;
    ctx.fillText(clean, w / 2, h - Math.round(h * 0.045), w - Math.round(w * 0.1));
    ctx.restore();
  }
}

export function buildSpreadGroupForPanel(
  panels: StoryboardPanel[],
  activeIndex: number,
  groupSize: 2 | 3,
  imageMap: Map<string, HTMLImageElement | null>,
): { panel: StoryboardPanel; image: HTMLImageElement | null }[] {
  if (panels.length === 0) return [];
  const start =
    panels.length <= groupSize
      ? 0
      : Math.min(Math.max(0, activeIndex - Math.floor((groupSize - 1) / 2)), panels.length - groupSize);
  return panels.slice(start, start + groupSize).map((p) => ({
    panel: p,
    image: imageMap.get(p.id) ?? null,
  }));
}

export function buildFfmpegRenderInstructions(
  mode: YouTubeLayoutMode,
  panelEntries: { file: string; durationSec: number }[],
  outputName = "chapter-youtube-16x9.mp4",
): string {
  const lines: string[] = [
    "# أوامر FFmpeg لتحويل لوحات سِفر العمودية إلى فيديو YouTube 16:9 محلياً بدون أي صور AI إضافية",
    `# النمط المختار: ${mode}`,
    "# تأكد من وجود ffmpeg مثبتاً على جهازك، وشغّل الأوامر من داخل هذا المجلد.",
    "",
  ];

  if (mode === "ambient") {
    lines.push("# مثال تحويل صورة عمودية واحدة إلى لقطة 16:9 بخلفية ضبابية (بدون قص):");
    const sample = panelEntries[0]?.file || "images/01_panel.png";
    const dur = Math.max(3, Math.round(panelEntries[0]?.durationSec || 5));
    lines.push(
      `ffmpeg -loop 1 -i "${sample}" -t ${dur} -filter_complex "[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=28:12,eq=brightness=-0.16[bg];[0:v]scale=-2:980[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2" -c:v libx264 -pix_fmt yuv420p -r 30 clip_01.mp4`,
    );
  } else if (mode === "scroll-pan") {
    lines.push("# مثال تمرير رأسي سينمائي (Pan Top→Bottom) لصورة عمودية واحدة:");
    const sample = panelEntries[0]?.file || "images/01_panel.png";
    const dur = Math.max(4, Math.round(panelEntries[0]?.durationSec || 6));
    lines.push(
      `ffmpeg -loop 1 -i "${sample}" -t ${dur} -vf "scale=1280:-2,crop=1280:720:0:'min(ih-720,(ih-720)*t/${dur})'" -c:v libx264 -pix_fmt yuv420p -r 30 clip_01.mp4`,
    );
  } else {
    lines.push("# لدمج الإطارات الجاهزة في مجلد youtube-frames/ مع التوقيت إلى ملف MP4:");
  }

  lines.push("");
  lines.push("# قائمة التجميع الجاهزة (concat-frames.txt) بعد تحويل أو استخدام youtube-frames/:");
  lines.push("ffmpeg -f concat -safe 0 -i concat-frames.txt -vsync vfr -pix_fmt yuv420p -c:v libx264 -r 30 " + outputName);
  lines.push("# مع إضافة ترجمة عربية SRT:");
  lines.push(`# ffmpeg -i ${outputName} -vf subtitles=captions-ar.srt -c:a copy final-subtitled.mp4`);
  return lines.join("\n") + "\n";
}

export async function recordYouTubeWebM(opts: {
  panels: StoryboardPanel[];
  durationsSec: number[];
  imageMap: Map<string, HTMLImageElement | null>;
  mode: YouTubeLayoutMode;
  width?: number;
  height?: number;
  fps?: number;
  onProgress?: (pct: number, currentPanel: number, totalPanels: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    panels,
    durationsSec,
    imageMap,
    mode,
    width = 1280,
    height = 720,
    fps = 24,
    onProgress,
    signal,
  } = opts;

  if (typeof MediaRecorder === "undefined") {
    throw new Error("المتصفح لا يدعم تسجيل الفيديو المحلي (MediaRecorder). استخدم حزمة ZIP + FFmpeg.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّر إنشاء مساحة الرسم (Canvas).");

  const mimeCandidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(
    stream,
    selectedMime ? { mimeType: selectedMime, videoBitsPerSecond: 3_500_000 } : undefined,
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: selectedMime || "video/webm" }));
    };
    recorder.onerror = () => reject(new Error("فشل ترميز فيديو WebM محلياً."));
  });

  recorder.start();
  const totalSec = durationsSec.reduce((a, b) => a + b, 0) || 1;
  let elapsedTotal = 0;

  try {
    for (let i = 0; i < panels.length; i++) {
      if (signal?.aborted) break;
      const panel = panels[i];
      const img = imageMap.get(panel.id) ?? null;
      const durSec = Math.max(2, Math.min(8, durationsSec[i] || 3.5));
      const frameCount = Math.max(1, Math.round(durSec * fps));
      const neighbors =
        mode === "spread-2"
          ? buildSpreadGroupForPanel(panels, i, 2, imageMap)
          : mode === "spread-3"
            ? buildSpreadGroupForPanel(panels, i, 3, imageMap)
            : [];
      const firstLine = panel.bubbles.find((b) => b.kind !== "sfx" && b.text.trim())?.text || "";

      for (let f = 0; f < frameCount; f++) {
        if (signal?.aborted) break;
        const p = frameCount > 1 ? f / (frameCount - 1) : 0.5;
        renderYouTubeFrame(ctx, {
          mode,
          width,
          height,
          activePanel: panel,
          activeImage: img,
          neighborPanels: neighbors,
          progress: p,
          captionText: firstLine,
        });
        const pct = Math.min(99, Math.round(((elapsedTotal + p * durSec) / totalSec) * 100));
        onProgress?.(pct, i + 1, panels.length);
        await new Promise((r) => window.setTimeout(r, Math.round(1000 / fps)));
      }
      elapsedTotal += durSec;
    }
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }

  onProgress?.(100, panels.length, panels.length);
  return stopped;
}
