import { AlertTriangle, Loader2, Lock, Maximize2, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2, Unlock, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  BibleSubTab,
  CharacterEntityType,
  CharacterEntry,
  CharacterGender,
  EnvironmentEntry,
  FactStatus,
  ModelRun,
  OutfitVersion,
  StudioProject,
  WorldFact,
} from "../types/studio";
import {
  detectSimilarCharacters,
  detectSimilarOutfits,
  repairProjectCharactersAndOutfits,
} from "../lib/bibleContext";
import {
  buildBibleSyncRunLog,
  countUnsyncedScriptEntities,
  defaultExclusionsForEntityType,
  defaultOutfitForCharacter,
  defaultVisualForEntityType,
  enrichEnvironmentDetailsLocally,
  inferCharacterGender,
  inferEntityType,
  mergeExtractedBible,
  syncProjectBible,
} from "../lib/bibleExtractor";
import { compileCharacterSheetPrompt, compileEnvironmentSheetPrompt } from "../lib/chapterAutoBinder";
import { resolveGuardrails } from "../lib/contentGuardrails";
import { STUDIO_MOTION_CHOREOGRAPHY_PACK } from "../lib/motionLibrary";
import { MANHWA_STYLE_PRESETS } from "../lib/promptCompiler";
import { notifyServerRevision, patchProjectEntity } from "../lib/storeSync";
import { PropsBiblePanel } from "./PropsBiblePanel";
import { SafeImage } from "./SafeImage";

interface BibleViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onAddRun: (run: ModelRun) => void;
  isAutoSyncing?: boolean;
  onNotify: (msg: string, isError?: boolean) => void;
}

const SUB_TABS: { id: BibleSubTab; label: string }[] = [
  { id: "story", label: "قانون العالم" },
  { id: "characters", label: "الشخصيات والمعرفة" },
  { id: "outfits", label: "الأزياء" },
  { id: "props", label: "المقتنيات والشاشات" },
  { id: "environments", label: "المواقع والبيئات" },
  { id: "motion", label: "الحركة والكاميرا" },
];

const FACT_STATUS_LABEL: Record<FactStatus, string> = {
  proposed: "مقترحة",
  approved: "معتمدة",
  locked: "مقفلة (Canon)",
  deprecated: "ملغاة",
};

export function BibleView({
  project,
  onUpdateProject,
  onAddRun,
  isAutoSyncing = false,
  onNotify,
}: BibleViewProps) {
  const [subTab, setSubTab] = useState<BibleSubTab>("story");
  const [syncingMode, setSyncingMode] = useState<"ai" | "local" | null>(null);
  const [generatingCharId, setGeneratingCharId] = useState<string | null>(null);
  const [removingBgId, setRemovingBgId] = useState<string | null>(null);
  const [charRoleFilter, setCharRoleFilter] = useState<"all" | "main" | "supporting" | "creature">("all");
  const [generatingEnvId, setGeneratingEnvId] = useState<string | null>(null);
  const [enrichingEnvId, setEnrichingEnvId] = useState<string | null>(null);
  const [splittingEnvId, setSplittingEnvId] = useState<string | null>(null);
  const [envRefreshOverwrite, setEnvRefreshOverwrite] = useState(false);
  const [zoomSheet, setZoomSheet] = useState<{ url: string; title: string } | null>(null);

  // Story fact form
  const [newFactCategory, setNewFactCategory] = useState("قواعد العالم");
  const [newFactText, setNewFactText] = useState("");
  const [newFactFrom, setNewFactFrom] = useState(1);

  // Character form
  const [newCharName, setNewCharName] = useState("");
  const [newCharRole, setNewCharRole] = useState("شخصية رئيسية");
  const [newCharGender, setNewCharGender] = useState<CharacterGender>("male");

  // Outfit form
  const [newOutfitLabel, setNewOutfitLabel] = useState("");
  const [newOutfitCharId, setNewOutfitCharId] = useState(project.characters[0]?.id || "");
  const [newOutfitDesc, setNewOutfitDesc] = useState("");

  const activeOutfitCharId = project.characters.some((c) => c.id === newOutfitCharId)
    ? newOutfitCharId
    : project.characters[0]?.id || "";

  const unsynced = useMemo(() => countUnsyncedScriptEntities(project), [project]);
  const isStyleLocked = project.styleProfile.locked !== false;

  // Environment form
  const [newEnvName, setNewEnvName] = useState("");
  const [newEnvLandmarks, setNewEnvLandmarks] = useState("");

  // Character knowledge rule form
  const [knowledgeDraftByChar, setKnowledgeDraftByChar] = useState<
    Record<string, { fact: string; chapter: string; hint: string }>
  >({});

  // Motion rule form
  const [newShotName, setNewShotName] = useState("");
  const [newFramingCode, setNewFramingCode] = useState("");
  const [newCameraAngle, setNewCameraAngle] = useState("");
  const [newNarrativeUse, setNewNarrativeUse] = useState("");
  const [newAxisRule, setNewAxisRule] = useState("");
  const envPatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (envPatchTimerRef.current !== null) {
        window.clearTimeout(envPatchTimerRef.current);
      }
    };
  }, []);

  const scheduleEnvPatch = (envId: string, patch: Record<string, unknown>) => {
    if (envPatchTimerRef.current !== null) {
      window.clearTimeout(envPatchTimerRef.current);
    }
    envPatchTimerRef.current = window.setTimeout(() => {
      envPatchTimerRef.current = null;
      void patchProjectEntity({
        projectId: project.id,
        kind: "environment",
        entityId: envId,
        patch,
        keepalive: true,
      });
    }, 450);
  };

  const handleSyncBible = async (mode: "ai" | "local") => {
    const runId = `run-bible-${Date.now()}`;
    setSyncingMode(mode);
    try {
      const synced = await syncProjectBible({
        project,
        mode,
        runId,
      });
      let stats = {
        addedCharacters: 0,
        updatedCharacters: 0,
        addedOutfits: 0,
        addedEnvironments: 0,
        addedMotionRules: 0,
        addedFacts: 0,
      };
      onUpdateProject((prev) => {
        const merged = mergeExtractedBible(prev, synced.payload, 1);
        stats = merged.stats;
        return merged.project;
      });
      if (synced.source === "ai") {
        onAddRun(
          buildBibleSyncRunLog({
            runId,
            projectTitle: project.title,
            chapterLabel: project.title,
            provider: synced.provider,
            model: synced.model,
            durationMs: synced.durationMs,
            stats,
          }),
        );
      }
      const totalNew =
        stats.addedCharacters +
        stats.addedOutfits +
        stats.addedEnvironments +
        stats.addedMotionRules +
        stats.addedFacts;
      if (totalNew > 0 || stats.updatedCharacters > 0) {
        onNotify(
          `تمت مزامنة الموسوعة (${synced.source === "ai" ? "ذكاء اصطناعي" : "تحليل فوري"}): +${stats.addedCharacters} شخصيات، +${stats.addedOutfits} أزياء، +${stats.addedEnvironments} مواقع، +${stats.addedMotionRules} قواعد كاميرا، +${stats.addedFacts} حقائق.`,
        );
      } else {
        onNotify(
          synced.errorMessage || "جميع الشخصيات والمواقع وقواعد الحركة المستخلصة موجودة بالفعل في الموسوعة.",
          Boolean(synced.errorMessage && mode === "ai"),
        );
      }
    } catch {
      onNotify("تعذّرت مزامنة الموسوعة الآن.", true);
    } finally {
      setSyncingMode(null);
    }
  };

  const handleAddFact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFactText.trim()) return;
    const item: WorldFact = {
      id: `fact-${Date.now()}`,
      category: newFactCategory.trim() || "قواعد عامة",
      fact: newFactText.trim(),
      validFromChapter: Math.max(1, Number(newFactFrom) || 1),
      validToChapter: null,
      status: "approved",
      sourceNote: "إضافة يدوية من الكاتب",
    };
    onUpdateProject((prev) => ({
      ...prev,
      worldFacts: [item, ...prev.worldFacts],
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setNewFactText("");
    onNotify("أُضيفت الحقيقة الجديدة إلى قانون العالم.");
  };

  const handleToggleLockFact = (factId: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      worldFacts: prev.worldFacts.map((f) =>
        f.id === factId
          ? { ...f, status: f.status === "locked" ? "approved" : "locked" }
          : f,
      ),
    }));
  };

  const classifyCharTier = (ch: CharacterEntry): "main" | "supporting" | "creature" => {
    const et = inferEntityType(
      ch.canonicalName,
      ch.role,
      ch.entityType,
      `${ch.visualFixed.ageLook} ${ch.visualFixed.build}`,
    );
    if (et !== "human") return "creature";
    if (/ثانوي|هامش|مهمش|مساعد|فرعي|عابر|ضيف|supporting|minor|side/i.test(ch.role || "")) {
      return "supporting";
    }
    return "main";
  };

  const handleRemoveBg = async (ch: CharacterEntry) => {
    if (!ch.portraitUrl) return;
    setRemovingBgId(ch.id);
    try {
      const res = await fetch("/api/studio/remove-bg", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: ch.portraitUrl,
          tolerance: 34,
          projectId: project.id,
          characterId: ch.id,
        }),
      });
      const json = (await res.json()) as {
        imageUrl?: string;
        removedPercent?: number;
        storeRevision?: number;
        error?: string;
      };
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "تعذّر إزالة الخلفية.", true);
        return;
      }
      notifyServerRevision(json.storeRevision);
      const nowIso = new Date().toISOString();
      onUpdateProject((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.id === ch.id ? { ...c, portraitUrl: json.imageUrl!, portraitUpdatedAt: nowIso } : c,
        ),
        updatedAt: nowIso.slice(0, 10),
      }));
      onNotify(`تم تحويل مرجع «${ch.canonicalName}» إلى PNG شفاف (أُزيل ${json.removedPercent ?? 0}% من الخلفية).`);
    } catch {
      onNotify("تعذّر الاتصال بخادم معالجة الصور.", true);
    } finally {
      setRemovingBgId(null);
    }
  };

  const handleAddCharacter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCharName.trim()) return;
    const name = newCharName.trim();
    const role = newCharRole.trim() || "شخصية رئيسية";
    onUpdateProject((prev) => {
      const et = inferEntityType(name, role);
      const resolvedGender = et === "human" ? newCharGender : undefined;
      const generatedVisual = defaultVisualForEntityType(
        prev,
        et,
        name,
        role,
        prev.characters.length,
        resolvedGender,
      );
      const item: CharacterEntry = {
        id: `char-${Date.now()}`,
        canonicalName: name,
        aliases: [],
        entityType: et,
        gender: resolvedGender,
        role,
        externalGoal: "",
        internalNeed: "",
        flaw: "",
        voiceNotes: "",
        visualFixed: generatedVisual,
        exclusions: defaultExclusionsForEntityType(et),
        portraitUrl: null,
        referenceApproved: false,
        referenceVersion: "ref-v1.0",
        knowledgeMatrix: [],
        currentInjuries: "لا توجد إصابات",
        currentItems: "",
        lockedFields: ["canonicalName"],
      };
      const starterOutfit = defaultOutfitForCharacter(prev, item, 1, undefined, prev.outfits);
      item.primaryGarment = starterOutfit.garmentCategory;
      item.primaryColorHex = starterOutfit.primaryColorHex;
      void patchProjectEntity({
        projectId: prev.id,
        kind: "character",
        entityId: item.id,
        patch: item as unknown as Record<string, unknown>,
        upsert: true,
        keepalive: true,
      });
      void patchProjectEntity({
        projectId: prev.id,
        kind: "outfit",
        entityId: starterOutfit.id,
        patch: starterOutfit as unknown as Record<string, unknown>,
        upsert: true,
        keepalive: true,
      });
      return {
        ...prev,
        characters: [...prev.characters, item],
        outfits: [...prev.outfits, starterOutfit],
        updatedAt: new Date().toISOString().slice(0, 10),
      };
    });
    setNewCharName("");
    setNewCharRole("");
    onNotify(`أُضيفت الشخصية الجديدة مع جنس واضح وزي ولون فريدين داخل الموسوعة.`);
  };

  const handleAddOutfit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOutfitLabel.trim() || !activeOutfitCharId) return;
    const item: OutfitVersion = {
      id: `out-${Date.now()}`,
      characterId: activeOutfitCharId,
      label: newOutfitLabel.trim(),
      versionTag: "out-v1.0",
      validFromChapter: 1,
      validToChapter: null,
      frontDesc: newOutfitDesc.trim() || "Describe front silhouette, layers, and colors.",
      backDesc: "",
      materialsAndColors: "",
      conditionState: "سليم ونظيف",
    };
    onUpdateProject((prev) => ({
      ...prev,
      outfits: [...prev.outfits, item],
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "outfit",
      entityId: item.id,
      patch: item as unknown as Record<string, unknown>,
      upsert: true,
      keepalive: true,
    });
    setNewOutfitLabel("");
    setNewOutfitDesc("");
    onNotify("أُضيف زي جديد إلى موسوعة الملابس.");
  };

  const handleAddEnv = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEnvName.trim()) return;
    const baseItem: EnvironmentEntry = {
      id: `env-${Date.now()}`,
      name: newEnvName.trim(),
      versionTag: "env-v1.0",
      compassLayout: "",
      landmarks: newEnvLandmarks.trim() || "",
      lightingDefault: "",
      weatherAndTime: "",
      materialsAndPalette: "",
      stateChanges: "",
      referenceUrl: null,
    };
    const enrichedItem = enrichEnvironmentDetailsLocally(baseItem, project);
    onUpdateProject((prev) => ({
      ...prev,
      environments: [...prev.environments, enrichedItem],
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "environment",
      entityId: enrichedItem.id,
      patch: enrichedItem as unknown as Record<string, unknown>,
      upsert: true,
      keepalive: true,
    });
    setNewEnvName("");
    setNewEnvLandmarks("");
    onNotify("أُضيف موقع جديد بكل حقوله المكانية وتم اختيار نمط الورقة الأنسب تلقائيًا.");
  };

  const handleSplitEnvAngles = async (env: EnvironmentEntry, silent = false) => {
    if (!env.referenceUrl) return;
    setSplittingEnvId(env.id);
    try {
      const res = await fetch("/api/environments/split-angles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceUrl: env.referenceUrl,
          projectId: project.id,
          environmentId: env.id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.angles) {
        if (!silent) {
          onNotify(json.error || "تعذّر تقسيم ورقة الموقع إلى 3 زوايا.", true);
        }
        return;
      }
      notifyServerRevision(json.storeRevision);
      onUpdateProject((prev) => ({
        ...prev,
        environments: prev.environments.map((x) =>
          x.id === env.id
            ? {
                ...x,
                referenceAngles: json.angles,
                referenceUpdatedAt: json.angles?.splitAt || new Date().toISOString(),
              }
            : x,
        ),
        updatedAt: new Date().toISOString().slice(0, 10),
      }));
      if (!silent) {
        onNotify(`تم تقسيم ورقة «${env.name}» إلى 3 زوايا مرجعية منفصلة (تأسيسية · عكسية · عمق).`);
      }
    } catch {
      if (!silent) {
        onNotify("تعذّر الاتصال بالخادم لتقسيم زوايا الموقع.", true);
      }
    } finally {
      setSplittingEnvId(null);
    }
  };

  const handleEnrichEnvironments = async (
    targets: EnvironmentEntry[],
    busyKey: string,
    overwriteAll = false,
  ) => {
    if (targets.length === 0 || enrichingEnvId !== null) return;
    setEnrichingEnvId(busyKey);
    try {
      const chaptersContext = project.chapters.slice(0, 8).map((ch) => ({
        number: ch.number,
        title: ch.title,
        scenes: (ch.plan?.scenes || []).map((s) => ({
          locationName: s.locationName,
          timeOfDay: s.timeOfDay,
          conflict: s.conflict,
        })),
      }));

      let enrichedList: EnvironmentEntry[] = [];
      let usedAi = false;

      try {
        const res = await fetch("/api/environments/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            environments: targets,
            overwriteAll,
            projectTitle: project.title,
            discovery: project.discovery,
            styleProfile: project.styleProfile,
            chaptersContext,
            providerId: project.selectedTextProviderId || "gemini-server",
            modelOverride: project.selectedTextModel || undefined,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.environments)) {
            enrichedList = json.environments as EnvironmentEntry[];
            usedAi = json.mode === "ai";
          }
        }
      } catch {
        // Fallback locally below
      }

      if (enrichedList.length === 0) {
        enrichedList = targets.map((t) =>
          enrichEnvironmentDetailsLocally(t, project, { overwriteAll }),
        );
      }

      const byId = new Map(enrichedList.map((e) => [e.id, e]));
      onUpdateProject((prev) => ({
        ...prev,
        environments: prev.environments.map((existing) => byId.get(existing.id) || existing),
        updatedAt: new Date().toISOString().slice(0, 10),
      }));

      const modeLabel = usedAi ? "بالذكاء الاصطناعي" : "محليًا";
      const scopeLabel = overwriteAll ? " (تحديث شامل لكل الحقول)" : "";
      onNotify(
        targets.length === 1
          ? `تم إثراء التخطيط المكاني لموقع «${targets[0].name}» ${modeLabel}${scopeLabel}.`
          : `تم إثراء ${enrichedList.length} مواقع بالطبقات المكانية ونمط الورقة الأنسب ${modeLabel}${scopeLabel}.`,
      );
    } finally {
      setEnrichingEnvId(null);
    }
  };

  const handleUploadCharacterImage = (charId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const nowIso = new Date().toISOString();
      onUpdateProject((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.id === charId
            ? { ...c, portraitUrl: dataUrl, portraitUpdatedAt: nowIso, referenceApproved: false }
            : c,
        ),
      }));
      void patchProjectEntity({
        projectId: project.id,
        kind: "character",
        entityId: charId,
        patch: { portraitUrl: dataUrl, portraitUpdatedAt: nowIso, referenceApproved: false },
        keepalive: true,
      });
      onNotify("تم تحديث الصورة المرجعية للشخصية؛ راجعها قبل الاعتماد.");
    };
    reader.readAsDataURL(file);
  };

  const handleUploadEnvImage = (envId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const nowIso = new Date().toISOString();
      onUpdateProject((prev) => ({
        ...prev,
        environments: prev.environments.map((e) =>
          e.id === envId
            ? { ...e, referenceUrl: dataUrl, referenceUpdatedAt: nowIso, referenceAngles: undefined }
            : e,
        ),
      }));
      void patchProjectEntity({
        projectId: project.id,
        kind: "environment",
        entityId: envId,
        patch: { referenceUrl: dataUrl, referenceUpdatedAt: nowIso, referenceAngles: null },
        keepalive: true,
      });
      onNotify("تم تحديث الصورة المرجعية للموقع. إذا كانت ورقة متعددة الزوايا اضغط «تقسيم الورقة إلى 3 زوايا».");
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateCharPortrait = async (
    char: CharacterEntry,
    layoutOverride?: "turnaround-4" | "turnaround-3-expr" | "portrait",
  ) => {
    setGeneratingCharId(char.id);
    try {
      const sheet = compileCharacterSheetPrompt(project, char, 1, layoutOverride);
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter:
            (project.selectedImageProviderId || "gemini-image") === "gemini-image"
              ? "gemini-image"
              : project.selectedImageProviderId === "cloudflare-ai"
                ? "cloudflare-ai"
                : project.selectedImageProviderId === "pollinations-free"
                  ? "pollinations-free"
                  : project.selectedImageProviderId === "custom-image"
                    ? "openai-compatible"
                    : "comfyui",
          modelOverride: project.selectedImageModel || undefined,
          prompt: sheet.prompt,
          compactPrompt: sheet.compactPrompt,
          negativePrompt: sheet.negativePrompt,
          size: sheet.size,
          aspectRatio: sheet.aspectRatio,
          strictReferenceLock: false,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "character-portrait",
            entityId: char.id,
            preserveApproved: true,
            sheetLayout: sheet.layout,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "تعذّر توليد ورقة الشخصية المرجعية من مزود الصور — يمكنك رفعها يدويًا.", true);
        return;
      }
      notifyServerRevision(json.storeRevision);
      const nowIso = new Date().toISOString();
      const imageUrl = String(json.imageUrl);
      if (!json.persisted) {
        void patchProjectEntity({
          projectId: project.id,
          kind: "character",
          entityId: char.id,
          patch: {
            ...char,
            portraitUrl: imageUrl,
            portraitUpdatedAt: nowIso,
            sheetLayout: sheet.layout,
            referenceApproved: true,
          },
          upsert: true,
          keepalive: true,
        });
      }
      onUpdateProject((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.id === char.id
            ? {
                ...c,
                portraitUrl: imageUrl,
                portraitUpdatedAt: nowIso,
                sheetLayout: sheet.layout,
                referenceApproved: true,
              }
            : c,
        ),
      }));
      const layoutName =
        sheet.layout === "turnaround-4"
          ? "ورقة 4 زوايا كاملة"
          : sheet.layout === "turnaround-3-expr"
            ? "ورقة 3 زوايا + 3 تعابير"
            : "البورتريه المرجعي";
      onNotify(`تم توليد واعتماد ${layoutName} لشخصية «${char.canonicalName}» لاستخدامها في كل الفصول.`);
    } catch {
      onNotify("تعذّر الاتصال بخادم الصور لتوليد ورقة الشخصية.", true);
    } finally {
      setGeneratingCharId(null);
    }
  };

  const handleGenerateAllMissingSheets = async () => {
    const missing = project.characters.filter((c) => !c.portraitUrl);
    if (missing.length === 0) {
      onNotify("جميع الشخصيات والمخلوقات لديها أوراق مرجعية جاهزة بالفعل.");
      return;
    }
    let success = 0;
    for (const ch of missing) {
      setGeneratingCharId(ch.id);
      try {
        const sheet = compileCharacterSheetPrompt(project, ch, 1, ch.sheetLayout || "turnaround-4");
        const res = await fetch("/api/providers/image-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            adapter:
              (project.selectedImageProviderId || "gemini-image") === "gemini-image"
                ? "gemini-image"
                : project.selectedImageProviderId === "cloudflare-ai"
                  ? "cloudflare-ai"
                  : project.selectedImageProviderId === "pollinations-free"
                    ? "pollinations-free"
                    : project.selectedImageProviderId === "custom-image"
                      ? "openai-compatible"
                      : "comfyui",
            modelOverride: project.selectedImageModel || undefined,
            prompt: sheet.prompt,
            compactPrompt: sheet.compactPrompt,
            negativePrompt: sheet.negativePrompt,
            size: sheet.size,
            aspectRatio: sheet.aspectRatio,
            strictReferenceLock: false,
            guardrails: resolveGuardrails(project),
            persistTarget: {
              projectId: project.id,
              kind: "character-portrait",
              entityId: ch.id,
              preserveApproved: true,
              sheetLayout: sheet.layout,
            },
          }),
        });
        const json = await res.json();
        if (res.ok && json.imageUrl) {
          notifyServerRevision(json.storeRevision);
          const nowIso = new Date().toISOString();
          const imageUrl = String(json.imageUrl);
          if (!json.persisted) {
            void patchProjectEntity({
              projectId: project.id,
              kind: "character",
              entityId: ch.id,
              patch: {
                ...ch,
                portraitUrl: imageUrl,
                portraitUpdatedAt: nowIso,
                sheetLayout: sheet.layout,
                referenceApproved: true,
              },
              upsert: true,
              keepalive: true,
            });
          }
          onUpdateProject((prev) => ({
            ...prev,
            characters: prev.characters.map((c) =>
              c.id === ch.id
                ? {
                    ...c,
                    portraitUrl: imageUrl,
                    portraitUpdatedAt: nowIso,
                    sheetLayout: sheet.layout,
                    referenceApproved: true,
                  }
                : c,
            ),
          }));
          success += 1;
        }
      } catch {
        // continue to next missing character
      }
    }
    setGeneratingCharId(null);
    onNotify(
      success > 0
        ? `تم توليد ${success} من أصل ${missing.length} أوراق مرجعية ناقصة بنجاح.`
        : "تعذّر توليد الأوراق المرجعية — تحقّق من جاهزية مزود الصور.",
      success === 0,
    );
  };

  const handleGenerateEnvImage = async (env: EnvironmentEntry) => {
    setGeneratingEnvId(env.id);
    try {
      const sheet = compileEnvironmentSheetPrompt(project, env);
      const res = await fetch("/api/providers/image-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adapter:
            (project.selectedImageProviderId || "gemini-image") === "gemini-image"
              ? "gemini-image"
              : project.selectedImageProviderId === "cloudflare-ai"
                ? "cloudflare-ai"
                : project.selectedImageProviderId === "pollinations-free"
                  ? "pollinations-free"
                  : project.selectedImageProviderId === "custom-image"
                    ? "openai-compatible"
                    : "comfyui",
          modelOverride: project.selectedImageModel || undefined,
          prompt: sheet.prompt,
          compactPrompt: sheet.compactPrompt,
          negativePrompt: sheet.negativePrompt,
          size: sheet.size,
          aspectRatio: sheet.aspectRatio,
          guardrails: resolveGuardrails(project),
          persistTarget: {
            projectId: project.id,
            kind: "environment-ref",
            entityId: env.id,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.imageUrl) {
        onNotify(json.error || "تعذّر توليد الصورة المرجعية للموقع — يمكنك رفعها يدويًا أو التحقق من مزود الصور.", true);
        return;
      }
      notifyServerRevision(json.storeRevision);
      const nowIso = new Date().toISOString();
      const newImageUrl = String(json.imageUrl);
      if (!json.persisted) {
        void patchProjectEntity({
          projectId: project.id,
          kind: "environment",
          entityId: env.id,
          patch: { ...env, referenceUrl: newImageUrl, referenceUpdatedAt: nowIso, referenceAngles: undefined },
          upsert: true,
          keepalive: true,
        });
      }
      const isMultiAngle = (env.sheetMode || "multi-angle-sheet") === "multi-angle-sheet";
      onUpdateProject((prev) => ({
        ...prev,
        environments: prev.environments.map((x) =>
          x.id === env.id
            ? { ...x, referenceUrl: newImageUrl, referenceUpdatedAt: nowIso, referenceAngles: undefined }
            : x,
        ),
        updatedAt: nowIso.slice(0, 10),
      }));
      if (isMultiAngle) {
        await handleSplitEnvAngles({ ...env, referenceUrl: newImageUrl }, true);
        onNotify(`تم توليد ورقة موقع «${env.name}» وتقسيمها تلقائيًا إلى 3 زوايا مرجعية منفصلة.`);
      } else {
        onNotify(`تم توليد الصورة المرجعية لموقع «${env.name}» بنجاح (هذا الموقع فقط).`);
      }
    } catch {
      onNotify("تعذّر الاتصال بخادم الصور لتوليد مرجع الموقع.", true);
    } finally {
      setGeneratingEnvId(null);
    }
  };

  const handleAddKnowledgeRule = (charId: string) => {
    const draft = knowledgeDraftByChar[charId];
    if (!draft?.fact.trim()) return;
    const chNum = draft.chapter.trim() === "" ? null : Math.max(1, Number(draft.chapter));
    onUpdateProject((prev) => ({
      ...prev,
      characters: prev.characters.map((c) =>
        c.id === charId
          ? {
              ...c,
              knowledgeMatrix: [
                ...c.knowledgeMatrix,
                {
                  id: `kr-${Date.now()}`,
                  secretOrFact: draft.fact.trim(),
                  knownFromChapter: chNum,
                  forbiddenPhraseHint: draft.hint.trim() || undefined,
                },
              ],
            }
          : c,
      ),
    }));
    setKnowledgeDraftByChar((prev) => ({
      ...prev,
      [charId]: { fact: "", chapter: "", hint: "" },
    }));
    onNotify("أُضيفت قاعدة معرفة للشخصية لتفعيل فحص عدم التسرّب.");
  };

  const handleAddMotionRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShotName.trim()) return;
    onUpdateProject((prev) => ({
      ...prev,
      motionRules: [
        ...prev.motionRules,
        {
          id: `mot-${Date.now()}`,
          shotName: newShotName.trim(),
          framingCode: newFramingCode.trim() || "MS",
          cameraAngle: newCameraAngle.trim() || "مستوى العين",
          narrativeUse: newNarrativeUse.trim() || "سرد متوازن للحوار والحركة",
          axisRule: newAxisRule.trim() || "ثبّت محور 180 درجة طوال المشهد.",
        },
      ],
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    setNewShotName("");
    setNewFramingCode("");
    setNewCameraAngle("");
    setNewNarrativeUse("");
    setNewAxisRule("");
    onNotify("أُضيفت قاعدة كاميرا وحركة جديدة.");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">موسوعة الاستمرارية (5 Bibles)</h1>
          <p className="text-sm text-muted mt-1 max-w-2xl leading-relaxed">
            مصدر الحقيقة المستقل عن مزود النص أو الصورة. أي تغيير في النموذج لا يعدّل هذه السجلات ولا يكسر الحقائق المقفلة.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg overflow-x-auto">
          {SUB_TABS.map((t) => {
            const count =
              t.id === "story"
                ? project.worldFacts.length
                : t.id === "characters"
                  ? project.characters.length
                  : t.id === "outfits"
                    ? project.outfits.length
                    : t.id === "props"
                      ? project.props?.length || 0
                      : t.id === "environments"
                        ? project.environments.length
                        : project.motionRules.length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  subTab === t.id ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                <span>{t.label}</span>
                <span className="mr-1.5 text-[10px] opacity-75 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Auto-Sync Banner */}
      <section className="bg-sheet border border-line rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">
              المزامنة التلقائية مع الفكرة والأقواس والفصول
            </h2>
            <span className="text-xs text-muted tabular-nums">
              ({project.characters.length} شخصيات · {project.outfits.length} أزياء · {project.environments.length} مواقع · {project.motionRules.length} قواعد حركة · {project.worldFacts.length} حقائق)
            </span>
          </div>
          {isAutoSyncing ? (
            <p className="inline-flex items-center gap-1.5 text-xs text-accent font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>جارٍ استخراج الشخصيات والأزياء والمواقع وقواعد العالم تلقائيًا من خطة القصة...</span>
            </p>
          ) : unsynced.total > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              رُصد {unsynced.total} عنصرًا في الفكرة والمخطط والفصول غير مضاف للموسوعة بعد
              {unsynced.missingCharacters.length > 0 && ` (شخصيات: ${unsynced.missingCharacters.slice(0, 4).join("، ")})`}
              {unsynced.missingEnvironments.length > 0 && ` (مواقع: ${unsynced.missingEnvironments.slice(0, 3).join("، ")})`}
              {unsynced.missingMotionRules.length > 0 && ` (لقطات: ${unsynced.missingMotionRules.slice(0, 3).join("، ")})`}.
            </p>
          ) : (
            <p className="text-xs text-muted">
              يقرأ الفكرة والمخطط وأقواس الموسم ومسودات الفصول ويحقن الجديد دون المساس بالحقائق المقفلة أو الصور المعتمدة.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingMode !== null || isAutoSyncing}
            onClick={() => void handleSyncBible("local")}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {syncingMode === "local" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>استخراج فوري من القصة والفصول</span>
          </button>
          <button
            type="button"
            disabled={syncingMode !== null || isAutoSyncing}
            onClick={() => void handleSyncBible("ai")}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {syncingMode === "ai" || isAutoSyncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>استخراج ذكي شامل من الفكرة والأقواس</span>
          </button>
        </div>
      </section>

      {/* 1. STORY BIBLE */}
      {subTab === "story" && (
        <div className="space-y-6">
          {/* Locked Visual Style Profile */}
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  بصمة الأسلوب البصري المقفلة (اختر نوع رسم المانهوا)
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  اختيار النمط يوحّد خط الرسم والألوان في الشخصيات والأزياء ولوحات الـ Storyboard وملفات ComfyUI تلقائيًا.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono-tabular text-accent">
                  {project.styleProfile.version}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextLocked = !isStyleLocked;
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, locked: nextLocked },
                    }));
                    onNotify(
                      nextLocked
                        ? "تم قفل بصمة الأسلوب البصري لحماية اتساق الرسم عبر كل الفصول."
                        : "فُتح التعديل اليدوي لبصمة الأسلوب البصري.",
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                    isStyleLocked
                      ? "border-accent/40 bg-accent/10 text-accent"
                      : "border-line-strong text-ink hover:bg-subtle"
                  }`}
                >
                  {isStyleLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{isStyleLocked ? "البصمة مقفلة (محمية)" : "مفتوحة للتعديل"}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {MANHWA_STYLE_PRESETS.map((preset) => {
                const isActive = project.styleProfile.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onUpdateProject((prev) => ({
                        ...prev,
                        styleProfile: {
                          id: preset.id,
                          name: preset.name,
                          version: preset.version,
                          locked: true,
                          lineworkAndTone: preset.lineworkAndTone,
                          colorPaletteDesc: preset.colorPaletteDesc,
                          negativeGlobal: preset.negativeGlobal,
                        },
                      }));
                      onNotify(`تم تفعيل وقفل أسلوب الرسم: ${preset.name}`);
                    }}
                    className={`text-right p-3.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                      isActive
                        ? "border-accent bg-accent/5 ring-1 ring-accent/40"
                        : "border-line bg-paper hover:border-line-strong hover:bg-subtle/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-ink leading-snug">{preset.name}</p>
                        <p className="text-[11px] text-accent mt-0.5">{preset.categoryAr}</p>
                      </div>
                      {isActive && (
                        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-accent text-white dark:text-slate-950 rounded">
                          <Lock className="w-2.5 h-2.5" />
                          <span>مفعّل ومقفل</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted leading-relaxed">{preset.descriptionAr}</p>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1" aria-label="لوحة ألوان الأسلوب">
                        {preset.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="w-4 h-4 rounded-sm border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] text-muted">{preset.sampleMoodAr}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-line">
              <label className="block">
                <span className="text-muted">اسم الأسلوب</span>
                <input
                  type="text"
                  disabled={isStyleLocked}
                  value={project.styleProfile.name}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, name: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2.5 py-1.5 bg-paper border border-line rounded text-ink disabled:opacity-70"
                />
              </label>
              <label className="block">
                <span className="text-muted">رقم الإصدار</span>
                <input
                  type="text"
                  disabled={isStyleLocked}
                  value={project.styleProfile.version}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, version: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink disabled:opacity-70"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-muted">الخطوط والخامات (Linework &amp; Tone)</span>
                <input
                  type="text"
                  disabled={isStyleLocked}
                  value={project.styleProfile.lineworkAndTone}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, lineworkAndTone: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink disabled:opacity-70"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-muted">لوحة الألوان الثابتة (Palette)</span>
                <input
                  type="text"
                  disabled={isStyleLocked}
                  value={project.styleProfile.colorPaletteDesc}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, colorPaletteDesc: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink disabled:opacity-70"
                />
              </label>
              <label className="block md:col-span-2">
                <span className="text-muted">الممنوعات البصرية العامة (Global Negative)</span>
                <input
                  type="text"
                  disabled={isStyleLocked}
                  value={project.styleProfile.negativeGlobal}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      styleProfile: { ...prev.styleProfile, negativeGlobal: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink disabled:opacity-70"
                />
              </label>
            </div>
          </div>

          {/* Islamic Ethics & Content Guardrails */}
          {(() => {
            const g = resolveGuardrails(project);
            const updateGuardrails = (patch: Partial<typeof g>) => {
              onUpdateProject((prev) => ({
                ...prev,
                contentGuardrails: { ...resolveGuardrails(prev), ...patch },
                updatedAt: new Date().toISOString().slice(0, 10),
              }));
            };
            const items: { key: keyof Omit<typeof g, "enabled" | "customForbidden">; label: string; hint: string }[] = [
              { key: "modestClothing", label: "الاحتشام ومنع العُري والملابس الكاشفة", hint: "يطبق على كل الشخصيات والصور المولّدة" },
              { key: "preferHijabForWomen", label: "إلزام الحجاب للشخصيات النسائية (اختياري)", hint: "متوقف افتراضيًا — يمكنك تفعيله إن أردت، مع بقاء اللباس ساترًا" },
              { key: "noShirkOrOccult", label: "منع الشرك والسحر والشعوذة والسبّ الديني", hint: "بديل قوى خيالية علمية/طبيعية/أثرية بلا طقوس" },
              { key: "noAlcoholGambling", label: "منع الخمر والمخدرات والتدخين والقمار والربا", hint: "في الحوار ووصف المشاهد والصور" },
              { key: "noRomanceIntimacy", label: "منع العلاقات المحرّمة والمشاهد الحميمة", hint: "إبقاء التفاعل أخويًا وعائليًا ومحترمًا" },
              { key: "noProfanityOrGore", label: "منع الشتائم البذيئة والعنف المقزّز والانتحار", hint: "قتال وتشويق نظيف مناسب للنشر" },
            ];
            return (
              <div className="bg-sheet border border-emerald-700/30 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-semibold text-ink">
                        الضوابط الشرعية والأخلاقية (مفعّلة في السرد والتوليد)
                      </h2>
                      <p className="text-xs text-muted mt-0.5">
                        تُحقن إجباريًا في القصة، الخطط، الفصول، الستوريبورد، أوراق الشخصيات، وتدقيق الاستمرارية، ومزودات الصور كافة.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-line-strong bg-paper text-xs font-medium text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={g.enabled}
                      onChange={(e) => {
                        updateGuardrails({ enabled: e.target.checked });
                        onNotify(
                          e.target.checked
                            ? "تم تفعيل الضوابط الشرعية والأخلاقية على كامل الاستوديو."
                            : "تم إيقاف الضوابط الشرعية مؤقتًا.",
                        );
                      }}
                      className="accent-emerald-600"
                    />
                    <span>{g.enabled ? "مفعّلة بالكامل" : "متوقفة"}</span>
                  </label>
                </div>

                <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 ${g.enabled ? "" : "opacity-50 pointer-events-none"}`}>
                  {items.map((it) => (
                    <label
                      key={it.key}
                      className="flex items-start gap-2.5 p-3 rounded-lg border border-line bg-paper hover:border-line-strong cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={g[it.key]}
                        onChange={(e) => updateGuardrails({ [it.key]: e.target.checked })}
                        className="accent-emerald-600 mt-0.5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-ink leading-snug">{it.label}</span>
                        <span className="block text-[11px] text-muted mt-0.5">{it.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>

                <label className={`block text-xs ${g.enabled ? "" : "opacity-50 pointer-events-none"}`}>
                  <span className="text-muted font-medium">محظورات إضافية مخصصة (مفصولة بفاصلة)</span>
                  <input
                    type="text"
                    value={g.customForbidden}
                    onChange={(e) => updateGuardrails({ customForbidden: e.target.value })}
                    placeholder="مثال: تماثيل، وشم، موسيقى صاخبة، كلام ساخر من العائلة..."
                    className="w-full mt-1 px-3 py-2 bg-paper border border-line rounded-md text-ink"
                  />
                </label>
              </div>
            );
          })()}

          <form
            onSubmit={handleAddFact}
            className="bg-sheet border border-line rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">المجال</label>
              <input
                type="text"
                value={newFactCategory}
                onChange={(e) => setNewFactCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-muted mb-1">الحقيقة أو القانون السردي</label>
              <input
                type="text"
                value={newFactText}
                onChange={(e) => setNewFactText(e.target.value)}
                placeholder="مثال: لا يمكن تشغيل الإسطرلاب داخل المياه المالحة..."
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">سارية من الفصل</label>
              <input
                type="number"
                min={1}
                value={newFactFrom}
                onChange={(e) => setNewFactFrom(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink tabular-nums"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة حقيقة</span>
              </button>
            </div>
          </form>

          <div className="bg-sheet border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-3 px-4 font-medium">المجال</th>
                  <th className="py-3 px-4 font-medium">الحقيقة</th>
                  <th className="py-3 px-4 font-medium">النطاق الزمني</th>
                  <th className="py-3 px-4 font-medium">الحالة</th>
                  <th className="py-3 px-4 font-medium text-left">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {project.worldFacts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-muted">
                      لا توجد حقائق مسجلة بعد. أضف أول قاعدة لعالمك أعلاه.
                    </td>
                  </tr>
                ) : (
                  project.worldFacts.map((fact) => (
                    <tr key={fact.id} className="hover:bg-subtle/50 transition-colors">
                      <td className="py-3.5 px-4 font-medium text-ink whitespace-nowrap">{fact.category}</td>
                      <td className="py-3.5 px-4 text-ink leading-relaxed max-w-md">
                        <p>{fact.fact}</p>
                        <p className="text-xs text-muted mt-0.5">{fact.sourceNote}</p>
                      </td>
                      <td className="py-3.5 px-4 text-muted tabular-nums whitespace-nowrap">
                        الفصل {fact.validFromChapter} — {fact.validToChapter ? `الفصل ${fact.validToChapter}` : "مفتوح"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            fact.status === "locked"
                              ? "text-accent"
                              : fact.status === "approved"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : fact.status === "deprecated"
                                  ? "text-red-700 dark:text-red-400"
                                  : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {FACT_STATUS_LABEL[fact.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-left">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleLockFact(fact.id)}
                            title={fact.status === "locked" ? "فك القفل" : "قفل كحقيقة ملزمة"}
                            className="p-1.5 text-muted hover:text-ink rounded hover:bg-subtle cursor-pointer"
                          >
                            {fact.status === "locked" ? (
                              <Lock className="w-4 h-4 text-accent" />
                            ) : (
                              <Unlock className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject((prev) => ({
                                ...prev,
                                worldFacts: prev.worldFacts.filter((f) => f.id !== fact.id),
                              }))
                            }
                            aria-label="حذف الحقيقة"
                            className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. CHARACTER BIBLE */}
      {subTab === "characters" && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddCharacter}
            className="bg-sheet border border-line rounded-xl p-5 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-muted mb-1">اسم الشخصية الثابت</label>
              <input
                type="text"
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
                placeholder="مثال: أمين القبة ناصر"
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-muted mb-1">الدور / الفئة</label>
              <div className="flex gap-2">
                <select
                  aria-label="فئة الشخصية"
                  value={
                    /هامش|مهمش/.test(newCharRole)
                      ? "شخصية هامشية / مهمّشة"
                      : /ثانوي|فرعي/.test(newCharRole)
                        ? "شخصية ثانوية"
                        : /مخلوق|تنين|وحش/.test(newCharRole)
                          ? "مخلوق / كيان"
                          : "شخصية رئيسية"
                  }
                  onChange={(e) => setNewCharRole(e.target.value)}
                  className="px-2.5 py-2 text-xs bg-paper border border-line rounded-md text-ink shrink-0"
                >
                  <option value="شخصية رئيسية">رئيسية</option>
                  <option value="شخصية ثانوية">ثانوية</option>
                  <option value="شخصية هامشية / مهمّشة">هامشية / مهمّشة</option>
                  <option value="مخلوق / كيان">مخلوق / كيان</option>
                </select>
                <input
                  type="text"
                  value={newCharRole}
                  onChange={(e) => setNewCharRole(e.target.value)}
                  placeholder="وصف الدور (مثال: حارس السجل)"
                  className="flex-1 min-w-0 px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
                />
              </div>
            </div>
            <div className="min-w-[110px]">
              <label className="block text-xs font-medium text-muted mb-1">الجنس</label>
              <select
                aria-label="جنس الشخصية"
                value={newCharGender}
                onChange={(e) => setNewCharGender(e.target.value as CharacterGender)}
                className="w-full px-2.5 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              >
                <option value="male">ذكر</option>
                <option value="female">أنثى</option>
              </select>
            </div>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة شخصية</span>
            </button>
            {project.characters.some((c) => !c.portraitUrl) && (
              <button
                type="button"
                disabled={generatingCharId !== null}
                onClick={() => void handleGenerateAllMissingSheets()}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border border-line-strong text-ink bg-paper rounded-md hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {generatingCharId !== null ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-accent" />
                )}
                <span className="tabular-nums">
                  توليد كل الأوراق الناقصة ({project.characters.filter((c) => !c.portraitUrl).length})
                </span>
              </button>
            )}
          </form>

          {/* Clear guidance: Named supporting/marginalized characters vs unnamed environment crowds */}
          <div className="bg-sheet border border-accent/35 rounded-xl px-4 py-3 text-xs text-muted leading-relaxed">
            <strong className="text-ink">متى تضع الشخصية المهمّشة هنا ومتى تضعها في البيئة؟</strong>{" "}
            الشخصيات الثانوية أو المهمّشة <strong className="text-ink">ذات الاسم أو الحوار المتكرر</strong> (حارس بوابة مسمّى، تاجر معلومات، منافس فرعي) توضع هنا بفئة <strong className="text-accent">«ثانوية ومهمّشة»</strong> لحفظ ملامحها وأزيائها. أما <strong className="text-ink">المارة والحشود بدون اسم</strong> (رواد سوق، جنود دورية، زبائن حانة، باحثون عابرون) فتُضبط في تبويب <strong className="text-ink">«المواقع والبيئات»</strong> لترتبط بالمكان بدون استنساخ أو هدر أوراق شخصيات.
          </div>

          {/* Same-Face & Similar-Outfit Warning Banners */}
          {(() => {
            const sameFaceWarnings = detectSimilarCharacters(project.characters);
            const similarOutfitWarnings = detectSimilarOutfits(project.characters, project.outfits, 1);
            if (sameFaceWarnings.length === 0 && similarOutfitWarnings.length === 0) return null;
            return (
              <div className="space-y-2.5">
                {sameFaceWarnings.length > 0 && (
                  <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-400/50 rounded-xl px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>تنبيه تشابه ملامح الشخصيات (Same-Face):</span>
                    </div>
                    {sameFaceWarnings.map((w) => (
                      <p key={`${w.charAId}-${w.charBId}`} className="text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                        <strong>{w.charAName}</strong> و<strong>{w.charBName}</strong> تشتركان في ({w.sharedTraits.join("، ")}). {w.suggestionAr}
                      </p>
                    ))}
                  </div>
                )}
                {similarOutfitWarnings.length > 0 && (
                  <div className="bg-amber-50/70 dark:bg-amber-950/25 border border-amber-500/50 rounded-xl px-4 py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>تنبيه تشابه ملابس الشخصيات ({similarOutfitWarnings.length}):</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          let summary = "";
                          onUpdateProject((prev) => {
                            const rep = repairProjectCharactersAndOutfits(prev);
                            summary = `تم تصحيح الجنس لـ ${rep.gendersAssigned} شخصية، تعديل البنية لـ ${rep.buildsAdjusted}، تنويع الألوان لـ ${rep.palettesDiversified}، حذف ${rep.duplicateOutfitsRemoved} زيًا مكررًا، وتنويع ${rep.outfitsDiversified} زيًا.`;
                            return rep.project;
                          });
                          onNotify(summary || "تم فحص وتصحيح الشخصيات والأزياء.");
                        }}
                        className="px-3 py-1 rounded-md bg-accent text-white dark:text-slate-950 font-medium cursor-pointer"
                      >
                        تنويع الملابس وتصحيح الجنس تلقائيًا
                      </button>
                    </div>
                    {similarOutfitWarnings.map((w) => (
                      <p key={`out-${w.charAId}-${w.charBId}`} className="text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                        <strong>{w.charAName}</strong> و<strong>{w.charBName}</strong>: {w.sharedTraits.join("، ")}. {w.suggestionAr}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Character Role Filter Strip (tracks supporting & marginalized characters clearly) */}
          {project.characters.length > 0 && (() => {
            const counts = {
              all: project.characters.length,
              main: project.characters.filter((c) => classifyCharTier(c) === "main").length,
              supporting: project.characters.filter((c) => classifyCharTier(c) === "supporting").length,
              creature: project.characters.filter((c) => classifyCharTier(c) === "creature").length,
            };
            const filterItems = [
              { id: "all" as const, label: `الكل (${counts.all})` },
              { id: "main" as const, label: `رئيسية (${counts.main})` },
              { id: "supporting" as const, label: `ثانوية ومهمّشة (${counts.supporting})` },
              { id: "creature" as const, label: `مخلوقات (${counts.creature})` },
            ];
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-subtle rounded-lg text-xs">
                  {filterItems.map((fi) => (
                    <button
                      key={fi.id}
                      type="button"
                      onClick={() => setCharRoleFilter(fi.id)}
                      className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors tabular-nums ${
                        charRoleFilter === fi.id
                          ? "bg-sheet text-ink shadow-sm"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {fi.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-muted">
                  تُولَّد أوراق الشخصيات على خلفية بيضاء نظيفة جاهزة للشفافية (PNG) وبـ 4 زوايا فريدة بدون تكرار.
                </p>
              </div>
            );
          })()}

          {project.characters.length === 0 ? (
            <p className="text-sm text-muted text-center py-10 bg-sheet border border-line rounded-xl">
              لا توجد شخصيات بعد.
            </p>
          ) : (() => {
            const visibleChars = project.characters.filter(
              (c) => charRoleFilter === "all" || classifyCharTier(c) === charRoleFilter,
            );
            if (visibleChars.length === 0) {
              return (
                <p className="text-sm text-muted text-center py-10 bg-sheet border border-line rounded-xl">
                  لا توجد شخصيات في هذه الفئة حالياً — أضف شخصية ثانوية/هامشية من النموذج أعلاه أو بدّل الفئة من بطاقة أي شخصية.
                </p>
              );
            }
            return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {visibleChars.map((ch) => {
                const activeLayout = ch.sheetLayout || "turnaround-4";
                const isMultiAngle = activeLayout !== "portrait";
                const panelAppearances = project.chapters.reduce(
                  (acc, chap) => acc + chap.panels.filter((p) => p.characterIds.includes(ch.id)).length,
                  0,
                );
                const charTier = classifyCharTier(ch);
                const activeEntityType = inferEntityType(
                  ch.canonicalName,
                  ch.role,
                  ch.entityType,
                  `${ch.visualFixed.ageLook} ${ch.visualFixed.build}`,
                );
                const entityLabelAr =
                  activeEntityType === "dragon"
                    ? "تنين غير بشري"
                    : activeEntityType === "creature"
                      ? "وحش / مخلوق"
                      : activeEntityType === "spirit"
                        ? "طيف / همس مظلم"
                        : charTier === "supporting"
                          ? "شخصية ثانوية / مهمّشة"
                          : "شخصية رئيسية";
                return (
                <article
                  key={ch.id}
                  className="bg-sheet border border-line rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="border-b border-line">
                    <div
                      className={`w-full relative overflow-hidden border-b border-line bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] [background-size:16px_16px] ${
                        isMultiAngle
                          ? "aspect-[16/9]"
                          : "aspect-[3/4] max-h-80"
                      }`}
                    >
                      <SafeImage
                        src={ch.portraitUrl}
                        alt={`الورقة المرجعية لـ ${ch.canonicalName}`}
                        className={`w-full h-full ${isMultiAngle ? "object-contain" : "object-contain object-center"}`}
                        fallbackTitle={isMultiAngle ? "ورقة زوايا غير مولّدة بعد" : "مرجع غير مرفوع"}
                        fallbackSubtitle={
                          activeLayout === "turnaround-4"
                            ? "4 زوايا فريدة بدون تكرار (أمامي · 3/4 · جانبي · خلفي) · خلفية بيضاء نظيفة"
                            : activeLayout === "turnaround-3-expr"
                              ? "3 زوايا مختلفة + 3 تعابير وجه · خلفية بيضاء نظيفة"
                              : "بورتريه معزول على خلفية بيضاء نظيفة"
                        }
                      />
                      {ch.portraitUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomSheet({ url: ch.portraitUrl!, title: `ورقة تصميم ${ch.canonicalName}` })}
                          title="عرض الورقة بالحجم الكامل"
                          className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-slate-900/80 text-white border border-white/20 rounded hover:bg-slate-900 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                          <span>تكبير الزوايا</span>
                        </button>
                      )}
                      {ch.portraitUrl && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-medium bg-slate-900/85 text-white border border-white/15 rounded">
                          {activeLayout === "turnaround-4" ? (
                            <>
                              4 زوايا: <span dir="ltr" className="inline-block">0° · 45° · 90° · 180°</span>
                            </>
                          ) : activeLayout === "turnaround-3-expr" ? (
                            "3 زوايا + 3 تعابير"
                          ) : (
                            "مرجع مفرد"
                          )}
                        </span>
                      )}
                      <span
                        className={`absolute bottom-2 right-2 px-2 py-0.5 text-[10px] font-medium rounded border tabular-nums ${
                          panelAppearances === 0
                            ? "bg-amber-50/95 text-amber-800 border-amber-300 dark:bg-amber-950/85 dark:text-amber-200 dark:border-amber-700"
                            : "bg-white/90 text-slate-800 border-slate-200 dark:bg-slate-900/85 dark:text-slate-100 dark:border-slate-700"
                        }`}
                      >
                        {panelAppearances === 0 ? "بلا ظهور بعد" : `${panelAppearances} ظهور في اللوحات`}
                      </span>
                    </div>
                    <div className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-display text-2xl font-bold text-ink">{ch.canonicalName}</h2>
                          <p className="text-xs text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span>{ch.role}</span>
                            <span aria-hidden="true">·</span>
                            <span className={activeEntityType !== "human" ? "text-accent font-medium" : ""}>
                              {entityLabelAr}
                            </span>
                            {activeEntityType === "human" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <select
                                  aria-label={`تغيير جنس ${ch.canonicalName}`}
                                  value={inferCharacterGender(ch.canonicalName, ch.role, ch.gender)}
                                  onChange={(e) => {
                                    const nextGender = e.target.value as CharacterGender;
                                    onUpdateProject((prev) => ({
                                      ...prev,
                                      characters: prev.characters.map((c, cIdx) => {
                                        if (c.id !== ch.id) return c;
                                        const adjusted = defaultVisualForEntityType(prev, "human", c.canonicalName, c.role, cIdx, nextGender);
                                        return {
                                          ...c,
                                          gender: nextGender,
                                          visualFixed: {
                                            ...c.visualFixed,
                                            ageLook: adjusted.ageLook,
                                            build: adjusted.build,
                                          },
                                        };
                                      }),
                                    }));
                                    onNotify(`تم ضبط جنس «${ch.canonicalName}» إلى ${nextGender === "female" ? "أنثى" : "ذكر"} وتحديث البنية التشريحية.`);
                                  }}
                                  className="px-1.5 py-0.5 text-[11px] bg-paper border border-line rounded text-ink cursor-pointer"
                                >
                                  <option value="male">ذكر</option>
                                  <option value="female">أنثى</option>
                                </select>
                              </>
                            )}
                            {ch.primaryColorHex && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className="inline-block w-2.5 h-2.5 rounded-full border border-white/25"
                                  style={{ backgroundColor: ch.primaryColorHex }}
                                  title={`اللون المهيمن: ${ch.primaryColorHex}`}
                                />
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{ch.referenceVersion}</span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject((prev) => ({
                                ...prev,
                                characters: prev.characters.map((c) =>
                                  c.id === ch.id
                                    ? { ...c, referenceApproved: !c.referenceApproved }
                                    : c,
                                ),
                              }))
                            }
                            className={`text-xs font-medium px-2.5 py-1 rounded border cursor-pointer whitespace-nowrap ${
                              ch.referenceApproved
                                ? "border-emerald-700/30 text-emerald-700 dark:text-emerald-400"
                                : "border-amber-700/30 text-amber-700 dark:text-amber-400"
                            }`}
                          >
                            {ch.referenceApproved ? "مرجع معتمد" : "قيد المراجعة"}
                          </button>
                          <button
                            type="button"
                            aria-label="حذف الشخصية"
                            onClick={() => {
                              onUpdateProject((prev) => ({
                                ...prev,
                                characters: prev.characters.filter((c) => c.id !== ch.id),
                                outfits: prev.outfits.filter((o) => o.characterId !== ch.id),
                              }));
                              onNotify(`حُذفت الشخصية «${ch.canonicalName}».`);
                            }}
                            className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="text-xs space-y-2 text-ink leading-relaxed">
                        <label className="block">
                          <span className="text-muted">الهدف الخارجي</span>
                          <input
                            type="text"
                            value={ch.externalGoal}
                            onChange={(e) =>
                              onUpdateProject((prev) => ({
                                ...prev,
                                characters: prev.characters.map((c) =>
                                  c.id === ch.id ? { ...c, externalGoal: e.target.value } : c,
                                ),
                              }))
                            }
                            className="w-full mt-0.5 px-2 py-1 bg-paper border border-line rounded text-ink"
                          />
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-muted">الإصابات / الحالة</span>
                            <input
                              type="text"
                              value={ch.currentInjuries}
                              onChange={(e) =>
                                onUpdateProject((prev) => ({
                                  ...prev,
                                  characters: prev.characters.map((c) =>
                                    c.id === ch.id ? { ...c, currentInjuries: e.target.value } : c,
                                  ),
                                }))
                              }
                              className="w-full mt-0.5 px-2 py-1 bg-paper border border-line rounded text-ink"
                            />
                          </label>
                          <label className="block">
                            <span className="text-muted">المقتنيات</span>
                            <input
                              type="text"
                              value={ch.currentItems}
                              onChange={(e) =>
                                onUpdateProject((prev) => ({
                                  ...prev,
                                  characters: prev.characters.map((c) =>
                                    c.id === ch.id ? { ...c, currentItems: e.target.value } : c,
                                  ),
                                }))
                              }
                              className="w-full mt-0.5 px-2 py-1 bg-paper border border-line rounded text-ink"
                            />
                          </label>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <select
                          aria-label="نوع الكيان"
                          value={activeEntityType}
                          onChange={(e) => {
                            const nextType = e.target.value as CharacterEntityType;
                            const nextVisual = defaultVisualForEntityType(
                              project,
                              nextType,
                              ch.canonicalName,
                              ch.role,
                            );
                            const nextExcl = defaultExclusionsForEntityType(nextType);
                            onUpdateProject((prev) => ({
                              ...prev,
                              characters: prev.characters.map((c) =>
                                c.id === ch.id
                                  ? {
                                      ...c,
                                      entityType: nextType,
                                      visualFixed: nextVisual,
                                      exclusions: nextExcl,
                                      portraitUrl: nextType !== activeEntityType ? null : c.portraitUrl,
                                    }
                                  : c,
                              ),
                            }));
                            onNotify(
                              `تم ضبط «${ch.canonicalName}» كـ ${
                                nextType === "dragon"
                                  ? "تنين غير بشري"
                                  : nextType === "creature"
                                    ? "مخلوق / وحش"
                                    : nextType === "spirit"
                                      ? "طيف / همس مظلم"
                                      : "شخصية بشرية"
                              } مع تحديث التشريح والمحظورات تلقائيًا.`,
                            );
                          }}
                          className="px-2 py-1 text-[11px] bg-paper border border-line-strong rounded text-ink"
                        >
                          <option value="human">النوع: إنسان</option>
                          <option value="dragon">النوع: تنين (غير بشري)</option>
                          <option value="creature">النوع: وحش / مخلوق</option>
                          <option value="spirit">النوع: طيف / همس مظلم</option>
                        </select>
                        <select
                          aria-label="نمط ورقة الشخصية"
                          value={activeLayout}
                          onChange={(e) => {
                            const nextLayout = e.target.value as "turnaround-4" | "turnaround-3-expr" | "portrait";
                            onUpdateProject((prev) => ({
                              ...prev,
                              characters: prev.characters.map((c) =>
                                c.id === ch.id ? { ...c, sheetLayout: nextLayout } : c,
                              ),
                            }));
                          }}
                          className="px-2 py-1 text-[11px] bg-paper border border-line-strong rounded text-ink"
                        >
                          <option value="turnaround-4">4 زوايا (أمامي/3-4/جانبي/خلفي)</option>
                          <option value="turnaround-3-expr">3 زوايا + 3 تعابير وجه</option>
                          <option value="portrait">بورتريه مفرد (3/4)</option>
                        </select>
                        <button
                          type="button"
                          disabled={generatingCharId !== null}
                          onClick={() => void handleGenerateCharPortrait(ch, activeLayout)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-accent text-white dark:text-slate-950 rounded hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                        >
                          {generatingCharId === ch.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>
                            {ch.portraitUrl ? "إعادة توليد الورقة" : "توليد ورقة متعددة الزوايا"}
                          </span>
                        </button>
                        {ch.portraitUrl && (
                          <button
                            type="button"
                            disabled={removingBgId !== null}
                            onClick={() => void handleRemoveBg(ch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong text-ink bg-paper rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                            title="إزالة الخلفية محلياً وتحويلها إلى PNG شفاف بدون استهلاك حصة AI"
                          >
                            {removingBgId === ch.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3 text-emerald-600" />
                            )}
                            <span>إزالة الخلفية (شفاف)</span>
                          </button>
                        )}
                        <label className="inline-block text-[11px] font-medium text-accent hover:underline cursor-pointer mr-1">
                          رفع ورقة جاهزة
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadCharacterImage(ch.id, file);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 space-y-4 flex-1">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-ink">
                        المواصفات البصرية الثابتة (تُحقن حرفيًا في كل لوحة عبر أي نموذج)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        {(
                          activeEntityType !== "human"
                            ? ([
                                ["ageLook", "طبيعة الكيان وحجمه"],
                                ["build", "التشريح والأجنحة/الأطراف"],
                                ["faceAndEyes", "الرأس والأنياب والعينان"],
                                ["hair", "القرون والعرف (بلا شعر بشري)"],
                                ["marks", "الحراشف والصدوع المتوهجة"],
                                ["palette", "الألوان المميزة"],
                              ] as const)
                            : ([
                                ["ageLook", "العمر الظاهري"],
                                ["build", "البنية"],
                                ["faceAndEyes", "الوجه والعينان"],
                                ["hair", "الشعر"],
                                ["marks", "العلامات الفارقة"],
                                ["palette", "الألوان المميزة"],
                              ] as const)
                        ).map(([fieldKey, label]) => (
                          <label key={fieldKey} className="block">
                            <span className="text-muted">{label}</span>
                            <input
                              type="text"
                              value={ch.visualFixed[fieldKey]}
                              onChange={(e) =>
                                onUpdateProject((prev) => ({
                                  ...prev,
                                  characters: prev.characters.map((c) =>
                                    c.id === ch.id
                                      ? {
                                          ...c,
                                          visualFixed: {
                                            ...c.visualFixed,
                                            [fieldKey]: e.target.value,
                                          },
                                        }
                                      : c,
                                  ),
                                }))
                              }
                              className="w-full mt-0.5 px-2 py-1 font-mono-tabular bg-paper border border-line rounded text-ink"
                            />
                          </label>
                        ))}
                      </div>
                      <label className="block text-[11px]">
                        <span className="text-muted">ممنوعات بصرية (مفصولة بفاصلة)</span>
                        <input
                          type="text"
                          value={ch.exclusions.join(", ")}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              characters: prev.characters.map((c) =>
                                c.id === ch.id
                                  ? {
                                      ...c,
                                      exclusions: e.target.value
                                        .split(/[,،]/)
                                        .map((x) => x.trim())
                                        .filter(Boolean),
                                    }
                                  : c,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2 py-1 font-mono-tabular bg-paper border border-line rounded text-red-700 dark:text-red-400"
                        />
                      </label>
                    </div>

                    <div className="pt-3 border-t border-line space-y-2.5">
                      <p className="text-xs font-semibold text-ink">
                        مصفوفة معرفة الشخصية (تمنع التسرّب قبل فصل الكشف)
                      </p>
                      {ch.knowledgeMatrix.length === 0 ? (
                        <p className="text-xs text-muted">لا توجد قيود معرفة مسجلة.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {ch.knowledgeMatrix.map((k) => (
                            <div
                              key={k.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5 border-b border-line/60 last:border-0"
                            >
                              <span className="text-ink">{k.secretOrFact}</span>
                              <div className="flex items-center gap-2">
                                <span className="text-muted tabular-nums whitespace-nowrap">
                                  {k.knownFromChapter === null
                                    ? "مجهول تمامًا"
                                    : `يُعرف من الفصل ${k.knownFromChapter}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateProject((prev) => ({
                                      ...prev,
                                      characters: prev.characters.map((c) =>
                                        c.id === ch.id
                                          ? {
                                              ...c,
                                              knowledgeMatrix: c.knowledgeMatrix.filter(
                                                (x) => x.id !== k.id,
                                              ),
                                            }
                                          : c,
                                      ),
                                    }))
                                  }
                                  aria-label="حذف القاعدة"
                                  className="text-muted hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-1">
                        <input
                          type="text"
                          placeholder="سر أو حقيقة..."
                          value={knowledgeDraftByChar[ch.id]?.fact || ""}
                          onChange={(e) =>
                            setKnowledgeDraftByChar((prev) => ({
                              ...prev,
                              [ch.id]: {
                                fact: e.target.value,
                                chapter: prev[ch.id]?.chapter || "",
                                hint: prev[ch.id]?.hint || "",
                              },
                            }))
                          }
                          className="sm:col-span-5 px-2 py-1 text-xs bg-paper border border-line rounded text-ink"
                        />
                        <input
                          type="number"
                          min={1}
                          placeholder="فصل الكشف"
                          value={knowledgeDraftByChar[ch.id]?.chapter || ""}
                          onChange={(e) =>
                            setKnowledgeDraftByChar((prev) => ({
                              ...prev,
                              [ch.id]: {
                                fact: prev[ch.id]?.fact || "",
                                chapter: e.target.value,
                                hint: prev[ch.id]?.hint || "",
                              },
                            }))
                          }
                          className="sm:col-span-2 px-2 py-1 text-xs bg-paper border border-line rounded text-ink tabular-nums"
                        />
                        <input
                          type="text"
                          placeholder="كلمة محظورة"
                          value={knowledgeDraftByChar[ch.id]?.hint || ""}
                          onChange={(e) =>
                            setKnowledgeDraftByChar((prev) => ({
                              ...prev,
                              [ch.id]: {
                                fact: prev[ch.id]?.fact || "",
                                chapter: prev[ch.id]?.chapter || "",
                                hint: e.target.value,
                              },
                            }))
                          }
                          className="sm:col-span-3 px-2 py-1 text-xs bg-paper border border-line rounded text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddKnowledgeRule(ch.id)}
                          className="sm:col-span-2 px-2 py-1 text-xs font-medium border border-line-strong rounded hover:bg-subtle text-ink cursor-pointer"
                        >
                          إضافة
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
                );
              })}
            </div>
            );
          })()}
        </div>
      )}

      {/* 3. OUTFIT BIBLE */}
      {subTab === "outfits" && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddOutfit}
            className="bg-sheet border border-line rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">الشخصية</label>
              <select
                value={activeOutfitCharId}
                onChange={(e) => setNewOutfitCharId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              >
                {project.characters.length === 0 ? (
                  <option value="">أضف أو استخرج شخصية أولًا</option>
                ) : (
                  project.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.canonicalName}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">اسم الزي</label>
              <input
                type="text"
                value={newOutfitLabel}
                onChange={(e) => setNewOutfitLabel(e.target.value)}
                placeholder="مثال: معطف العاصفة الرملية"
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-muted mb-1">الوصف البصري</label>
              <input
                type="text"
                value={newOutfitDesc}
                onChange={(e) => setNewOutfitDesc(e.target.value)}
                placeholder="layers, fabric, color, clasp..."
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                إضافة زي
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {project.outfits.map((outfit) => {
              const owner = project.characters.find((c) => c.id === outfit.characterId);
              return (
                <article key={outfit.id} className="bg-sheet border border-line rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <input
                        type="text"
                        value={outfit.label}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            outfits: prev.outfits.map((o) =>
                              o.id === outfit.id ? { ...o, label: e.target.value } : o,
                            ),
                          }))
                        }
                        className="w-full text-base font-semibold text-ink bg-transparent border-b border-transparent focus:border-accent focus:outline-none"
                      />
                      <p className="text-xs text-muted mt-0.5 tabular-nums">
                        <span>{owner?.canonicalName || "شخصية"}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="font-mono-tabular">{outfit.versionTag}</span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span>
                          الفصول {outfit.validFromChapter}–{outfit.validToChapter ?? "+"}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="حذف الزي"
                      onClick={() => {
                        onUpdateProject((prev) => ({
                          ...prev,
                          outfits: prev.outfits.filter((o) => o.id !== outfit.id),
                        }));
                        onNotify("حُذف الزي من الموسوعة.");
                      }}
                      className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <label className="block">
                      <span className="text-muted">الوصف البصري للمجمع الآلي</span>
                      <textarea
                        rows={2}
                        value={outfit.frontDesc}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            outfits: prev.outfits.map((o) =>
                              o.id === outfit.id ? { ...o, frontDesc: e.target.value } : o,
                            ),
                          }))
                        }
                        className="w-full mt-0.5 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink"
                      />
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-muted">الخامات والألوان</span>
                        <input
                          type="text"
                          value={outfit.materialsAndColors}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              outfits: prev.outfits.map((o) =>
                                o.id === outfit.id ? { ...o, materialsAndColors: e.target.value } : o,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-muted">الحالة الحالية (التمزق/الاتساخ)</span>
                        <input
                          type="text"
                          value={outfit.conditionState}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              outfits: prev.outfits.map((o) =>
                                o.id === outfit.id ? { ...o, conditionState: e.target.value } : o,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. ENVIRONMENT BIBLE */}
      {subTab === "environments" && (
        <div className="space-y-6">
          <div className="bg-sheet border border-line rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted leading-relaxed max-w-3xl">
              <strong className="text-ink">التخطيط المكاني والمراجع الهندسية:</strong>{" "}
              تُبنى المواقع بثلاث طبقات عمق (مقدمة · وسط · خلفية) مع الجهات ومسارات الحركة لتثبيت الزوايا عند تغيير الكاميرا، وتُولَّد ورقة الموقع المرجعية <strong className="text-ink">خالية من البشر</strong>.
            </p>
            {project.environments.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={envRefreshOverwrite}
                    onChange={(e) => setEnvRefreshOverwrite(e.target.checked)}
                    className="accent-accent"
                  />
                  <span>تحديث شامل لكل الحقول (يعيد ضبط الإضاءة والنمط)</span>
                </label>
                <button
                  type="button"
                  disabled={enrichingEnvId !== null}
                  onClick={() =>
                    void handleEnrichEnvironments(project.environments, "all", envRefreshOverwrite)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {enrichingEnvId === "all" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {envRefreshOverwrite
                      ? `تحديث شامل لجميع المواقع (${project.environments.length})`
                      : `إثراء جميع المواقع الحالية (${project.environments.length})`}
                  </span>
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddEnv}
            className="bg-sheet border border-line rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-muted mb-1">اسم الموقع</label>
              <input
                type="text"
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                placeholder="مثال: الجسر الغربي المعلّق"
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-muted mb-1">المعالم الثابتة</label>
              <input
                type="text"
                value={newEnvLandmarks}
                onChange={(e) => setNewEnvLandmarks(e.target.value)}
                placeholder="أقواس حجرية، صف من سبعة فوانيس، حافة بازلتية..."
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                إضافة موقع
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {project.environments.map((env) => (
              <article key={env.id} className="bg-sheet border border-line rounded-xl overflow-hidden flex flex-col">
                <div className="aspect-[16/9] bg-subtle relative overflow-hidden border-b border-line">
                  <SafeImage
                    src={env.referenceUrl}
                    alt={`مرجع معماري لموقع ${env.name}`}
                    className="w-full h-full object-cover"
                    fallbackTitle={env.name}
                    fallbackSubtitle="بدون صورة مرجعية بعد — اضغط «توليد صورة الموقع» أدناه أو ارفع صورة."
                  />
                  {env.referenceUrl && (
                    <button
                      type="button"
                      onClick={() => setZoomSheet({ url: env.referenceUrl!, title: `مرجع موقع ${env.name}` })}
                      title="عرض صورة الموقع بالحجم الكامل"
                      className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-slate-950/80 text-white border border-white/20 rounded hover:bg-slate-900 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>تكبير الموقع</span>
                    </button>
                  )}
                </div>
                {(env.referenceAngles?.establishing ||
                  env.referenceAngles?.reverse ||
                  env.referenceAngles?.depth) && (
                  <div className="px-4 py-2.5 bg-paper border-b border-line">
                    <div className="flex items-center justify-between text-[11px] text-muted mb-2 gap-2">
                      <span>الزوايا المقسّمة + طبقات التثبيت</span>
                      {env.referenceUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const resp = await fetch("/api/studio/extract-edge-map", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  imageUrl: env.referenceAngles?.establishing || env.referenceUrl,
                                }),
                              });
                              const json = (await resp.json()) as { ok?: boolean; edgeMapUrl?: string; error?: string };
                              if (!resp.ok || !json.ok || !json.edgeMapUrl) {
                                onNotify(json.error || "تعذّر استخراج خريطة الحواف.", true);
                                return;
                              }
                              const nextAngles = {
                                ...(env.referenceAngles || {}),
                                edgeMapUrl: json.edgeMapUrl,
                                depthSource: env.referenceAngles?.trueDepthMapUrl ? env.referenceAngles.depthSource : ("edge-proxy" as const),
                              };
                              onUpdateProject((prev) => ({
                                ...prev,
                                environments: prev.environments.map((item) =>
                                  item.id === env.id ? { ...item, referenceAngles: nextAngles } : item,
                                ),
                              }));
                              void patchProjectEntity({
                                projectId: project.id,
                                kind: "environment",
                                entityId: env.id,
                                patch: { referenceAngles: nextAngles },
                              });
                              onNotify("تم استخراج خريطة الحواف المعمارية (Edge Map) مجانًا وحفظها!");
                            } catch {
                              onNotify("تعذّر الاتصال بخدمة استخراج الحواف.", true);
                            }
                          }}
                          className="text-[10px] text-accent hover:underline cursor-pointer shrink-0"
                        >
                          استخراج حواف مجاني (Sobel)
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          ["establishing", "تأسيسية", env.referenceAngles?.establishing],
                          ["reverse", "عكسية", env.referenceAngles?.reverse],
                          ["depth", "تفصيل RGB (ليس عمقًا)", env.referenceAngles?.detail || env.referenceAngles?.depth],
                          ["edgeMap", "حواف معمارية (Edge)", env.referenceAngles?.edgeMapUrl],
                        ] as const
                      ).map(([key, label, url]) =>
                        url ? (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              setZoomSheet({ url, title: `${env.name} — ${label}` })
                            }
                            className="group text-right border border-line rounded overflow-hidden bg-subtle hover:border-accent cursor-pointer"
                          >
                            <div className="aspect-[16/10] w-full overflow-hidden">
                              <img
                                src={url}
                                alt={`${env.name} ${label}`}
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                              />
                            </div>
                            <span className="block px-2 py-1 text-[10px] font-medium text-ink truncate">
                              {label}
                            </span>
                          </button>
                        ) : null,
                      )}
                    </div>
                  </div>
                )}
                <div className="p-5 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={env.name}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          environments: prev.environments.map((x) =>
                            x.id === env.id ? { ...x, name: e.target.value } : x,
                          ),
                        }))
                      }
                      className="flex-1 font-display text-2xl font-bold text-ink bg-transparent border-b border-transparent focus:border-accent focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-mono-tabular text-muted">{env.versionTag}</span>
                      <button
                        type="button"
                        aria-label="حذف الموقع"
                        onClick={() => {
                          onUpdateProject((prev) => ({
                            ...prev,
                            environments: prev.environments.filter((x) => x.id !== env.id),
                          }));
                          onNotify("حُذف الموقع من موسوعة البيئات.");
                        }}
                        className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 text-xs">
                    <label className="block">
                      <span className="text-muted">الجهات والمداخل</span>
                      <input
                        type="text"
                        value={env.compassLayout}
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateProject((prev) => ({
                            ...prev,
                            environments: prev.environments.map((x) =>
                              x.id === env.id ? { ...x, compassLayout: val } : x,
                            ),
                          }));
                          scheduleEnvPatch(env.id, { compassLayout: val });
                        }}
                        className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                      />
                    </label>
                    <label className="block">
                      <span className="text-muted">المعالم الثابتة (للمجمع الآلي)</span>
                      <textarea
                        rows={2}
                        value={env.landmarks}
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateProject((prev) => ({
                            ...prev,
                            environments: prev.environments.map((x) =>
                              x.id === env.id ? { ...x, landmarks: val } : x,
                            ),
                          }));
                          scheduleEnvPatch(env.id, { landmarks: val });
                        }}
                        className="w-full mt-0.5 px-2.5 py-1.5 font-mono-tabular bg-paper border border-line rounded text-ink"
                      />
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-line">
                      <label className="block">
                        <span className="text-muted">المقدمة القريبة (Foreground)</span>
                        <input
                          type="text"
                          value={env.spatialZones?.foreground || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextZones = {
                              foreground: val,
                              midground: env.spatialZones?.midground || "",
                              background: env.spatialZones?.background || "",
                            };
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id
                                  ? {
                                      ...x,
                                      spatialZones: {
                                        foreground: val,
                                        midground: x.spatialZones?.midground || "",
                                        background: x.spatialZones?.background || "",
                                      },
                                    }
                                  : x,
                              ),
                            }));
                            scheduleEnvPatch(env.id, { spatialZones: nextZones });
                          }}
                          placeholder="أرضية، حافة قريبة..."
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-muted">الوسط والبؤرة (Midground)</span>
                        <input
                          type="text"
                          value={env.spatialZones?.midground || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextZones = {
                              foreground: env.spatialZones?.foreground || "",
                              midground: val,
                              background: env.spatialZones?.background || "",
                            };
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id
                                  ? {
                                      ...x,
                                      spatialZones: {
                                        foreground: x.spatialZones?.foreground || "",
                                        midground: val,
                                        background: x.spatialZones?.background || "",
                                      },
                                    }
                                  : x,
                              ),
                            }));
                            scheduleEnvPatch(env.id, { spatialZones: nextZones });
                          }}
                          placeholder="منطقة المواجهة والأعمدة..."
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-muted">الخلفية والأفق (Background)</span>
                        <input
                          type="text"
                          value={env.spatialZones?.background || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextZones = {
                              foreground: env.spatialZones?.foreground || "",
                              midground: env.spatialZones?.midground || "",
                              background: val,
                            };
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id
                                  ? {
                                      ...x,
                                      spatialZones: {
                                        foreground: x.spatialZones?.foreground || "",
                                        midground: x.spatialZones?.midground || "",
                                        background: val,
                                      },
                                    }
                                  : x,
                              ),
                            }));
                            scheduleEnvPatch(env.id, { spatialZones: nextZones });
                          }}
                          placeholder="المخارج البعيدة، السماء..."
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-muted">مسارات الحركة والمداخل (Movement Paths)</span>
                        <input
                          type="text"
                          value={env.movementPaths || ""}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id ? { ...x, movementPaths: e.target.value } : x,
                              ),
                            }))
                          }
                          placeholder="الممر الرئيسي، المخرج الجانبي، السلالم..."
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-muted">الارتفاع والمقياس (Elevation & Scale)</span>
                        <input
                          type="text"
                          value={env.elevationAndScale || ""}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id ? { ...x, elevationAndScale: e.target.value } : x,
                              ),
                            }))
                          }
                          placeholder="ارتفاع السقف، شرفات، انحدار..."
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-muted">الإضاءة الافتراضية</span>
                        <input
                          type="text"
                          value={env.lightingDefault}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id ? { ...x, lightingDefault: e.target.value } : x,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                      <label className="block">
                        <span className="text-muted">التغيرات الزمنية المسجلة</span>
                        <input
                          type="text"
                          value={env.stateChanges}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id ? { ...x, stateChanges: e.target.value } : x,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2.5 py-1 bg-paper border border-line rounded text-ink"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-muted">حشود ومارة المكان الافتراضية</span>
                        <select
                          value={env.defaultExtras || "none"}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id
                                  ? { ...x, defaultExtras: e.target.value as EnvironmentEntry["defaultExtras"] }
                                  : x,
                              ),
                            }))
                          }
                          className="w-full mt-0.5 px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                        >
                          <option value="none">مكان خالٍ / منعزل (بدون مارة أو حشود)</option>
                          <option value="silhouetted-pedestrians">مارة وعابرون مظللون في الشارع (بدون ملامح مستنسخة)</option>
                          <option value="busy-street-market">سوق نشط وباعة ومتسوقون في الخلفية</option>
                          <option value="patrolling-guards">دوريات حراس بالدروع على المحيط</option>
                          <option value="tavern-guild-patrons">رواد حانة أو نقابة جالسون في الظلال</option>
                          <option value="scholars-alchemists">مساعدو أبحاث وباحثون بين الأجهزة</option>
                          <option value="distant-battle-troops">تشكيلات جنود ورايات بعيدة في الأفق</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-muted">نمط الورقة المرجعية للموقع</span>
                        <select
                          value={env.sheetMode || "multi-angle-sheet"}
                          onChange={(e) => {
                            const nextMode = e.target.value as EnvironmentEntry["sheetMode"];
                            onUpdateProject((prev) => ({
                              ...prev,
                              environments: prev.environments.map((x) =>
                                x.id === env.id
                                  ? {
                                      ...x,
                                      sheetMode: nextMode,
                                      sheetModeReason: "اختيار يدوي من المستخدم",
                                      referenceAngles:
                                        nextMode === "single-establishing"
                                          ? undefined
                                          : x.referenceAngles,
                                    }
                                  : x,
                              ),
                            }));
                          }}
                          className="w-full mt-0.5 px-2.5 py-1.5 bg-paper border border-line rounded text-ink"
                        >
                          <option value="multi-angle-sheet">ورقة متعددة الزوايا (تأسيس + زاوية عكسية + عمق)</option>
                          <option value="single-establishing">لقطة تأسيسية شاملة مفردة (16:9)</option>
                        </select>
                        {env.sheetModeReason && (
                          <span className="block mt-1 text-[11px] text-muted leading-snug">
                            السبب: {env.sheetModeReason}
                          </span>
                        )}
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-muted">الوصف المعماري الإنجليزي للرسم (اختياري — يعزز ثبات الموقع)</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={env.englishDesc || ""}
                        onChange={(e) =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            environments: prev.environments.map((x) =>
                              x.id === env.id ? { ...x, englishDesc: e.target.value } : x,
                            ),
                          }))
                        }
                        placeholder="e.g. Fissured obsidian cavern floor, glowing crimson magma cracks, shattered stone pillars..."
                        className="w-full mt-0.5 px-2.5 py-1 font-mono-tabular bg-paper border border-line rounded text-ink"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
                    <button
                      type="button"
                      disabled={enrichingEnvId !== null}
                      onClick={() => void handleEnrichEnvironments([env], env.id, envRefreshOverwrite)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong bg-paper text-ink rounded hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {enrichingEnvId === env.id || enrichingEnvId === "all" ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3 text-accent" />
                      )}
                      <span>{envRefreshOverwrite ? "تحديث شامل للحقول" : "إثراء مكاني ذكي"}</span>
                    </button>
                    {env.referenceUrl &&
                      (env.sheetMode || "multi-angle-sheet") === "multi-angle-sheet" && (
                        <button
                          type="button"
                          disabled={splittingEnvId !== null || generatingEnvId !== null}
                          onClick={() => void handleSplitEnvAngles(env)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong bg-paper text-ink rounded hover:bg-subtle disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {splittingEnvId === env.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3 text-accent" />
                          )}
                          <span>
                            {env.referenceAngles?.establishing
                              ? "إعادة تقسيم الزوايا"
                              : "تقسيم الورقة إلى 3 زوايا"}
                          </span>
                        </button>
                      )}
                    <button
                      type="button"
                      disabled={generatingEnvId !== null}
                      onClick={() => void handleGenerateEnvImage(env)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-accent text-white dark:text-slate-950 rounded hover:bg-accent-hover disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {generatingEnvId === env.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>
                        {env.referenceUrl
                          ? "إعادة توليد ورقة الموقع"
                          : (env.sheetMode || "multi-angle-sheet") === "multi-angle-sheet"
                            ? "توليد ورقة متعددة الزوايا"
                            : "توليد صورة الموقع"}
                      </span>
                    </button>
                    <label className="inline-block text-xs font-medium text-accent hover:underline cursor-pointer">
                      رفع صورة مرجعية للموقع
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadEnvImage(env.id, file);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* 4b. PROPS & SCREEN COMPOSITOR BIBLE */}
      {subTab === "props" && (
        <PropsBiblePanel
          project={project}
          onUpdateProject={onUpdateProject}
          onNotify={onNotify}
        />
      )}

      {/* 5. SHOT & MOTION BIBLE */}
      {subTab === "motion" && (
        <div className="space-y-6">
          <div className="bg-sheet border border-line rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">
                مكتبة تفاصيل الحركة والكاميرا وتشابك اللوحات
              </h2>
              <p className="text-xs text-muted leading-relaxed max-w-2xl">
                تربط هذه المكتبة كل نوع لقطة بميكانيكا حركة الجسد والعدسة ومحور الـ 180° وتشابك الحالة مع اللوحة السابقة واللاحقة تلقائيًا عند الرسم.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                let added = 0;
                let enriched = 0;
                onUpdateProject((prev) => {
                  const next = [...prev.motionRules];
                  for (const preset of STUDIO_MOTION_CHOREOGRAPHY_PACK) {
                    const existingIdx = next.findIndex(
                      (r) => r.framingCode.toUpperCase() === preset.framingCode.toUpperCase(),
                    );
                    if (existingIdx >= 0) {
                      if (!next[existingIdx].bodyMechanics || !next[existingIdx].lensAndDepth) {
                        next[existingIdx] = {
                          ...next[existingIdx],
                          bodyMechanics: next[existingIdx].bodyMechanics || preset.bodyMechanics,
                          lensAndDepth: next[existingIdx].lensAndDepth || preset.lensAndDepth,
                          continuityRule: next[existingIdx].continuityRule || preset.continuityRule,
                        };
                        enriched += 1;
                      }
                    } else {
                      next.push({
                        id: `mot-pack-${preset.framingCode}-${Date.now()}`,
                        ...preset,
                      });
                      added += 1;
                    }
                  }
                  return {
                    ...prev,
                    motionRules: next,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  };
                });
                onNotify(
                  added > 0 || enriched > 0
                    ? `تم تحديث مكتبة الحركة: +${added} قواعد جديدة، وترقية ${enriched} قواعد بميكانيكا الجسد والتشابك.`
                    : "مكتبة قواعد الحركة والتشابك مكتملة بالفعل.",
                );
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>تعبئة حزمة قواعد الحركة والتشابك (٨ قواعد)</span>
            </button>
          </div>

          <form
            onSubmit={handleAddMotionRule}
            className="bg-sheet border border-line rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">نوع اللقطة</label>
              <input
                type="text"
                value={newShotName}
                onChange={(e) => setNewShotName(e.target.value)}
                placeholder="لقطة قريبة"
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-muted mb-1">الرمز</label>
              <input
                type="text"
                value={newFramingCode}
                onChange={(e) => setNewFramingCode(e.target.value)}
                placeholder="CU"
                className="w-full px-2.5 py-2 text-xs font-mono-tabular bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">زاوية الكاميرا</label>
              <input
                type="text"
                value={newCameraAngle}
                onChange={(e) => setNewCameraAngle(e.target.value)}
                placeholder="زاوية منخفضة"
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">الاستخدام السردي</label>
              <input
                type="text"
                value={newNarrativeUse}
                onChange={(e) => setNewNarrativeUse(e.target.value)}
                placeholder="إبراز التوتر أو رد الفعل..."
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">قاعدة المحور</label>
              <input
                type="text"
                value={newAxisRule}
                onChange={(e) => setNewAxisRule(e.target.value)}
                placeholder="محور 180° ثابت"
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full px-3 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
              >
                إضافة قاعدة
              </button>
            </div>
          </form>

          <div className="bg-sheet border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-3 px-4 font-medium">نوع اللقطة</th>
                  <th className="py-3 px-4 font-medium">الرمز</th>
                  <th className="py-3 px-4 font-medium">الزاوية والعدسة</th>
                  <th className="py-3 px-4 font-medium">الاستخدام وميكانيكا الحركة</th>
                  <th className="py-3 px-4 font-medium">المحور والتشابك باللوحات</th>
                  <th className="py-3 px-4 font-medium text-left">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {project.motionRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-subtle/50 align-top">
                    <td className="py-3.5 px-4 font-semibold text-ink whitespace-nowrap">{rule.shotName}</td>
                    <td className="py-3.5 px-4 font-mono-tabular text-accent whitespace-nowrap">{rule.framingCode}</td>
                    <td className="py-3.5 px-4 text-ink space-y-1">
                      <p>{rule.cameraAngle}</p>
                      {rule.lensAndDepth && (
                        <p className="text-[11px] font-mono-tabular text-muted" dir="ltr">
                          {rule.lensAndDepth}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-muted leading-relaxed space-y-1">
                      <p>{rule.narrativeUse}</p>
                      {rule.bodyMechanics && (
                        <p className="text-[11px] font-mono-tabular text-ink/85" dir="ltr">
                          {rule.bodyMechanics}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-ink leading-relaxed space-y-1">
                      <p>{rule.axisRule}</p>
                      {rule.continuityRule && (
                        <p className="text-[11px] font-mono-tabular text-accent" dir="ltr">
                          {rule.continuityRule}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-left whitespace-nowrap">
                      <button
                        type="button"
                        aria-label="حذف القاعدة"
                        onClick={() =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            motionRules: prev.motionRules.filter((r) => r.id !== rule.id),
                          }))
                        }
                        className="p-1.5 text-muted hover:text-red-700 dark:hover:text-red-400 rounded hover:bg-subtle cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {zoomSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setZoomSheet(null)}
        >
          <div
            className="max-w-5xl w-full bg-sheet border border-line rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-line">
              <p className="text-sm font-semibold text-ink">{zoomSheet.title}</p>
              <button
                type="button"
                onClick={() => setZoomSheet(null)}
                className="p-1 text-muted hover:text-ink rounded hover:bg-subtle cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 p-3 flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={zoomSheet.url}
                alt={zoomSheet.title}
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
