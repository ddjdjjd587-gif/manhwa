import React, { useMemo } from "react";
import {
  Camera,
  Check,
  Compass,
  Hand,
  MapPin,
  Shirt,
  Sparkles,
  Sun,
  UserCheck,
} from "lucide-react";
import type {
  EnvironmentAngleChoice,
  EnvironmentAngleKey,
  StoryboardPanel,
  StudioProject,
} from "../types/studio";
import {
  HAND_TASK_PRESETS,
  POSE_PRESETS,
  suggestPosePresetForPanel,
} from "../lib/posePresets";
import {
  formatCompactCanonicalPropSpec,
  GRASP_ARCHETYPES,
  inferGraspArchetypeForPropOrAction,
  shouldAttachPropVisualRef,
} from "../lib/hoiGraspAndCraft";
import type { GraspArchetypeId } from "../types/studio";

interface PanelContinuityStripProps {
  panel: StoryboardPanel;
  prevPanel?: StoryboardPanel;
  project: StudioProject;
  chapterNumber: number;
  onPatchPanel: (patch: Partial<StoryboardPanel>) => void;
  onSyncEnvAngleToScene: (envId: string, angle: EnvironmentAngleChoice) => void;
  onJumpToEnvironment?: () => void;
}

const ANGLE_OPTIONS: Array<{ key: EnvironmentAngleChoice; label: string }> = [
  { key: "auto", label: "تلقائي" },
  { key: "establishing", label: "تأسيسية" },
  { key: "reverse", label: "عكسية" },
  { key: "depth", label: "عمق / تفصيل" },
];

const LIGHTING_PRESETS: Array<{ value: string; label: string }> = [
  { value: "", label: "افتراضي المكان" },
  { value: "crisp morning daylight, cool sky fill", label: "صباح صافٍ" },
  { value: "warm golden-hour low sun, long crisp shadows", label: "غروب دافئ" },
  { value: "moody twilight dusk, cobalt ambient light", label: "شفق أزرق" },
  { value: "deep night, sharp rim light from street lamps", label: "ليل ومصابيح" },
  { value: "cold fluorescent interior, high-contrast noir shadows", label: "إضاءة داخلية باردة" },
  { value: "heavy overcast rain, wet reflective ground", label: "غائم وممطر" },
  { value: "dramatic backlight silhouette, dust motes in air", label: "إضاءة خلفية درامية" },
];

function resolveEnvPreviewUrl(
  env: StudioProject["environments"][number] | undefined,
  choice: EnvironmentAngleChoice | undefined,
): { url: string | null; activeAngleLabel: string } {
  if (!env) return { url: null, activeAngleLabel: "بدون مكان" };
  const angles = env.referenceAngles;
  const preferred: EnvironmentAngleKey =
    choice && choice !== "auto" ? choice : "establishing";
  if (preferred === "reverse" && angles?.reverse) {
    return { url: angles.reverse, activeAngleLabel: "عكسية" };
  }
  if (preferred === "depth" && (angles?.depth || angles?.detail)) {
    return { url: angles.depth || angles.detail || null, activeAngleLabel: "عمق" };
  }
  if (angles?.establishing) {
    return { url: angles.establishing, activeAngleLabel: "تأسيسية" };
  }
  return { url: env.referenceUrl || null, activeAngleLabel: "عام" };
}

export const PanelContinuityStrip: React.FC<PanelContinuityStripProps> = ({
  panel,
  prevPanel,
  project,
  chapterNumber,
  onPatchPanel,
  onSyncEnvAngleToScene,
  onJumpToEnvironment,
}) => {
  const activeEnv = useMemo(
    () => project.environments.find((e) => e.id === panel.environmentId),
    [project.environments, panel.environmentId],
  );

  const envPreview = useMemo(
    () => resolveEnvPreviewUrl(activeEnv, panel.environmentAngle),
    [activeEnv, panel.environmentAngle],
  );

  const landmarks = useMemo(() => {
    if (!activeEnv?.landmarks) return [];
    return activeEnv.landmarks
      .split(/[،,;\n|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 6);
  }, [activeEnv?.landmarks]);

  const panelChars = useMemo(
    () =>
      (panel.characterIds || [])
        .map((id) => project.characters.find((c) => c.id === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [panel.characterIds, project.characters],
  );

  const suggestedPose = useMemo(
    () =>
      suggestPosePresetForPanel({
        shotType: panel.shotType,
        action: panel.action,
        previousPresetId: prevPanel?.posePresetId,
      }),
    [panel.shotType, panel.action, prevPanel?.posePresetId],
  );

  const boundProps = useMemo(
    () =>
      (panel.propIds || [])
        .map((id) => (project.props || []).find((pr) => pr.id === id))
        .filter((pr): pr is NonNullable<typeof pr> => Boolean(pr)),
    [panel.propIds, project.props],
  );

  const inferredGrasp = useMemo(
    () =>
      inferGraspArchetypeForPropOrAction(
        `${panel.handAndPropAction || ""} ${panel.action || ""} ${boundProps[0]?.name || ""}`,
        boundProps[0]?.category,
      ),
    [panel.handAndPropAction, panel.action, boundProps],
  );

  const handleSetCharOutfit = (charId: string, outfitId: string) => {
    const nextMap = { ...(panel.outfitByCharacter || {}) };
    if (outfitId) nextMap[charId] = outfitId;
    else delete nextMap[charId];
    onPatchPanel({ outfitByCharacter: nextMap });
  };

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Per-character Identity & Outfit Lock */}
      <div className="bg-paper rounded-lg border border-line p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <UserCheck className="w-3.5 h-3.5 text-accent" />
            <span>تثبيت الهوية واللباس لكل شخصية</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted tabular-nums">
            <span>{panelChars.length} شخصية · المرجع محفوظ</span>
            {prevPanel &&
              prevPanel.sceneIndex === panel.sceneIndex &&
              prevPanel.environmentId === panel.environmentId &&
              prevPanel.imageUrl && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink select-none">
                  <input
                    type="checkbox"
                    checked={panel.usePreviousPanelRef !== false}
                    onChange={(e) =>
                      onPatchPanel({ usePreviousPanelRef: e.target.checked })
                    }
                    className="accent-accent"
                  />
                  <span>مرجع اللوحة السابقة</span>
                </label>
              )}
          </div>
        </div>

        {panelChars.length === 0 ? (
          <div className="text-[11px] text-muted py-1">
            لا توجد شخصيات مربوطة بهذه اللوحة بعد.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {panelChars.map((ch) => {
              const charOutfits = project.outfits.filter((o) => o.characterId === ch.id);
              const boundId =
                panel.outfitByCharacter?.[ch.id] ||
                (panel.outfitId &&
                project.outfits.find((o) => o.id === panel.outfitId)?.characterId === ch.id
                  ? panel.outfitId
                  : "");
              const activeAutoOutfit =
                charOutfits.find(
                  (o) =>
                    o.validFromChapter <= chapterNumber &&
                    (o.validToChapter === null || chapterNumber <= o.validToChapter),
                ) || charOutfits[0];
              return (
                <div
                  key={ch.id}
                  className="flex items-center gap-2.5 p-2 rounded-md border border-line bg-sheet"
                >
                  <div className="w-10 h-10 rounded overflow-hidden border border-line bg-subtle shrink-0 flex items-center justify-center">
                    {ch.portraitUrl ? (
                      <img
                        src={ch.portraitUrl}
                        alt={ch.canonicalName}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <span className="text-[10px] text-muted">—</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink truncate">{ch.canonicalName}</span>
                      <span className="text-[10px] text-muted shrink-0">
                        {ch.portraitUrl ? "وجه + زي" : "بلا مرجع"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Shirt className="w-3 h-3 text-muted shrink-0" />
                      <select
                        value={boundId}
                        onChange={(e) => handleSetCharOutfit(ch.id, e.target.value)}
                        className="w-full px-1.5 py-1 text-[11px] bg-paper border border-line rounded text-ink focus:outline-none focus:border-accent"
                      >
                        <option value="">
                          تلقائي ({activeAutoOutfit ? activeAutoOutfit.label : "افتراضي"})
                        </option>
                        {charOutfits.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label} ({o.versionTag})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Curated Safe Pose Presets & Hand Controls */}
      <div className="bg-paper rounded-lg border border-line p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <Hand className="w-3.5 h-3.5 text-accent" />
            <span>الوضعية وحركة اليدين (آمنة تشريحيًا)</span>
          </div>
          <button
            type="button"
            onClick={() =>
              onPatchPanel({
                posePresetId: suggestedPose.id,
                leftHandTaskPreset: suggestedPose.defaultLeftHand,
                rightHandTaskPreset: suggestedPose.defaultRightHand,
                poseDirective: suggestedPose.poseDirectiveEn,
              })
            }
            className="flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            <span>اقتراح: {suggestedPose.labelAr}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] text-muted">وضعية الجسم</span>
            <select
              value={panel.posePresetId || ""}
              onChange={(e) => {
                const chosen = POSE_PRESETS.find((p) => p.id === e.target.value);
                onPatchPanel({
                  posePresetId: e.target.value || undefined,
                  ...(chosen
                    ? {
                        poseDirective: chosen.poseDirectiveEn,
                        leftHandTaskPreset: panel.leftHandTaskPreset || chosen.defaultLeftHand,
                        rightHandTaskPreset: panel.rightHandTaskPreset || chosen.defaultRightHand,
                      }
                    : {}),
                });
              }}
              className="w-full mt-1 px-2 py-1.5 text-[11px] bg-sheet border border-line rounded text-ink focus:outline-none focus:border-accent"
            >
              <option value="">تلقائي ({suggestedPose.labelAr})</option>
              {POSE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.labelAr}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] text-muted">اليد اليسرى</span>
            <select
              value={panel.leftHandTaskPreset || ""}
              onChange={(e) =>
                onPatchPanel({ leftHandTaskPreset: e.target.value || undefined })
              }
              className="w-full mt-1 px-2 py-1.5 text-[11px] bg-sheet border border-line rounded text-ink focus:outline-none focus:border-accent"
            >
              <option value="">حسب الوضعية</option>
              {HAND_TASK_PRESETS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.labelAr}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] text-muted">اليد اليمنى</span>
            <select
              value={panel.rightHandTaskPreset || ""}
              onChange={(e) =>
                onPatchPanel({ rightHandTaskPreset: e.target.value || undefined })
              }
              className="w-full mt-1 px-2 py-1.5 text-[11px] bg-sheet border border-line rounded text-ink focus:outline-none focus:border-accent"
            >
              <option value="">حسب الوضعية</option>
              {HAND_TASK_PRESETS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.labelAr}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-line/60">
          <label className="block">
            <span className="text-[11px] text-muted">
              مسكة اليد للمقتنى (HOI — منع تشوه الأصابع)
            </span>
            <select
              value={panel.graspArchetype || ""}
              onChange={(e) =>
                onPatchPanel({
                  graspArchetype: (e.target.value || undefined) as GraspArchetypeId | undefined,
                })
              }
              className="w-full mt-1 px-2 py-1.5 text-[11px] bg-sheet border border-line rounded text-ink focus:outline-none focus:border-accent"
            >
              <option value="">تلقائي ({inferredGrasp.labelAr})</option>
              {GRASP_ARCHETYPES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.labelAr}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col justify-between gap-1">
            <span className="text-[11px] text-muted">وضع البرومبت البصري</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPatchPanel({ promptMode: "precision" })}
                className={`flex-1 px-2 py-1.5 text-[11px] rounded border cursor-pointer transition-colors ${
                  panel.promptMode !== "detailed"
                    ? "border-accent bg-accent/10 text-ink font-medium"
                    : "border-line bg-sheet text-muted hover:text-ink"
                }`}
              >
                مركز قصير (دقة أعلى)
              </button>
              <button
                type="button"
                onClick={() => onPatchPanel({ promptMode: "detailed" })}
                className={`flex-1 px-2 py-1.5 text-[11px] rounded border cursor-pointer transition-colors ${
                  panel.promptMode === "detailed"
                    ? "border-accent bg-accent/10 text-ink font-medium"
                    : "border-line bg-sheet text-muted hover:text-ink"
                }`}
              >
                تفصيلي تقليدي
              </button>
            </div>
          </div>
        </div>

        {boundProps.length > 0 && (
          <div className="text-[11px] text-muted pt-1.5 border-t border-line/50 space-y-1">
            {boundProps.slice(0, 3).map((pr) => {
              const usesHeroImg = shouldAttachPropVisualRef(pr, panel);
              return (
                <div key={pr.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    <span className="text-ink font-medium">{pr.name}:</span>{" "}
                    {formatCompactCanonicalPropSpec(pr)}
                  </span>
                  <span className="shrink-0 text-[10px] text-muted tabular-nums">
                    {usesHeroImg ? "مرجع مقرب" : "نص معياري"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Inline Environment, Angle Preview & Lighting Strip */}
      <div className="bg-paper rounded-lg border border-line p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <MapPin className="w-3.5 h-3.5 text-accent" />
            <span>البيئة وزاوية التصوير والإضاءة</span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() =>
                onSyncEnvAngleToScene(panel.environmentId, panel.environmentAngle || "auto")
              }
              className="flex items-center gap-1 text-muted hover:text-ink cursor-pointer"
              title="مزامنة المكان والزاوية على كل لوحات هذا المشهد"
            >
              <Compass className="w-3 h-3" />
              <span>مزامنة المشهد</span>
            </button>
            {onJumpToEnvironment && (
              <button
                type="button"
                onClick={onJumpToEnvironment}
                className="text-accent hover:underline cursor-pointer"
              >
                تحرير المكان
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {/* Active Angle Thumbnail */}
          <div className="w-full sm:w-28 h-20 rounded-md overflow-hidden border border-line bg-sheet shrink-0 relative">
            {envPreview.url ? (
              <img
                src={envPreview.url}
                alt={activeEnv?.name || "الموقع"}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[10px] text-muted px-2 text-center">
                لا توجد صورة مرجع
              </div>
            )}
            <div className="absolute bottom-0 inset-x-0 bg-ink/75 text-sheet text-[10px] px-1.5 py-0.5 flex items-center gap-1">
              <Camera className="w-2.5 h-2.5" />
              <span>{envPreview.activeAngleLabel}</span>
            </div>
          </div>

          <div className="flex-1 space-y-2 min-w-0">
            <div className="flex items-center gap-1 flex-wrap">
              {ANGLE_OPTIONS.map((opt) => {
                const isActive = (panel.environmentAngle || "auto") === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onPatchPanel({ environmentAngle: opt.key })}
                    className={`px-2 py-1 text-[11px] rounded border cursor-pointer transition-colors ${
                      isActive
                        ? "border-accent bg-accent/10 text-ink font-medium"
                        : "border-line bg-sheet text-muted hover:text-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-1.5 bg-sheet border border-line rounded px-2 py-1">
                <Sun className="w-3 h-3 text-muted shrink-0" />
                <select
                  value={panel.environmentLightingPreset || ""}
                  onChange={(e) =>
                    onPatchPanel({ environmentLightingPreset: e.target.value || undefined })
                  }
                  className="w-full bg-transparent text-[11px] text-ink focus:outline-none"
                >
                  {LIGHTING_PRESETS.map((lp) => (
                    <option key={lp.label} value={lp.value}>
                      {lp.label}
                    </option>
                  ))}
                </select>
              </label>
              <input
                type="text"
                value={panel.environmentOverrideNote || ""}
                onChange={(e) =>
                  onPatchPanel({ environmentOverrideNote: e.target.value })
                }
                placeholder="تعديل مكاني خاص باللوحة (مثال: ضباب كثيف، باب موارب...)"
                className="w-full px-2 py-1 text-[11px] bg-sheet border border-line rounded text-ink focus:outline-none focus:border-accent"
              />
            </div>

            {landmarks.length > 0 && (
              <div className="text-[11px] text-muted leading-relaxed">
                <span className="inline-flex items-center gap-1 text-ink font-medium ml-1.5">
                  <Check className="w-3 h-3 text-accent" />
                  معالم مثبتة:
                </span>
                {landmarks.join(" · ")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
