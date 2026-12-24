import JSZip from "jszip";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  FileText,
  Film,
  FolderArchive,
  Play,
  Scissors,
  Smartphone,
  Square,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ASSET_COVER_CH1 } from "../data/seedProject";
import { exportChapterToFountain } from "../lib/comicScriptEngine";
import {
  buildCleanScriptText,
  buildMediaExportPlan,
  buildPackReadme,
  buildSrtFromPlan,
  cleanFileSlug,
  computeCropRect,
  formatClock,
  type MediaExportKind,
  type ShotCropMode,
} from "../lib/mediaExportPack";
import {
  buildMarkdownBible,
  buildModelSwitchPack,
  buildPanelSvg,
  compilePanelPrompt,
  resolveChapterSize,
  triggerFileDownload,
} from "../lib/promptCompiler";
import {
  buildFfmpegRenderInstructions,
  buildSpreadGroupForPanel,
  detectImageExtension,
  recordYouTubeWebM,
  renderYouTubeFrame,
  YOUTUBE_LAYOUT_META,
  type YouTubeLayoutMode,
} from "../lib/youtubeCompositor";
import type { ChapterEntry, StoryboardPanel, StudioProject } from "../types/studio";

interface ExportModalProps {
  project: StudioProject;
  onUpdateProject?: (updater: (prev: StudioProject) => StudioProject) => void;
  onClose: () => void;
  onImportProject: (project: StudioProject) => void;
  onNotify: (msg: string) => void;
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

async function renderFallbackCardBlob(
  panel: StoryboardPanel,
  chapterNumber: number,
  width: number,
  height: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#111724";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#364255";
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  ctx.fillStyle = "#93c5fd";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`CH ${String(chapterNumber).padStart(2, "0")} · PANEL ${String(panel.orderIndex).padStart(2, "0")}`, width / 2, height / 2 - 20);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "22px sans-serif";
  const snippet = (panel.action || "Clean panel slot").slice(0, 64);
  ctx.fillText(snippet, width / 2, height / 2 + 28);

  return canvasToJpegBlob(canvas, 0.85);
}

async function sliceImageLocallyToJpeg(
  img: HTMLImageElement,
  mode: ShotCropMode,
  outW: number,
  outH: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const rect = computeCropRect(img.naturalWidth, img.naturalHeight, mode, outW / outH);
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outW, outH);
  return canvasToJpegBlob(canvas, 0.88);
}

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function ExportModal({
  project,
  onUpdateProject,
  onClose,
  onImportProject,
  onNotify,
}: ExportModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webmAbortRef = useRef<AbortController | null>(null);

  const defaultChapter =
    project.chapters.find((c) => c.panels.some((p) => Boolean(p.imageUrl))) || project.chapters[0];

  const [activeTab, setActiveTab] = useState<"media" | "backup">("media");
  const [selectedChapterId, setSelectedChapterId] = useState<string>(defaultChapter?.id || "");
  const [includeCrops, setIncludeCrops] = useState<boolean>(true);
  const [previewKind, setPreviewKind] = useState<MediaExportKind>("youtube");
  const [youtubeLayout, setYoutubeLayout] = useState<YouTubeLayoutMode>(
    (project.youtubeDefaultLayout as YouTubeLayoutMode) || "ambient",
  );
  const [previewPanelIdx, setPreviewPanelIdx] = useState<number>(0);
  const [localFocalYByPanel, setLocalFocalYByPanel] = useState<Record<string, number>>({});
  const [loadedPreviewImages, setLoadedPreviewImages] = useState<Map<string, HTMLImageElement | null>>(
    () => new Map(),
  );
  const [webmProgress, setWebmProgress] = useState<{ pct: number; cur: number; total: number } | null>(null);
  const [busyKind, setBusyKind] = useState<MediaExportKind | "production" | "webm" | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<{ filename: string; summary: string } | null>(null);
  const [copiedScript, setCopiedScript] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);

  const selectedChapter: ChapterEntry | undefined =
    project.chapters.find((c) => c.id === selectedChapterId) || project.chapters[0];

  const sortedPanels = useMemo(
    () => (selectedChapter ? [...selectedChapter.panels].sort((a, b) => a.orderIndex - b.orderIndex) : []),
    [selectedChapter],
  );

  const safePreviewIdx = sortedPanels.length > 0 ? Math.min(previewPanelIdx, sortedPanels.length - 1) : 0;
  const activePreviewPanel = sortedPanels[safePreviewIdx] || null;
  const activeFocalY = activePreviewPanel
    ? (localFocalYByPanel[activePreviewPanel.id] ?? activePreviewPanel.focalYPercent ?? 22)
    : 22;

  useEffect(() => {
    setPreviewPanelIdx(0);
  }, [selectedChapterId]);

  // Preload up to 24 panel images for live 16:9 canvas preview & spreads
  useEffect(() => {
    let alive = true;
    const panelsToLoad = sortedPanels.slice(0, 24).filter((p) => Boolean(p.imageUrl));
    if (panelsToLoad.length === 0) {
      setLoadedPreviewImages(new Map());
      return;
    }
    Promise.all(
      panelsToLoad.map(async (p) => [p.id, await loadHtmlImage(String(p.imageUrl))] as const),
    ).then((entries) => {
      if (!alive) return;
      setLoadedPreviewImages(new Map(entries));
    });
    return () => {
      alive = false;
    };
  }, [sortedPanels]);

  // Draw live 16:9 canvas preview whenever mode, panel, focalY, or images change
  useEffect(() => {
    if (activeTab !== "media" || !activePreviewPanel) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const neighbors =
      youtubeLayout === "spread-2"
        ? buildSpreadGroupForPanel(sortedPanels, safePreviewIdx, 2, loadedPreviewImages)
        : youtubeLayout === "spread-3"
          ? buildSpreadGroupForPanel(sortedPanels, safePreviewIdx, 3, loadedPreviewImages)
          : [];
    const firstCaption =
      activePreviewPanel.bubbles.find((b) => b.kind !== "sfx" && b.text.trim())?.text || "";

    renderYouTubeFrame(ctx, {
      mode: youtubeLayout,
      width: canvas.width,
      height: canvas.height,
      activePanel: activePreviewPanel,
      activeImage: loadedPreviewImages.get(activePreviewPanel.id) ?? null,
      neighborPanels: neighbors,
      progress: 0.35,
      focalYPercent: activeFocalY,
      captionText: firstCaption,
    });
  }, [
    activeTab,
    activePreviewPanel,
    activeFocalY,
    loadedPreviewImages,
    safePreviewIdx,
    sortedPanels,
    youtubeLayout,
  ]);

  const handleSelectYoutubeLayout = (mode: YouTubeLayoutMode) => {
    setYoutubeLayout(mode);
    onUpdateProject?.((prev) => ({
      ...prev,
      youtubeDefaultLayout: mode === "ambient" || mode === "spread-2" || mode === "spread-3" || mode === "focal-crop" || mode === "scroll-pan" ? mode : "ambient",
    }));
  };

  const handleChangeFocalY = (val: number) => {
    if (!activePreviewPanel || !selectedChapter) return;
    const clamped = Math.max(0, Math.min(100, Math.round(val)));
    setLocalFocalYByPanel((prev) => ({ ...prev, [activePreviewPanel.id]: clamped }));
    onUpdateProject?.((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === selectedChapter.id
          ? {
              ...c,
              panels: c.panels.map((p) =>
                p.id === activePreviewPanel.id ? { ...p, focalYPercent: clamped } : p,
              ),
            }
          : c,
      ),
    }));
  };

  const reelsPlan = useMemo(
    () => (selectedChapter ? buildMediaExportPlan(selectedChapter, "reels", false) : null),
    [selectedChapter],
  );
  const youtubePlan = useMemo(
    () => (selectedChapter ? buildMediaExportPlan(selectedChapter, "youtube", includeCrops) : null),
    [selectedChapter, includeCrops],
  );

  const activePreviewPlan = previewKind === "youtube" ? youtubePlan : reelsPlan;
  const previewScript = useMemo(() => {
    if (!selectedChapter || !activePreviewPlan) return "";
    return buildCleanScriptText(project.title, selectedChapter, activePreviewPlan);
  }, [project.title, selectedChapter, activePreviewPlan]);

  const handleRecordWebM = async () => {
    if (!selectedChapter || sortedPanels.length === 0) return;
    const abortCtrl = new AbortController();
    webmAbortRef.current = abortCtrl;
    setBusyKind("webm");
    setWebmProgress({ pct: 0, cur: 1, total: sortedPanels.length });
    setDownloadStatus(null);
    try {
      const fullMap = new Map<string, HTMLImageElement | null>(loadedPreviewImages);
      for (const p of sortedPanels) {
        if (p.imageUrl && !fullMap.has(p.id)) {
          fullMap.set(p.id, await loadHtmlImage(p.imageUrl));
        }
      }
      const durations = sortedPanels.map((p) => {
        const beat = youtubePlan?.beats.find((b) => b.panelId === p.id && b.cropMode === "full");
        return beat ? Math.min(6, Math.max(2.5, beat.durationSec)) : 3.5;
      });
      const blob = await recordYouTubeWebM({
        panels: sortedPanels,
        durationsSec: durations,
        imageMap: fullMap,
        mode: youtubeLayout,
        width: 1280,
        height: 720,
        fps: 24,
        signal: abortCtrl.signal,
        onProgress: (pct, cur, total) => setWebmProgress({ pct, cur, total }),
      });
      if (!abortCtrl.signal.aborted) {
        const slug = cleanFileSlug(`${project.id}-ch-${String(selectedChapter.number).padStart(2, "0")}`);
        const filename = `${slug}-youtube-${youtubeLayout}.webm`;
        triggerBlobDownload(filename, blob);
        const summary = `فيديو WebM محلي 16:9 (${sortedPanels.length} لوحة · نمط ${youtubeLayout} · صفر صور AI إضافية)`;
        setDownloadStatus({ filename, summary });
        onNotify(`تم تصدير فيديو YouTube المحلي (${filename}).`);
      } else {
        onNotify("تم إلغاء تسجيل فيديو WebM.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذّر تسجيل فيديو WebM محلياً.";
      onNotify(msg);
    } finally {
      webmAbortRef.current = null;
      setBusyKind(null);
      setWebmProgress(null);
    }
  };

  const handleDownloadMediaZip = async (kind: MediaExportKind) => {
    if (!selectedChapter) return;
    const plan = kind === "youtube" ? youtubePlan : reelsPlan;
    if (!plan) return;

    setBusyKind(kind);
    setDownloadStatus(null);
    try {
      const zip = new JSZip();
      const slug = cleanFileSlug(`${project.id}-ch-${String(selectedChapter.number).padStart(2, "0")}`);
      const rootFolderName = `${slug}-${kind}`;
      const root = zip.folder(rootFolderName) || zip;
      const imagesDir = root.folder("images");
      const ytFramesDir = kind === "youtube" ? root.folder("youtube-frames") : null;
      const cropsDir = kind === "youtube" && includeCrops ? root.folder("crops") : null;

      const panels = [...selectedChapter.panels].sort((a, b) => a.orderIndex - b.orderIndex);
      const loadedMap = new Map<string, HTMLImageElement | null>();
      const sourceFileByPanel = new Map<string, string>();
      const concatLines: string[] = [];
      const ffmpegEntries: { file: string; durationSec: number }[] = [];

      for (const panel of panels) {
        const baseName = `${String(panel.orderIndex).padStart(2, "0")}_ch${String(selectedChapter.number).padStart(2, "0")}-p${String(panel.orderIndex).padStart(2, "0")}`;
        let cleanAdded = false;

        if (panel.imageUrl) {
          try {
            const resp = await fetch(panel.imageUrl);
            if (resp.ok) {
              const rawBlob = await resp.blob();
              const ext = detectImageExtension(rawBlob.type || resp.headers.get("content-type"), panel.imageUrl);
              const fileRel = `images/${baseName}.${ext}`;
              imagesDir?.file(`${baseName}.${ext}`, rawBlob);
              sourceFileByPanel.set(panel.id, fileRel);
              cleanAdded = true;
            }
          } catch {
            // Fall through to canvas card below
          }
          if (cropsDir || ytFramesDir) {
            loadedMap.set(panel.id, await loadHtmlImage(panel.imageUrl));
          }
        }

        if (!cleanAdded) {
          const fallback = await renderFallbackCardBlob(
            panel,
            selectedChapter.number,
            kind === "youtube" ? 1280 : 720,
            kind === "youtube" ? 720 : 1280,
          );
          if (fallback) {
            imagesDir?.file(`${baseName}.jpg`, fallback);
            sourceFileByPanel.set(panel.id, `images/${baseName}.jpg`);
          }
        }
      }

      if (ytFramesDir) {
        const frameCanvas = document.createElement("canvas");
        frameCanvas.width = 1280;
        frameCanvas.height = 720;
        const fCtx = frameCanvas.getContext("2d");

        for (let i = 0; i < panels.length; i++) {
          const panel = panels[i];
          const baseName = `${String(panel.orderIndex).padStart(2, "0")}_ch${String(selectedChapter.number).padStart(2, "0")}-p${String(panel.orderIndex).padStart(2, "0")}`;
          const img = loadedMap.get(panel.id) ?? null;
          const neighbors =
            youtubeLayout === "spread-2"
              ? buildSpreadGroupForPanel(panels, i, 2, loadedMap)
              : youtubeLayout === "spread-3"
                ? buildSpreadGroupForPanel(panels, i, 3, loadedMap)
                : [];
          const beatDur =
            plan.beats.find((b) => b.panelId === panel.id && b.cropMode === "full")?.durationSec || 4;
          const frameFile = `${baseName}_16x9.jpg`;
          if (fCtx) {
            renderYouTubeFrame(fCtx, {
              mode: youtubeLayout,
              width: 1280,
              height: 720,
              activePanel: panel,
              activeImage: img,
              neighborPanels: neighbors,
              progress: 0.3,
              focalYPercent: localFocalYByPanel[panel.id] ?? panel.focalYPercent ?? 22,
            });
            const frameBlob = await canvasToJpegBlob(frameCanvas, 0.9);
            if (frameBlob) ytFramesDir.file(frameFile, frameBlob);
          }
          concatLines.push(`file 'youtube-frames/${frameFile}'`);
          concatLines.push(`duration ${Math.max(2, beatDur).toFixed(1)}`);
          ffmpegEntries.push({
            file: sourceFileByPanel.get(panel.id) || `images/${baseName}.jpg`,
            durationSec: beatDur,
          });
        }
        if (panels.length > 0) {
          const lastBase = `${String(panels[panels.length - 1].orderIndex).padStart(2, "0")}_ch${String(selectedChapter.number).padStart(2, "0")}-p${String(panels[panels.length - 1].orderIndex).padStart(2, "0")}`;
          concatLines.push(`file 'youtube-frames/${lastBase}_16x9.jpg'`);
        }
        root.file("concat-frames.txt", concatLines.join("\n") + "\n");
        root.file("render-ffmpeg.txt", buildFfmpegRenderInstructions(youtubeLayout, ffmpegEntries));
      }

      if (cropsDir) {
        for (const beat of plan.beats) {
          if (!beat.isReusedCrop) continue;
          const img = loadedMap.get(beat.panelId) || null;
          const filename = beat.outputFile.replace(/^crops\//, "");
          if (img) {
            const sliced = await sliceImageLocallyToJpeg(img, beat.cropMode, 1280, 720);
            if (sliced) {
              cropsDir.file(filename, sliced);
            }
          } else {
            const panel = panels.find((p) => p.id === beat.panelId);
            if (panel) {
              const fallback = await renderFallbackCardBlob(panel, selectedChapter.number, 1280, 720);
              if (fallback) cropsDir.file(filename, fallback);
            }
          }
        }
      }

      root.file("script-ar.txt", buildCleanScriptText(project.title, selectedChapter, plan));
      root.file("captions-ar.srt", buildSrtFromPlan(plan));
      root.file("README.txt", buildPackReadme(project.title, selectedChapter, plan));
      root.file(
        "shots-manifest.json",
        JSON.stringify(
          {
            project: project.title,
            chapter: selectedChapter.number,
            chapterTitle: selectedChapter.title,
            kind,
            youtubeLayout: kind === "youtube" ? youtubeLayout : undefined,
            bubbleFree: true,
            extraAiImagesGenerated: 0,
            uniquePanels: plan.totalPanels,
            totalShots: plan.totalShots,
            reusedCrops: plan.reusedCropCount,
            aiSavedPercent: plan.aiSavedPercent,
            estimatedDurationSec: plan.totalDurationSec,
            beats: plan.beats.map(({ imageUrl: _ignored, ...rest }) => rest),
          },
          null,
          2,
        ),
      );

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const filename = `${rootFolderName}.zip`;
      triggerBlobDownload(filename, zipBlob);

      const summary =
        kind === "youtube"
          ? `${plan.totalPanels} صور أصلية + ${plan.totalPanels} إطار 16:9 (${youtubeLayout}) + سكربت وSRT وFFmpeg`
          : `${plan.totalPanels} صور نظيفة بامتدادها الحقيقي + سكربت وملف SRT`;
      setDownloadStatus({ filename, summary });
      onNotify(`تم تنزيل مجلد ${kind === "youtube" ? "YouTube" : "Reels"} (${summary}).`);
    } catch {
      onNotify("تعذّر تجهيز ملف ZIP. جرّب مرة أخرى أو اختر فصلاً آخر.");
    } finally {
      setBusyKind(null);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(previewScript);
      setCopiedScript(true);
      onNotify("تم نسخ السكربت النصي المرتّب.");
      window.setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      onNotify("تعذّر النسخ التلقائي — يمكنك تنزيل ملف script-ar.txt مباشرة.");
    }
  };

  const handleDownloadScriptTxt = () => {
    if (!selectedChapter || !activePreviewPlan) return;
    const slug = cleanFileSlug(`${project.id}-ch-${String(selectedChapter.number).padStart(2, "0")}`);
    triggerFileDownload(`${slug}-${previewKind}-script-ar.txt`, previewScript, "text/plain;charset=utf-8");
    onNotify("تم تنزيل ملف السكربت النصي (TXT).");
  };

  const handleDownloadZipPackage = async () => {
    setBusyKind("production");
    try {
      const zip = new JSZip();
      zip.file("project.json", JSON.stringify(project, null, 2));
      zip.file("story-bible.md", buildMarkdownBible(project));
      zip.file("identity-pack.json", buildModelSwitchPack(project));

      const scriptsDir = zip.folder("scripts");
      const panelsDir = zip.folder("panels-svg");
      const comfyDir = zip.folder("comfyui-workflows");

      project.chapters.forEach((ch) => {
        const slug = `ch${String(ch.number).padStart(2, "0")}`;
        scriptsDir?.file(`${slug}.fountain`, exportChapterToFountain(project, ch));
        ch.panels.forEach((p) => {
          const pSlug = `${slug}-panel${String(p.orderIndex).padStart(2, "0")}`;
          panelsDir?.file(`${pSlug}.svg`, buildPanelSvg(p, ch));
          const compiled = compilePanelPrompt(project, p, ch);
          comfyDir?.file(`${pSlug}.json`, compiled.comfyWorkflowJson);
        });
      });

      const blob = await zip.generateAsync({ type: "blob" });
      triggerBlobDownload(`${project.id}-production-pack.zip`, blob);
      onNotify("تم تصدير حزمة الإنتاج الكاملة (ZIP): Fountain + SVG + ComfyUI JSON.");
    } catch {
      onNotify("تعذّر ضغط حزمة الإنتاج (ZIP). حاول تصدير الملفات منفردة.");
    } finally {
      setBusyKind(null);
    }
  };

  const handleDownloadJson = () => {
    triggerFileDownload(
      `${project.id}.json`,
      JSON.stringify(project, null, 2),
      "application/json;charset=utf-8",
    );
    onNotify("تم تنزيل نسخة المشروع الكاملة بصيغة JSON.");
  };

  const handleDownloadMarkdown = () => {
    triggerFileDownload(
      `${project.id}-bible.md`,
      buildMarkdownBible(project),
      "text/markdown;charset=utf-8",
    );
    onNotify("تم تصدير الموسوعة والفصول بصيغة Markdown.");
  };

  const handleDownloadPrompts = () => {
    const bundle = project.chapters.flatMap((ch) =>
      ch.panels.map((p) => {
        const compiled = compilePanelPrompt(project, p, ch);
        return {
          chapter: ch.number,
          panel: p.orderIndex,
          id: p.id,
          shotType: p.shotType,
          structuredPrompt: compiled.structuredText,
          negativePrompt: compiled.negativePrompt,
          bubbles: p.bubbles,
        };
      }),
    );
    triggerFileDownload(
      `${project.id}-panels.json`,
      JSON.stringify(bundle, null, 2),
      "application/json;charset=utf-8",
    );
    onNotify("تم تصدير حزمة أوصاف اللوحات (JSON) مع فصل طبقة الحوار.");
  };

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const isSafeImageUrl = (url: string | null | undefined) =>
    Boolean(url && /^(\/|https?:\/\/|data:image\/)/i.test(url));

  const handleDownloadCleanHtml = () => {
    const chaptersHtml = project.chapters
      .map((ch) => {
        const rev = ch.revisions.find((r) => r.id === ch.activeRevisionId);
        const effectiveCover =
          ch.coverImageUrl && !(project.seriesCoverUrl && ch.coverImageUrl === ASSET_COVER_CH1)
            ? ch.coverImageUrl
            : project.seriesCoverUrl || ch.coverImageUrl || null;
        const coverHtml = isSafeImageUrl(effectiveCover)
          ? `<div class="cover"><img src="${escapeHtml(String(effectiveCover))}" alt="غلاف الفصل ${ch.number}" /><div class="cover-overlay"><div class="cover-kicker">${escapeHtml(project.title)}</div><h2>${escapeHtml(ch.title)}</h2><div class="cover-meta">الفصل ${ch.number} · ${escapeHtml(ch.arcName)}</div></div></div>`
          : `<div class="chapter-head"><div class="cover-kicker">${escapeHtml(project.title)} · ${escapeHtml(ch.arcName)}</div><h2>الفصل ${ch.number}: ${escapeHtml(ch.title)}</h2></div>`;
        const panelsHtml = ch.panels
          .filter((p) => p.approvalStatus === "approved" || p.imageUrl || p.bubbles.length > 0)
          .map((p, idx) => {
            const prevGutter = idx > 0 ? ch.panels[idx - 1]?.gutterAfter : "none";
            const gutterPx =
              idx === 0
                ? 0
                : prevGutter === "none"
                  ? 0
                  : prevGutter === "tight"
                    ? 12
                    : prevGutter === "dramatic"
                      ? 112
                      : 64;
            const chAspect = resolveChapterSize(ch.standardSize).aspectCss;
            const aspectRatio =
              p.panelFormat === "tall"
                ? "1 / 2"
                : p.panelFormat === "splash"
                  ? "5 / 12"
                  : p.panelFormat === "portrait"
                    ? "3 / 4"
                    : p.panelFormat === "square"
                      ? "1 / 1"
                      : p.panelFormat === "wide"
                        ? "16 / 9"
                        : chAspect;
            const img = isSafeImageUrl(p.imageUrl)
              ? `<img src="${escapeHtml(String(p.imageUrl))}" alt="لوحة ${p.orderIndex}" />`
              : `<div class="panel-fallback">${escapeHtml(p.action)}</div>`;
            const bubbles = p.bubbles
              .map((b) => {
                const speaker =
                  b.showSpeaker && b.speaker ? `<strong>${escapeHtml(b.speaker)}:</strong> ` : "";
                const rot = typeof b.rotation === "number" ? b.rotation : b.kind === "sfx" ? -7 : 0;
                const rotStyle = rot !== 0 ? `transform:rotate(${rot}deg);` : "";
                const fontCss =
                  b.fontFamily === "serif"
                    ? "'Amiri',Georgia,serif"
                    : b.fontFamily === "sfx"
                      ? "'Lalezar','Amiri',sans-serif"
                      : "'Alexandria','IBM Plex Sans Arabic',sans-serif";
                if (b.kind === "sfx") {
                  return `<div class="bubble sfx" style="left:${b.xPercent}%;top:${b.yPercent}%;width:${b.widthPercent}%;${rotStyle}"><svg viewBox="0 0 280 96" style="width:100%;height:auto;overflow:visible"><text x="140" y="64" text-anchor="middle" direction="rtl" fill="#fbbf24" stroke="#0b0f19" stroke-width="7.5" stroke-linejoin="round" paint-order="stroke fill" style="font-family:${fontCss};font-size:46px;font-weight:700">${escapeHtml(b.text)}</text></svg></div>`;
                }
                if (b.kind === "narration") {
                  return `<div class="bubble narration" style="left:${b.xPercent}%;top:${b.yPercent}%;width:${b.widthPercent}%;${rotStyle}"><div class="nar-in" style="font-family:${fontCss}">${speaker}${escapeHtml(b.text)}</div></div>`;
                }
                return `<div class="bubble speech" style="left:${b.xPercent}%;top:${b.yPercent}%;width:${b.widthPercent}%;${rotStyle};font-family:${fontCss}">${speaker}${escapeHtml(b.text)}</div>`;
              })
              .join("");
            return `<div class="panel" style="margin-top:${gutterPx}px;aspect-ratio:${aspectRatio};">${img}${bubbles}</div>`;
          })
          .join("");
        const scriptHtml = rev
          ? `<details class="script-box"><summary>النص الأدبي للفصل ${ch.number}</summary><p>${escapeHtml(rev.text).replace(/\n/g, "<br/>")}</p></details>`
          : "";
        return `<section class="episode">${coverHtml}${panelsHtml}${scriptHtml}</section>`;
      })
      .join("");

    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(project.title)} — نسخة ويب تون</title><style>*{box-sizing:border-box}body{margin:0;background:#0a0d12;color:#f1f5f9;font-family:'Alexandria','IBM Plex Sans Arabic',sans-serif;}.wrap{max-width:720px;margin:0 auto;padding:0 0 80px;}.cover{position:relative;width:100%;aspect-ratio:2/3;overflow:hidden;margin-bottom:56px;}.cover img,.panel img{width:100%;height:100%;object-fit:cover;display:block;}.cover-overlay{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.72),transparent 45%,rgba(0,0,0,.85));display:flex;flex-direction:column;align-items:center;padding:28px 20px;text-align:center;}.panel{position:relative;width:100%;overflow:hidden;background:#0a0d12;}.panel-fallback{padding:36px;color:#cbd5e1;text-align:center;}.bubble{position:absolute;direction:rtl;text-align:center;line-height:1.45;white-space:pre-line;}.speech{background:#fff;color:#0f172a;border:2px solid #0f172a;border-radius:999px;padding:10px 16px;font-size:13px;font-weight:600;}.narration{background:#0e1116;color:#faf3e3;border:1.5px solid #d4af6a;padding:8px 14px;font-size:13px;}.script-box{margin:32px 16px 0;padding:16px;background:#111827;border:1px solid #1e293b;border-radius:10px;color:#e2e8f0;font-size:15px;line-height:1.95;}</style></head><body><main class="wrap">${chaptersHtml}</main></body></html>`;
    triggerFileDownload(`${project.id}-webtoon.html`, html, "text/html;charset=utf-8");
    onNotify("تم تصدير حلقة الويب تون (HTML).");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StudioProject;
        if (!parsed.id || !parsed.title || !Array.isArray(parsed.chapters)) {
          setImportError("الملف لا يطابق بنية مشروع سِفر الصالحة.");
          return;
        }
        onImportProject(parsed);
        onNotify(`تم استيراد المشروع «${parsed.title}» بنجاح.`);
        onClose();
      } catch {
        setImportError("تعذّر قراءة ملف JSON. تأكد من سلامة التنسيق.");
      }
    };
    reader.readAsText(file);
  };

  const scriptLines = previewScript.split("\n");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تصدير مجلدات الصور النظيفة والنسخ الاحتياطي"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-sheet border border-line rounded-xl p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-line">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-ink">
              تصدير «{project.title}»
            </h2>
            <p className="text-xs md:text-sm text-muted">
              مجلدات جاهزة لبرامج المونتاج (صور نظيفة بدون فقاعات + سكربت نصي مرتّب + ملف SRT) بدون استديو فيديو داخلي وبدون توليد صور إضافية.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-2 text-muted hover:text-ink rounded-md hover:bg-subtle cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-subtle rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab("media")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === "media"
                  ? "bg-sheet text-ink shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              مجلدات Reels و YouTube (ZIP)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("backup")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === "backup"
                  ? "bg-sheet text-ink shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              نشر الويب والنسخ الاحتياطي
            </button>
          </div>

          {activeTab === "media" && project.chapters.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted">الفصل:</span>
              <select
                aria-label="اختيار الفصل للتصدير"
                value={selectedChapter?.id || ""}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-paper border border-line-strong rounded-md text-ink cursor-pointer"
              >
                {project.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    الفصل {c.number}: {c.title} ({c.panels.length} لوحة)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeTab === "media" && selectedChapter && reelsPlan && youtubePlan && (
          <div className="mt-5 space-y-5">
            {downloadStatus && (
              <div
                role="status"
                className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-100 text-xs font-medium"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>تم تنزيل</span>
                <span dir="ltr" className="font-mono font-semibold">{downloadStatus.filename}</span>
                <span>— {downloadStatus.summary}.</span>
              </div>
            )}

            {/* Zero-Extra-Image YouTube 16:9 Studio */}
            <div className="border border-line rounded-xl bg-paper overflow-hidden">
              <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Scissors className="w-4 h-4 text-accent shrink-0" />
                  <div>
                    <p className="font-semibold text-ink">
                      استوديو يوتيوب العريض 16:9 (صفر صور AI إضافية)
                    </p>
                    <p className="text-[11px] text-muted">
                      يحوّل لوحاتك العمودية محلياً إلى كوادر 16:9 بدون قص الرأس أو الأقدام — الافتراضي: خلفية ضبابية حول اللوحة الكاملة.
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeCrops}
                    onChange={(e) => setIncludeCrops(e.target.checked)}
                    className="accent-accent w-4 h-4"
                  />
                  <span>تضمين قصّ إضافي</span>
                  <span dir="ltr" className="font-mono-tabular text-[11px] text-muted">(crops/)</span>
                </label>
              </div>

              <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Live 16:9 Canvas Preview */}
                <div className="lg:col-span-7 space-y-2.5">
                  <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-line bg-[#0a0d14]">
                    <canvas
                      ref={previewCanvasRef}
                      width={960}
                      height={540}
                      className="w-full h-full block"
                    />
                    {sortedPanels.length > 0 && (
                      <div className="absolute top-2 right-2 flex items-center gap-1 bg-black/70 text-white px-2 py-1 rounded text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => setPreviewPanelIdx((i) => Math.max(0, i - 1))}
                          disabled={safePreviewIdx <= 0}
                          className="p-0.5 disabled:opacity-35 cursor-pointer"
                          aria-label="اللوحة السابقة"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <span dir="ltr">
                          {safePreviewIdx + 1}/{sortedPanels.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewPanelIdx((i) => Math.min(sortedPanels.length - 1, i + 1))}
                          disabled={safePreviewIdx >= sortedPanels.length - 1}
                          className="p-0.5 disabled:opacity-35 cursor-pointer"
                          aria-label="اللوحة التالية"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {youtubeLayout === "focal-crop" && activePreviewPanel && (
                    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-sheet border border-line text-xs">
                      <span className="text-muted shrink-0">نقطة التركيز الرأسية (الوجه / الحركة):</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={activeFocalY}
                        onChange={(e) => handleChangeFocalY(Number(e.target.value))}
                        className="flex-1 accent-accent"
                        aria-label="ضبط الارتفاع البؤري للقص"
                      />
                      <span dir="ltr" className="font-mono font-semibold text-ink w-10 text-left">
                        {activeFocalY}%
                      </span>
                    </div>
                  )}

                  {webmProgress && (
                    <div className="space-y-1.5 px-3 py-2 rounded-lg bg-sheet border border-accent/40 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink font-medium">
                          جارٍ تسجيل فيديو WebM محلياً ({webmProgress.cur}/{webmProgress.total}) — {webmProgress.pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => webmAbortRef.current?.abort()}
                          className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                        >
                          <Square className="w-3 h-3" />
                          <span>إلغاء</span>
                        </button>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-subtle overflow-hidden">
                        <div
                          className="h-full bg-accent transition-all duration-150"
                          style={{ width: `${webmProgress.pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Layout Selector */}
                <div className="lg:col-span-5 space-y-2">
                  <p className="text-[11px] font-semibold text-muted">اختر نمط العرض العرضي (16:9):</p>
                  {YOUTUBE_LAYOUT_META.map((opt) => {
                    const active = youtubeLayout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectYoutubeLayout(opt.id)}
                        className={`w-full text-right p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? "border-accent bg-accent/10 text-ink"
                            : "border-line bg-sheet text-ink hover:bg-subtle"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{opt.labelAr}</span>
                          {opt.id === "ambient" && (
                            <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                              موصى به
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted mt-0.5 leading-snug">{opt.shortDescAr}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-line divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-line">
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted">صور فريدة مطلوبة</p>
                  <p dir="ltr" className="text-xl font-bold text-ink tabular-nums text-right mt-0.5">
                    {youtubePlan.totalPanels}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted">لقطات فيديو ناتجة</p>
                  <p dir="ltr" className="text-xl font-bold text-accent tabular-nums text-right mt-0.5">
                    {youtubePlan.totalShots}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted">توفير من الحصة</p>
                  <p dir="ltr" className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums text-right mt-0.5">
                    {youtubePlan.aiSavedPercent}%
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[11px] text-muted">مدة الفيديو التقديرية</p>
                  <p dir="ltr" className="text-xl font-bold text-ink tabular-nums text-right mt-0.5">
                    ~{formatClock(youtubePlan.totalDurationSec)}
                  </p>
                </div>
              </div>
            </div>

            {/* Two Primary Clean Folder Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {/* YouTube Pack */}
              <div className="border border-line rounded-xl bg-sheet p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-muted">
                        <span dir="ltr" className="font-mono-tabular">16:9</span> · بدون قص مزعج · بدون صور AI إضافية
                      </p>
                      <h3 className="text-base font-bold text-ink mt-0.5 flex items-center gap-1.5">
                        <Film className="w-4 h-4 text-accent shrink-0" />
                        <span>مجلد وفيديو YouTube</span>
                      </h3>
                    </div>
                    <span
                      dir="ltr"
                      className="text-xs font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 shrink-0"
                    >
                      0 AI Extra
                    </span>
                  </div>

                  <div dir="ltr" className="p-3 rounded-lg bg-paper border border-line font-mono text-[11px] text-muted leading-relaxed text-left">
                    <div className="text-ink font-medium">youtube-pack/</div>
                    <div>├── images/ ({youtubePlan.totalPanels} real .png/.webp/.jpg)</div>
                    <div className="text-emerald-700 dark:text-emerald-400">
                      ├── youtube-frames/ ({youtubePlan.totalPanels} 16:9 {youtubeLayout})
                    </div>
                    {includeCrops && (
                      <div>├── crops/ ({youtubePlan.reusedCropCount} local cuts)</div>
                    )}
                    <div>├── concat-frames.txt &amp; render-ffmpeg.txt</div>
                    <div>├── script-ar.txt &amp; captions-ar.srt</div>
                    <div>└── shots-manifest.json</div>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={busyKind !== null || youtubePlan.totalPanels === 0}
                    onClick={() => void handleDownloadMediaZip("youtube")}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-ink text-paper rounded-md hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {busyKind === "youtube" ? "جارٍ تجهيز حزمة YouTube..." : "تنزيل مجلد YouTube (ZIP)"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKind !== null || sortedPanels.length === 0}
                    onClick={() => void handleRecordWebM()}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {busyKind === "webm"
                        ? "جارٍ تسجيل فيديو WebM..."
                        : "تصدير فيديو WebM مباشر من المتصفح"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Reels / Shorts Pack */}
              <div className="border border-line rounded-xl bg-sheet p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-muted">
                        <span dir="ltr" className="font-mono-tabular">9:16</span> · بدون فقاعات
                      </p>
                      <h3 className="text-base font-bold text-ink mt-0.5 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4 text-accent shrink-0" />
                        <span>مجلد Reels / Shorts (ZIP)</span>
                      </h3>
                    </div>
                    <span
                      dir="ltr"
                      className="text-xs font-mono-tabular font-semibold text-muted shrink-0"
                    >
                      ~{formatClock(reelsPlan.totalDurationSec)}
                    </span>
                  </div>

                  {/* Clean vertical strip preview */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {selectedChapter.panels.slice(0, 4).map((p) => (
                      <div
                        key={p.id}
                        className="relative aspect-[9/16] max-h-24 w-full rounded-md overflow-hidden border border-line bg-subtle"
                      >
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={`لوحة ${p.orderIndex}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-muted tabular-nums">
                            {p.orderIndex}
                          </div>
                        )}
                        <span
                          dir="ltr"
                          className="absolute bottom-1 right-1 px-1 py-0.5 text-[9px] font-mono bg-black/75 text-white rounded"
                        >
                          {String(p.orderIndex).padStart(2, "0")}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div dir="ltr" className="p-3 rounded-lg bg-paper border border-line font-mono text-[11px] text-muted leading-relaxed text-left">
                    <div className="text-ink font-medium">reels-pack/</div>
                    <div>├── images/ ({reelsPlan.totalPanels} real .png/.webp/.jpg)</div>
                    <div>├── script-ar.txt</div>
                    <div>├── captions-ar.srt</div>
                    <div>└── shots-manifest.json</div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyKind !== null || reelsPlan.totalPanels === 0}
                  onClick={() => void handleDownloadMediaZip("reels")}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {busyKind === "reels" ? "جارٍ ضغط مجلد Reels..." : "تنزيل مجلد Reels (ZIP)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Script Preview */}
            <div className="border border-line rounded-xl overflow-hidden bg-paper">
              <div className="px-4 py-2.5 border-b border-line flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-ink">معاينة السكربت النصي</span>
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-subtle rounded-md">
                    {(["youtube", "reels"] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPreviewKind(k)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                          previewKind === k
                            ? "bg-sheet text-ink shadow-sm"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {k === "youtube" ? "YouTube" : "Reels"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyScript()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong rounded-md text-ink hover:bg-subtle cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedScript ? "تم النسخ" : "نسخ"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadScriptTxt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong rounded-md text-ink hover:bg-subtle cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span dir="ltr">.txt</span>
                  </button>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto bg-[#0c1016] text-slate-100 p-4 text-xs leading-relaxed space-y-1">
                {scriptLines.map((line, i) => {
                  const isMeta = line.trim().startsWith("[");
                  if (!line.trim()) return <div key={i} className="h-1.5" />;
                  return (
                    <div
                      key={i}
                      dir={isMeta ? "ltr" : "rtl"}
                      className={
                        isMeta
                          ? "font-mono text-[#93c5fd] text-left pt-1"
                          : "text-slate-200 text-right"
                      }
                    >
                      {line}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === "backup" && (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={busyKind !== null}
              onClick={() => void handleDownloadZipPackage()}
              className="w-full flex items-center justify-between gap-4 p-4 border border-accent/50 bg-accent/5 rounded-lg hover:bg-accent/10 transition-colors cursor-pointer text-right disabled:opacity-60"
            >
              <div className="flex items-center gap-3">
                <FolderArchive className="w-5 h-5 text-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {busyKind === "production" ? "جارٍ تجهيز حزمة ZIP..." : "حزمة الإنتاج التقنية (Fountain + SVG + ComfyUI JSON)"}
                  </p>
                  <p className="text-xs text-muted">
                    تجمع ملفات السيناريو ولوحات SVG ومخططات ComfyUI وحزمة ثبات الهوية.
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-accent shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleDownloadCleanHtml}
              className="w-full flex items-center justify-between gap-4 p-4 border border-line rounded-lg hover:bg-subtle transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-ink">حلقة ويب تون عمودية جاهزة للقراءة (HTML)</p>
                  <p className="text-xs text-muted">غلاف عمودي + لوحات متصلة بفقاعات حوار عربية.</p>
                </div>
              </div>
              <Download className="w-4 h-4 text-muted shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleDownloadJson}
              className="w-full flex items-center justify-between gap-4 p-4 border border-line rounded-lg hover:bg-subtle transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <FileJson className="w-5 h-5 text-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-ink">نسخة مشروع كاملة (JSON)</p>
                  <p className="text-xs text-muted">تشمل الموسوعة، الفصول، اللوحات وسجل التشغيلات.</p>
                </div>
              </div>
              <Download className="w-4 h-4 text-muted shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="w-full flex items-center justify-between gap-4 p-4 border border-line rounded-lg hover:bg-subtle transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-ink">مخطط القصة والموسوعة (Markdown)</p>
                  <p className="text-xs text-muted">مستند مقروء للمراجعة البشرية أو الطباعة.</p>
                </div>
              </div>
              <Download className="w-4 h-4 text-muted shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleDownloadPrompts}
              className="w-full flex items-center justify-between gap-4 p-4 border border-line rounded-lg hover:bg-subtle transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <Download className="w-5 h-5 text-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-ink">حزمة أوصاف اللوحات (Panels JSON)</p>
                  <p className="text-xs text-muted">تُخرج الـ prompts المعيارية مع فصل طبقة الحوار.</p>
                </div>
              </div>
              <Download className="w-4 h-4 text-muted shrink-0" />
            </button>

            <div className="pt-4 border-t border-line">
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium border border-line-strong text-ink rounded-md hover:bg-subtle transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>استيراد نسخة مشروع من ملف JSON</span>
              </button>
              {importError && (
                <p className="text-xs text-red-700 dark:text-red-400 mt-2">{importError}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
