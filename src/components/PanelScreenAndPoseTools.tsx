import { Activity, Crosshair, Loader2, MonitorSmartphone, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { snapOverlaysToDetectedObjects } from "../lib/hoiGraspAndCraft";
import { patchProjectEntity } from "../lib/storeSync";
import type {
  DetectedPanelObject,
  ScreenOverlaySpec,
  ScreenOverlayTemplate,
  StoryboardPanel,
} from "../types/studio";

interface PanelScreenAndPoseToolsProps {
  projectId: string;
  chapterId: string;
  panel: StoryboardPanel;
  onPatchPanel: (patch: Partial<StoryboardPanel>) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TEMPLATE_OPTIONS: Array<{ value: ScreenOverlayTemplate; label: string }> = [
  { value: "notification", label: "إشعار هاتف" },
  { value: "chat", label: "رسالة / محادثة" },
  { value: "call", label: "مكالمة واردة" },
  { value: "clock", label: "ساعة (عقارب / رقمية)" },
  { value: "document", label: "وثيقة / تقرير" },
  { value: "map", label: "خريطة / مسار" },
  { value: "cctv", label: "كاميرا CCTV" },
];

const THEME_OPTIONS: Array<{ value: NonNullable<ScreenOverlaySpec["theme"]>; label: string }> = [
  { value: "amber", label: "نحاسي / عاجي" },
  { value: "dark", label: "داكن" },
  { value: "light", label: "فاتح" },
  { value: "crimson", label: "قرمزي" },
];

export function PanelScreenAndPoseTools({
  projectId,
  chapterId,
  panel,
  onPatchPanel,
  onNotify,
}: PanelScreenAndPoseToolsProps) {
  const [renderingPose, setRenderingPose] = useState(false);
  const [grounding, setGrounding] = useState(false);
  const [newTemplate, setNewTemplate] = useState<ScreenOverlayTemplate>("notification");
  const [newTitle, setNewTitle] = useState("");
  const [newBodyAr, setNewBodyAr] = useState("");
  const [newBodyEn, setNewBodyEn] = useState("");
  const [newTime, setNewTime] = useState("23:49");
  const [newClockStyle, setNewClockStyle] = useState<"analog" | "digital">("analog");
  const [newTheme, setNewTheme] = useState<NonNullable<ScreenOverlaySpec["theme"]>>("amber");

  const overlays = panel.screenOverlays || [];

  const persistPanelFields = (patch: Partial<StoryboardPanel>) => {
    onPatchPanel(patch);
    void patchProjectEntity({
      projectId,
      kind: "panel",
      chapterId,
      entityId: panel.id,
      upsert: true,
      patch: { ...panel, ...patch } as unknown as Record<string, unknown>,
    });
  };

  const handleAddOverlay = () => {
    if (!newBodyAr.trim() && !newBodyEn.trim() && !newTitle.trim() && !newTime.trim()) {
      onNotify("اكتب نص الشاشة أو الوقت أولًا.", true);
      return;
    }
    const spec: ScreenOverlaySpec = {
      id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      template: newTemplate,
      ...(newTemplate === "clock" ? { clockStyle: newClockStyle } : {}),
      title: newTitle.trim() || undefined,
      bodyAr: newBodyAr.trim() || undefined,
      bodyEn: newBodyEn.trim() || undefined,
      timestampText: newTime.trim() || undefined,
      xPercent: 52,
      yPercent: 54,
      widthPercent: newTemplate === "clock" ? (newClockStyle === "analog" ? 22 : 28) : 42,
      rotation: 0,
      theme: newTemplate === "clock" ? newTheme : "dark",
      opacity: 0.96,
    };
    persistPanelFields({ screenOverlays: [...overlays, spec] });
    setNewTitle("");
    setNewBodyAr("");
    setNewBodyEn("");
    onNotify("أُضيفت طبقة الشاشة البرمجية فوق اللوحة دون إعادة توليد.");
  };

  const handleUpdateOverlay = (id: string, change: Partial<ScreenOverlaySpec>) => {
    persistPanelFields({
      screenOverlays: overlays.map((ov) => (ov.id === id ? { ...ov, ...change } : ov)),
    });
  };

  const handleDeleteOverlay = (id: string) => {
    persistPanelFields({
      screenOverlays: overlays.filter((ov) => ov.id !== id),
    });
  };

  const handleRenderPoseGuide = async () => {
    setRenderingPose(true);
    try {
      const resp = await fetch("/api/studio/render-pose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blueprint: panel.posePresetId ? undefined : panel.poseBlueprint,
          characterIds: panel.characterIds,
          shotType: panel.shotType,
          action: panel.action,
          posePresetId: panel.posePresetId,
          leftHandTaskPreset: panel.leftHandTaskPreset,
          rightHandTaskPreset: panel.rightHandTaskPreset,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        poseGuideUrl?: string;
        inpaintMaskUrl?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.poseGuideUrl) {
        onNotify(json.error || "تعذر توليد هيكل المفاصل (OpenPose).", true);
        return;
      }
      persistPanelFields({
        poseGuideUrl: json.poseGuideUrl,
        inpaintMaskUrl: json.inpaintMaskUrl || null,
      });
      onNotify("تم توليد هيكل المفاصل (OpenPose) وقناع Inpaint محليًا مجانًا.");
    } catch {
      onNotify("تعذر الاتصال بخدمة توليد هيكل المفاصل.", true);
    } finally {
      setRenderingPose(false);
    }
  };

  const handleAutoGroundOverlays = async () => {
    if (!panel.imageUrl) {
      onNotify("ولّد صورة اللوحة أولًا لاكتشاف مواقع الساعات والشاشات.", true);
      return;
    }
    setGrounding(true);
    try {
      const resp = await fetch("/api/studio/ground-panel-objects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ panelImageUrl: panel.imageUrl }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        objects?: DetectedPanelObject[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !Array.isArray(json.objects)) {
        onNotify(json.error || "تعذر اكتشاف إحداثيات الشاشات والساعات.", true);
        return;
      }
      const detected = json.objects;
      if (detected.length === 0) {
        persistPanelFields({ detectedObjects: [] });
        onNotify("لم يُرصد سطح ساعة أو شاشة واضح في هذه الصورة.");
        return;
      }
      const { updated, snappedCount } = snapOverlaysToDetectedObjects(overlays, detected);
      persistPanelFields({
        detectedObjects: detected,
        ...(snappedCount > 0 ? { screenOverlays: updated } : {}),
      });
      onNotify(
        snappedCount > 0
          ? `تم اكتشاف ${detected.length} عنصر وتثبيت ${snappedCount} طبقة في مكانها تلقائيًا.`
          : `تم رصد ${detected.length} عنصر (${detected.map((d) => d.label).join(" · ")}). أضف طبقة ساعة أو شاشة لتثبيتها عليه.`,
      );
    } catch {
      onNotify("تعذر الاتصال بخدمة اكتشاف الإحداثيات.", true);
    } finally {
      setGrounding(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-line">
      {/* Screen Overlays Editor */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <MonitorSmartphone className="w-4 h-4 text-accent" />
            <span>الشاشات البرمجية فوق اللوحة ({overlays.length})</span>
          </div>
          {panel.imageUrl && (
            <button
              type="button"
              disabled={grounding}
              onClick={handleAutoGroundOverlays}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded border border-line bg-paper hover:bg-subtle text-ink disabled:opacity-50 cursor-pointer"
              title="اكتشاف إحداثيات الساعات والشاشات تلقائيًا وتثبيت الطبقة في مكانها"
            >
              {grounding ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Crosshair className="w-3 h-3 text-accent" />
              )}
              <span>تثبيت تلقائي للموضع</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={newTemplate}
            onChange={(e) => setNewTemplate(e.target.value as ScreenOverlayTemplate)}
            className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
          >
            {TEMPLATE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            dir="ltr"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            placeholder="23:49 أو 03:15:30"
            className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink font-mono tabular-nums"
          />
          {newTemplate === "clock" && (
            <>
              <select
                value={newClockStyle}
                onChange={(e) => setNewClockStyle(e.target.value as "analog" | "digital")}
                className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
              >
                <option value="analog">تناظرية (عقارب بالكود)</option>
                <option value="digital">رقمية</option>
              </select>
              <select
                value={newTheme}
                onChange={(e) => setNewTheme(e.target.value as NonNullable<ScreenOverlaySpec["theme"]>)}
                className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
              >
                {THEME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </>
          )}
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="العنوان (اختياري)"
            className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
          />
          <input
            type="text"
            value={newBodyAr}
            onChange={(e) => setNewBodyAr(e.target.value)}
            placeholder="النص العربي على الشاشة..."
            className="px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
          />
          <input
            type="text"
            dir="ltr"
            value={newBodyEn}
            onChange={(e) => setNewBodyEn(e.target.value)}
            placeholder="English text (optional)..."
            className="col-span-2 px-2 py-1.5 text-[11px] bg-paper border border-line rounded text-ink"
          />
        </div>

        <button
          type="button"
          onClick={handleAddOverlay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded border border-accent/50 bg-accent/10 text-ink hover:bg-accent/20 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          إضافة شاشة برمجية (مجانًا)
        </button>

        {overlays.length > 0 && (
          <div className="space-y-2 pt-1">
            {overlays.map((ov) => (
              <div key={ov.id} className="p-2 rounded border border-line bg-paper space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink truncate">
                    {TEMPLATE_OPTIONS.find((t) => t.value === ov.template)?.label || ov.template}
                    {ov.timestampText ? ` · ${ov.timestampText}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteOverlay(ov.id)}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                    title="حذف الشاشة"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] text-muted">
                  <label className="flex items-center gap-1">
                    <span>X%</span>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={ov.xPercent}
                      onChange={(e) => handleUpdateOverlay(ov.id, { xPercent: Number(e.target.value) })}
                      className="flex-1"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    <span>Y%</span>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={ov.yPercent}
                      onChange={(e) => handleUpdateOverlay(ov.id, { yPercent: Number(e.target.value) })}
                      className="flex-1"
                    />
                  </label>
                </div>
                {ov.template === "clock" && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-line/60">
                    <select
                      value={ov.clockStyle || "digital"}
                      onChange={(e) =>
                        handleUpdateOverlay(ov.id, {
                          clockStyle: e.target.value as "analog" | "digital",
                        })
                      }
                      className="px-1.5 py-1 text-[10px] bg-surface border border-line rounded text-ink"
                    >
                      <option value="analog">عقارب</option>
                      <option value="digital">رقمية</option>
                    </select>
                    <select
                      value={ov.theme || "amber"}
                      onChange={(e) =>
                        handleUpdateOverlay(ov.id, {
                          theme: e.target.value as NonNullable<ScreenOverlaySpec["theme"]>,
                        })
                      }
                      className="px-1.5 py-1 text-[10px] bg-surface border border-line rounded text-ink"
                    >
                      {THEME_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      value={ov.timestampText || ""}
                      onChange={(e) => handleUpdateOverlay(ov.id, { timestampText: e.target.value })}
                      placeholder="23:49"
                      className="px-1.5 py-1 text-[10px] bg-surface border border-line rounded text-ink font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Free OpenPose Skeleton & Mask Guide */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Activity className="w-4 h-4 text-accent" />
            <span>هيكل المفاصل (OpenPose) المجاني</span>
          </div>
          <button
            type="button"
            disabled={renderingPose}
            onClick={() => void handleRenderPoseGuide()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer"
          >
            {renderingPose ? <Loader2 className="w-3 h-3 animate-spin" /> : <Activity className="w-3 h-3 text-accent" />}
            <span>{panel.poseGuideUrl ? "إعادة توليد الهيكل" : "توليد هيكل المفاصل"}</span>
          </button>
        </div>

        <p className="text-[11px] text-muted leading-relaxed">
          يولّد صورة مفاصل ملوّنة (13 مفصلًا) + قناع Inpaint محليًا في أقل من 15 مللي ثانية ويُحقن تلقائيًا داخل ComfyUI ControlNet لتثبيت ذراعين ويدين وساقين بدقة.
        </p>

        {panel.poseGuideUrl && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-line bg-black overflow-hidden">
              <img src={panel.poseGuideUrl} alt="OpenPose guide" className="w-full h-32 object-contain" />
              <p className="text-[9px] text-center text-muted py-0.5 bg-paper">هيكل OpenPose</p>
            </div>
            {panel.inpaintMaskUrl && (
              <div className="rounded border border-line bg-black overflow-hidden">
                <img src={panel.inpaintMaskUrl} alt="Inpaint mask" className="w-full h-32 object-contain" />
                <p className="text-[9px] text-center text-muted py-0.5 bg-paper">قناع Inpaint</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
