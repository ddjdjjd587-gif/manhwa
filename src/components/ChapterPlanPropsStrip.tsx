import { ArrowRightLeft, Layers, Loader2, Package, RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  classifyStoryObjectRole,
  compactPropShortName,
  computePropCoreKey,
  isExternalStockPropImage,
  isGenericSharedPropText,
  normalizePropKey,
} from "../lib/propAutoSync";
import type { ChapterEntry, EnvironmentEntry, PropEntry, StudioProject } from "../types/studio";

interface ChapterPlanPropsStripProps {
  project: StudioProject;
  chapter: ChapterEntry;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ChapterPlanPropsStrip({
  project,
  chapter,
  onUpdateProject,
  onNotify,
}: ChapterPlanPropsStripProps) {
  const [syncing, setSyncing] = useState(false);
  const [generatingSheet, setGeneratingSheet] = useState(false);
  const [migratingLandmarks, setMigratingLandmarks] = useState(false);

  const characterNames = (project.characters || []).map((c) => c.canonicalName);
  const rawPlanItems = Array.from(
    new Set(
      (chapter.plan?.scenes || [])
        .flatMap((s) => s.requiredProps || [])
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  );

  const portableItems: Array<{ raw: string; coreKey: string; role: "personal_prop" | "scene_found_item"; contextNote?: string }> = [];
  const seenCoreKeys = new Set<string>();
  const staleLandmarks: string[] = [];
  let skippedGenericCount = 0;

  for (const item of rawPlanItems) {
    const classified = classifyStoryObjectRole(item, { characterNames });
    if (classified.role === "environment_landmark") {
      staleLandmarks.push(classified.landmarkLabel || classified.cleanName);
    } else if (classified.role === "personal_prop" || classified.role === "scene_found_item") {
      if (isGenericSharedPropText(item)) {
        skippedGenericCount += 1;
        continue;
      }
      const coreKey = computePropCoreKey(item);
      if (coreKey && seenCoreKeys.has(coreKey)) continue;
      if (coreKey) seenCoreKeys.add(coreKey);
      portableItems.push({
        raw: item,
        coreKey,
        role: classified.role,
        contextNote: classified.foundContextNote,
      });
    }
  }

  if (portableItems.length === 0 && staleLandmarks.length === 0) {
    return null;
  }

  const projectProps = project.props || [];
  const matchedEntries = portableItems.map(({ raw, coreKey, role, contextNote }) => {
    const key = normalizePropKey(raw);
    const shortKey = normalizePropKey(compactPropShortName(raw));
    const match = projectProps.find((p) => {
      const pk = normalizePropKey(p.name);
      const pCore = computePropCoreKey(p.name);
      return (coreKey && pCore === coreKey) || pk === key || pk === shortKey || (pk.length >= 4 && key.includes(pk));
    });
    return { reqName: raw, coreKey, role, contextNote, match };
  });

  const applyServerSyncPayload = (json: {
    props?: PropEntry[];
    environments?: EnvironmentEntry[];
    chapters?: ChapterEntry[];
  }) => {
    onUpdateProject((prev) => ({
      ...prev,
      ...(Array.isArray(json.props) ? { props: json.props } : {}),
      ...(Array.isArray(json.environments) ? { environments: json.environments } : {}),
      ...(Array.isArray(json.chapters) ? { chapters: json.chapters } : {}),
    }));
  };

  const handleMigrateLandmarksOnly = async () => {
    setMigratingLandmarks(true);
    try {
      const resp = await fetch("/api/props/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        routedLandmarksCount?: number;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        onNotify(json.error || "تعذر ترحيل معالم المكان إلى سجل البيئات.", true);
        return;
      }
      applyServerSyncPayload(json);
      onNotify(
        (json.routedLandmarksCount || 0) > 0
          ? `تم ترحيل ${json.routedLandmarksCount} معلم مكاني إلى سجل البيئات وتنظيف خطة الفصل.`
          : "تم تنظيف مقتنيات الخطة بنجاح.",
      );
    } catch {
      onNotify("تعذر الاتصال بالخادم لتنظيف المعالم.", true);
    } finally {
      setMigratingLandmarks(false);
    }
  };

  const handleSyncListOnly = async () => {
    setSyncing(true);
    try {
      const resp = await fetch("/api/props/sync-from-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          chapterId: chapter.id,
          requiredProps: portableItems.map((x) => x.raw),
          autoAttachImages: false,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        addedCount?: number;
        routedLandmarksCount?: number;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذر مزامنة المقتنيات من خطة الفصل.", true);
        return;
      }
      applyServerSyncPayload(json);
      const routedNote =
        (json.routedLandmarksCount || 0) > 0
          ? ` وترحيل ${json.routedLandmarksCount} معلم مكاني إلى البيئة`
          : "";
      onNotify(`تمت مزامنة ${json.addedCount || 0} مقتنى جديد في الموسوعة${routedNote}.`);
    } catch {
      onNotify("تعذر الاتصال بالخادم لمزامنة مقتنيات الخطة.", true);
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncAndGenerateSheet = async () => {
    setGeneratingSheet(true);
    try {
      // 1. Ensure cleaned portable props are synced & landmarks routed first
      const syncResp = await fetch("/api/props/sync-from-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          chapterId: chapter.id,
          requiredProps: portableItems.map((x) => x.raw),
          autoAttachImages: false,
        }),
      });
      const syncJson = (await syncResp.json()) as {
        ok?: boolean;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!syncResp.ok || !syncJson.ok || !syncJson.props) {
        onNotify(syncJson.error || "تعذر تجهيز قائمة المقتنيات قبل توليد الورقة المجمّعة.", true);
        return;
      }
      applyServerSyncPayload(syncJson);

      const syncedProps = syncJson.props;
      const targetIds = Array.from(
        new Set(
          matchedEntries
            .map((m) => {
              const shortKey = normalizePropKey(compactPropShortName(m.reqName));
              return syncedProps.find((p) => {
                if (p.importance === "shared-generic") return false;
                const pk = normalizePropKey(p.name);
                const pCore = computePropCoreKey(p.name);
                return (m.coreKey && pCore === m.coreKey) || pk === shortKey || (pk.length >= 4 && shortKey.includes(pk));
              })?.id;
            })
            .filter((id): id is string => Boolean(id)),
        ),
      );

      const missingIds = targetIds.filter((id) => {
        const matched = syncedProps.find((p) => p.id === id);
        return matched?.importance !== "shared-generic" && (!matched?.referenceUrl || isExternalStockPropImage(matched));
      });
      const idsToGenerate = (missingIds.length > 0 ? missingIds : targetIds).slice(0, 12);
      if (idsToGenerate.length === 0) {
        onNotify("تم تنظيف القائمة ولكن لا توجد مقتنيات محمولة متبقية لتوليد الورقة.");
        return;
      }

      const sheetResp = await fetch("/api/props/generate-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          propIds: idsToGenerate,
          adapter: project.selectedImageProviderId || "gemini-image",
          modelOverride: project.selectedImageModel,
        }),
      });
      const sheetJson = (await sheetResp.json()) as {
        ok?: boolean;
        updatedCount?: number;
        gridLabel?: string;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!sheetResp.ok || !sheetJson.ok || !sheetJson.props) {
        onNotify(sheetJson.error || "تعذر توليد ورقة المقتنيات المجمّعة وتقسيمها.", true);
        return;
      }
      applyServerSyncPayload(sheetJson);
      onNotify(
        `تم توليد ورقة مجمّعة (${sheetJson.gridLabel}) وتقسيمها تلقائيًا على ${sheetJson.updatedCount} مقتنيات بنفس أسلوب المشروع.`,
      );
    } catch {
      onNotify("تعذر الاتصال بخدمة توليد ورقة المقتنيات.", true);
    } finally {
      setGeneratingSheet(false);
    }
  };

  const syncedCount = matchedEntries.filter((m) => Boolean(m.match)).length;

  return (
    <div className="p-4 rounded-xl border border-line bg-paper/75 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <Package className="w-4 h-4 text-accent shrink-0" />
          <span className="tabular-nums">
            مقتنيات خطة الفصل ({syncedCount}/{portableItems.length} محورية مهيّأة في الموسوعة)
            {skippedGenericCount > 0 ? ` · تم تخطي ${skippedGenericCount} عام غير مميز` : ""}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {portableItems.length > 0 && (
            <>
              <button
                type="button"
                disabled={generatingSheet || syncing}
                onClick={() => void handleSyncAndGenerateSheet()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-accent text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {generatingSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                <span>توليد ورقة مجمّعة وتقسيمها</span>
              </button>
              <button
                type="button"
                disabled={syncing || generatingSheet}
                onClick={() => void handleSyncListOnly()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-line-strong bg-sheet text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {syncing ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                <span>مزامنة نصية</span>
              </button>
            </>
          )}
        </div>
      </div>

      {staleLandmarks.length > 0 && (
        <div className="px-3 py-2.5 rounded-lg border border-line bg-sheet flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <p className="text-muted leading-relaxed">
            اكتشف الاستوديو معالم مكان ثابتة في الخطة القديمة ({staleLandmarks.join("، ")}) ومكانها الطبيعي حقل المعالم في سجل المواقع.
          </p>
          <button
            type="button"
            disabled={migratingLandmarks}
            onClick={() => void handleMigrateLandmarksOnly()}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium rounded-md border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {migratingLandmarks ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowRightLeft className="w-3 h-3 text-accent" />}
            <span>ترحيل للبيئة وتنظيف</span>
          </button>
        </div>
      )}

      {matchedEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {matchedEntries.map(({ reqName, role, contextNote, match }) => {
            const resolvedOrigin = match?.propOrigin || (role === "scene_found_item" ? "scene-found" : "personal");
            const originLabel = resolvedOrigin === "scene-found" ? "موجود بالمكان / الأرض" : "مقتنى شخصي";
            const statusText = !match
              ? "جاهز ضمن الورقة المجمّعة"
              : match.sourceKind === "prop-sheet"
                ? "مقصوص من الورقة المجمّعة"
                : match.referenceUrl
                  ? "صورة محفوظة"
                  : match.defaultScreenTemplate
                    ? "قالب شاشة بالكود"
                    : "جاهز للورقة المجمّعة";
            return (
              <div
                key={reqName}
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-line bg-sheet text-xs"
              >
                <div className="w-10 h-10 rounded bg-subtle overflow-hidden shrink-0 flex items-center justify-center border border-line">
                  {match?.referenceUrl ? (
                    <img src={match.referenceUrl} alt={match.name} className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-4 h-4 text-muted opacity-70" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-medium text-ink truncate" title={reqName}>
                    {match?.name || reqName}
                  </p>
                  <p className="text-[10px] text-muted truncate">
                    محوري · {originLabel} · {statusText}
                  </p>
                  {(match?.foundContextNote || contextNote) && (
                    <p className="text-[10px] text-muted/80 truncate">
                      {match?.foundContextNote || contextNote}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
