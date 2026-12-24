import { Check, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AutomationView } from "./components/AutomationView";
import { BibleView } from "./components/BibleView";
import { ExportModal } from "./components/ExportModal";
import { Header } from "./components/Header";
import { KnowledgeEconomicsView } from "./components/KnowledgeEconomicsView";
import { OverviewView } from "./components/OverviewView";
import { ProviderSelectorModal } from "./components/ProviderSelectorModal";
import { ReaderView } from "./components/ReaderView";
import { WorkspaceView } from "./components/WorkspaceView";
import { createBlankProject, createSeedProject } from "./data/seedProject";
import {
  buildBibleSyncRunLog,
  extractBibleLocallyFromProject,
  mergeExtractedBible,
  syncProjectBible,
} from "./lib/bibleExtractor";
import { sanitizeMissingAssetLinks } from "./lib/bibleContext";
import { sanitizeAndUpgradeKnowledgeLibrary } from "./lib/knowledgeRag";
import { mergeProjectRecords, reconcileReloadProjects } from "./lib/projectMerge";
import {
  buildKeepaliveEntityPatches,
  computeCriticalAssetsSignature,
  drainOutboxDeltas,
  stripProjectsForLightLocalCache,
  subscribeServerRevision,
  syncProjectDeltas,
} from "./lib/storeSync";
import type { ModelRun, StudioProject, StudioTab } from "./types/studio";

const STORAGE_KEY = "sifr-studio-projects-v1";
const STORAGE_META_KEY = "sifr-studio-sync-meta-v1";
const ACTIVE_PROJECT_KEY = "sifr-studio-active-project-id";
const THEME_KEY = "sifr-studio-theme";
const UI_MODE_KEY = "sifr-studio-ui-mode";

interface LocalSyncMeta {
  dirty: boolean;
  lastMutatedAt: number;
  lastSavedAt: number;
  knownServerRevision: number;
}

function readSyncMeta(): LocalSyncMeta {
  try {
    const raw = localStorage.getItem(STORAGE_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalSyncMeta>;
      return {
        dirty: Boolean(parsed.dirty),
        lastMutatedAt: Number(parsed.lastMutatedAt || 0),
        lastSavedAt: Number(parsed.lastSavedAt || 0),
        knownServerRevision: Number(parsed.knownServerRevision || 0),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { dirty: false, lastMutatedAt: 0, lastSavedAt: 0, knownServerRevision: 0 };
}

function writeSyncMeta(patch: Partial<LocalSyncMeta>): void {
  try {
    const prev = readSyncMeta();
    localStorage.setItem(STORAGE_META_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore storage errors
  }
}

function upgradeLegacySeedProjects(list: StudioProject[]): StudioProject[] {
  const freshSeed = createSeedProject();
  const freshCh1 = freshSeed.chapters[0];
  return list.map((p) => {
    const cleanKnowledge = Array.isArray(p.knowledgeLibrary)
      ? sanitizeAndUpgradeKnowledgeLibrary(p.knowledgeLibrary)
      : freshSeed.knowledgeLibrary;

    if (p.id !== "proj-ash-observatory" || !freshCh1) {
      return { ...p, knowledgeLibrary: cleanKnowledge };
    }
    const ch1 = p.chapters.find((c) => c.id === "ch-1" || c.number === 1);
    if (!ch1) {
      return { ...p, knowledgeLibrary: cleanKnowledge };
    }

    // Only upgrade truly old pre-v7 seed projects; never overwrite user-customized covers or character portraits
    const needsAnimeV7Upgrade =
      p.styleProfile?.id !== "style-korean-anime-manhwa-v7" ||
      ch1.standardSize === "webtoon-800x1280";

    if (!needsAnimeV7Upgrade) {
      return { ...p, knowledgeLibrary: cleanKnowledge };
    }

    return {
      ...p,
      format: freshSeed.format,
      styleProfile: freshSeed.styleProfile,
      discovery: freshSeed.discovery,
      synopsis: freshSeed.synopsis,
      outline: freshSeed.outline,
      worldFacts: freshSeed.worldFacts,
      characters: freshSeed.characters,
      outfits: freshSeed.outfits,
      environments: freshSeed.environments,
      motionRules: freshSeed.motionRules,
      knowledgeLibrary: freshSeed.knowledgeLibrary,
      chapters: freshSeed.chapters,
      selectedTextProviderId: p.selectedTextProviderId || freshSeed.selectedTextProviderId,
      selectedTextModel: p.selectedTextModel || freshSeed.selectedTextModel,
      selectedImageProviderId: p.selectedImageProviderId || freshSeed.selectedImageProviderId,
      selectedImageModel: p.selectedImageModel || freshSeed.selectedImageModel,
      updatedAt: freshSeed.updatedAt,
    };
  });
}

function loadInitialProjects(): StudioProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return upgradeLegacySeedProjects(parsed);
      }
    }
  } catch {
    // Fallback to clean seed project
  }
  return [createSeedProject()];
}

export default function App() {
  const [projects, setProjects] = useState<StudioProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const initialList = loadInitialProjects();
    try {
      const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
      if (savedId && initialList.some((p) => p.id === savedId)) {
        return savedId;
      }
    } catch {
      // ignore storage errors
    }
    return initialList[0].id;
  });
  const [activeTab, setActiveTab] = useState<StudioTab>("overview");
  const [showExport, setShowExport] = useState(false);
  const [showProviders, setShowProviders] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });
  const [uiMode, setUiMode] = useState<"quick" | "advanced">(() => {
    try {
      return localStorage.getItem(UI_MODE_KEY) === "advanced" ? "advanced" : "quick";
    } catch {
      return "quick";
    }
  });
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(UI_MODE_KEY, uiMode);
    } catch {
      // ignore storage errors
    }
  }, [uiMode]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      if (activeProjectId) {
        localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId);
      }
    } catch {
      // ignore storage errors
    }
  }, [activeProjectId]);

  const initialMeta = readSyncMeta();
  const latestProjectsRef = useRef(projects);
  const lastSyncedProjectsRef = useRef<StudioProject[]>(projects);
  const pendingSaveRef = useRef(initialMeta.dirty);
  const dirtyRef = useRef(initialMeta.dirty);
  const skipNextSaveRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const saveQueuedRef = useRef(false);
  const serverRevisionRef = useRef(initialMeta.knownServerRevision);
  const lastCriticalSigRef = useRef("");

  useEffect(() => {
    return subscribeServerRevision((rev) => {
      if (rev > serverRevisionRef.current) {
        serverRevisionRef.current = rev;
        writeSyncMeta({ knownServerRevision: rev });
      }
    });
  }, []);

  const flushProjectsToServer = async (explicitSnapshot?: StudioProject[]) => {
    if (explicitSnapshot) {
      latestProjectsRef.current = explicitSnapshot;
    }
    if (saveInFlightRef.current) {
      saveQueuedRef.current = true;
      pendingSaveRef.current = true;
      return;
    }
    saveInFlightRef.current = true;
    try {
      do {
        saveQueuedRef.current = false;
        pendingSaveRef.current = false;
        const snapshot = latestProjectsRef.current;
        const res = await fetch("/api/projects", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projects: snapshot,
            baseRevision: serverRevisionRef.current,
          }),
        });
        if (!res.ok) {
          pendingSaveRef.current = true;
          dirtyRef.current = true;
          writeSyncMeta({ dirty: true });
          setToast({
            msg: `تعذّر حفظ التغييرات على الخادم (رمز ${res.status}) — التعديلات محفوظة مؤقتًا في المتصفح.`,
            isError: true,
          });
          break;
        }
        const json = (await res.json().catch(() => null)) as {
          revision?: number;
          mergedFromServer?: boolean;
        } | null;
        if (typeof json?.revision === "number") {
          const nextRev = Math.max(serverRevisionRef.current, json.revision);
          serverRevisionRef.current = nextRev;
          writeSyncMeta({ knownServerRevision: nextRev });
        }
        if (!saveQueuedRef.current) {
          lastSyncedProjectsRef.current = snapshot;
          dirtyRef.current = false;
          writeSyncMeta({ dirty: false, lastSavedAt: Date.now() });
        }
        if (json?.mergedFromServer && !saveQueuedRef.current) {
          void refreshProjectsFromServer();
        }
      } while (saveQueuedRef.current);
    } catch {
      pendingSaveRef.current = true;
      dirtyRef.current = true;
      writeSyncMeta({ dirty: true });
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const refreshProjectsFromServer = async () => {
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) return;
      const json = (await res.json()) as { projects?: StudioProject[]; revision?: number };
      if (typeof json.revision === "number") {
        serverRevisionRef.current = Math.max(serverRevisionRef.current, json.revision);
        writeSyncMeta({ knownServerRevision: serverRevisionRef.current });
      }
      if (Array.isArray(json.projects) && json.projects.length > 0) {
        const upgraded = upgradeLegacySeedProjects(json.projects);
        const currentById = new Map(latestProjectsRef.current.map((p) => [p.id, p]));
        // Merge safely so any concurrent client edit made during the fetch is never lost
        const merged = upgraded.map((sp) => {
          const lp = currentById.get(sp.id);
          if (!lp || (!dirtyRef.current && !saveQueuedRef.current)) return sp;
          return mergeProjectRecords(lp, sp, { includeMissingEntitiesFromOther: true }).project;
        });
        lastCriticalSigRef.current = computeCriticalAssetsSignature(merged);
        if (!dirtyRef.current && !saveQueuedRef.current) {
          lastSyncedProjectsRef.current = merged;
        }
        skipNextSaveRef.current = true;
        setProjects(merged);
      }
    } catch {
      // ignore transient error
    }
  };

  // Hydrate from server JSON store if present & reconcile with localStorage safely on F5/restart
  const [serverHydrated, setServerHydrated] = useState(false);
  useEffect(() => {
    let active = true;
    const syncMetaOnBoot = readSyncMeta();
    const hasExistingLocalStorage = (() => {
      try {
        return Boolean(localStorage.getItem(STORAGE_KEY));
      } catch {
        return false;
      }
    })();

    Promise.all([
      fetch("/api/projects").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/providers").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/studio/check-assets").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([projJson, provJson, assetsJson]) => {
        if (!active) return;
        const providersList = Array.isArray(provJson?.providers)
          ? (provJson.providers as { id: string; configured: boolean }[])
          : [];
        const availableAssetSet = Array.isArray(assetsJson?.existing)
          ? new Set<string>(assetsJson.existing as string[])
          : undefined;
        const sanitizeList = (list: StudioProject[]): { cleaned: StudioProject[]; totalCleared: number } => {
          let totalCleared = 0;
          const cleaned = list.map((p) => {
            const res = sanitizeMissingAssetLinks(p, availableAssetSet);
            totalCleared += res.clearedCount;
            return res.project;
          });
          return { cleaned, totalCleared };
        };

        const comfyConfigured = Boolean(providersList.find((p) => p.id === "comfyui")?.configured);
        const cfImgConfigured = Boolean(
          providersList.find((p) => p.id === "cloudflare-ai")?.configured,
        );
        const pollImgConfigured = Boolean(
          providersList.find((p) => p.id === "pollinations-free")?.configured,
        );
        const geminiImgConfigured = Boolean(
          providersList.find((p) => p.id === "gemini-image")?.configured,
        );

        const fallbackCloudImg = cfImgConfigured
          ? { id: "cloudflare-ai", model: "@cf/black-forest-labs/flux-2-klein-4b" }
          : pollImgConfigured
            ? { id: "pollinations-free", model: "flux" }
            : geminiImgConfigured
              ? { id: "gemini-image", model: "gemini-3.1-flash-lite-image" }
              : null;

        const applyCloudDefault = (list: StudioProject[]): StudioProject[] => {
          if (comfyConfigured || !fallbackCloudImg) return list;
          return list.map((p) => {
            const isLegacyComfyDefault =
              !p.selectedImageProviderId || p.selectedImageProviderId === "comfyui";
            if (!isLegacyComfyDefault) return p;
            return {
              ...p,
              selectedImageProviderId: fallbackCloudImg.id,
              selectedImageModel: fallbackCloudImg.model,
            };
          });
        };

        const rawServerList =
          projJson?.projects && Array.isArray(projJson.projects) && projJson.projects.length > 0
            ? applyCloudDefault(upgradeLegacySeedProjects(projJson.projects))
            : null;
        const serverRev = typeof projJson?.revision === "number" ? projJson.revision : 0;

        if (rawServerList && !hasExistingLocalStorage) {
          // Fresh browser with no localStorage: hydrate directly from server
          serverRevisionRef.current = serverRev;
          writeSyncMeta({ dirty: false, knownServerRevision: serverRev });
          const { cleaned, totalCleared } = sanitizeList(rawServerList);
          lastCriticalSigRef.current = computeCriticalAssetsSignature(cleaned);
          lastSyncedProjectsRef.current = cleaned;
          dirtyRef.current = false;
          pendingSaveRef.current = false;
          skipNextSaveRef.current = true;
          setProjects(cleaned);
          setActiveProjectId((prevId) => {
            try {
              const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
              if (savedId && cleaned.some((p) => p.id === savedId)) return savedId;
            } catch {
              // ignore storage errors
            }
            return cleaned.some((p) => p.id === prevId) ? prevId : cleaned[0].id;
          });
          if (totalCleared > 0) {
            setToast({
              msg: `تم إخفاء ${totalCleared} رابط صورة مفقود من المشروع التجريبي وتجهيز البطاقات لإعادة التوليد.`,
            });
          }
          return;
        }

        const localUpgraded = applyCloudDefault(upgradeLegacySeedProjects(latestProjectsRef.current));
        const reconciled = reconcileReloadProjects({
          localProjects: localUpgraded,
          serverProjects: rawServerList,
          localDirty: syncMetaOnBoot.dirty || dirtyRef.current,
          knownServerRevision: syncMetaOnBoot.knownServerRevision,
          serverRevision: serverRev,
        });

        const { cleaned, totalCleared } = sanitizeList(reconciled.projects);
        const effectiveRev = Math.max(serverRev, 0);
        serverRevisionRef.current = effectiveRev;
        lastCriticalSigRef.current = computeCriticalAssetsSignature(cleaned);
        skipNextSaveRef.current = true;
        setProjects(cleaned);
        setActiveProjectId((prevId) => {
          try {
            const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
            if (savedId && cleaned.some((p) => p.id === savedId)) return savedId;
          } catch {
            // ignore storage errors
          }
          return cleaned.some((p) => p.id === prevId) ? prevId : cleaned[0].id;
        });

        if (reconciled.needsServerSync) {
          pendingSaveRef.current = true;
          dirtyRef.current = true;
          writeSyncMeta({ dirty: true, knownServerRevision: effectiveRev });
          void flushProjectsToServer(cleaned);
          if (reconciled.reason === "server-rollback" || reconciled.reason === "local-newer-assets") {
            setToast({
              msg: "تم الحفاظ على أحدث تعديلاتك وصورك من ذاكرة المتصفح ومزامنتها مع الخادم.",
            });
          }
        } else {
          lastSyncedProjectsRef.current = cleaned;
          dirtyRef.current = false;
          pendingSaveRef.current = false;
          writeSyncMeta({ dirty: false, knownServerRevision: effectiveRev });
        }

        if (totalCleared > 0) {
          setToast({
            msg: `تم إخفاء ${totalCleared} رابط صورة مفقود من المشروع التجريبي وتجهيز البطاقات لإعادة التوليد.`,
          });
        }
        // Drain any unsent Outbox deltas from prior offline/failed mutations
        void drainOutboxDeltas();
      })
      .finally(() => {
        if (active) setServerHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    latestProjectsRef.current = projects;
    try {
      // Strip heavy knowledgeLibrary payloads from localStorage (75%-92% smaller)
      const lightCache = stripProjectsForLightLocalCache(projects);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lightCache));
    } catch {
      console.warn("localStorage cache quota reached; relying on server persistence.");
    }
    if (!serverHydrated) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    const nextSig = computeCriticalAssetsSignature(projects);
    const isCriticalChange = nextSig !== lastCriticalSigRef.current;
    lastCriticalSigRef.current = nextSig;
    pendingSaveRef.current = true;
    dirtyRef.current = true;
    writeSyncMeta({ dirty: true, lastMutatedAt: Date.now() });
    if (isCriticalChange) {
      void flushProjectsToServer();
      return;
    }
    const timer = window.setTimeout(() => {
      void flushProjectsToServer();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [projects, serverHydrated]);

  useEffect(() => {
    const flushPending = () => {
      if (!serverHydrated || (!pendingSaveRef.current && !dirtyRef.current)) return;
      const body = JSON.stringify({
        projects: latestProjectsRef.current,
        baseRevision: serverRevisionRef.current,
      });
      if (body.length < 58_000) {
        pendingSaveRef.current = false;
        void fetch("/api/projects", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: true,
        }).catch(() => {});
        return;
      }
      // Payload exceeds 64KB browser keepalive cap: dispatch prioritized deltas via /api/projects/sync-delta (no 12-patch cap!)
      const patches = buildKeepaliveEntityPatches(
        lastSyncedProjectsRef.current,
        latestProjectsRef.current,
      );
      if (patches.length > 0) {
        void syncProjectDeltas(patches, true);
      }
      if (!saveInFlightRef.current) {
        void flushProjectsToServer();
      }
    };
    window.addEventListener("pagehide", flushPending);
    window.addEventListener("beforeunload", flushPending);
    return () => {
      window.removeEventListener("pagehide", flushPending);
      window.removeEventListener("beforeunload", flushPending);
    };
  }, [serverHydrated]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0];

  const notify = (msg: string, isError?: boolean) => {
    setToast({ msg, isError });
  };

  const updateActiveProject = (updater: (prev: StudioProject) => StudioProject) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? updater(p) : p)),
    );
  };

  const addRun = (run: ModelRun) => {
    updateActiveProject((prev) => ({
      ...prev,
      modelRuns: [run, ...prev.modelRuns],
    }));
  };

  const autoSeededBibleIdsRef = useRef<Set<string>>(new Set());
  const [syncingBibleProjectId, setSyncingBibleProjectId] = useState<string | null>(null);

  const autoSeedBibleForProject = async (targetProject: StudioProject) => {
    const projectId = targetProject.id;
    // 1. Instant local seed immediately so Bible is never empty
    const localSeed = extractBibleLocallyFromProject(targetProject);
    const hasLocal =
      localSeed.characters.length > 0 ||
      localSeed.environments.length > 0 ||
      localSeed.worldFacts.length > 0;
    if (hasLocal) {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          return mergeExtractedBible(p, localSeed, 1).project;
        }),
      );
    }

    // 2. Full AI visual & continuity Bible extraction at App level (survives tab switches)
    setSyncingBibleProjectId(projectId);
    const runId = `run-bible-${Date.now()}`;
    try {
      const synced = await syncProjectBible({
        project: targetProject,
        mode: "ai",
        runId,
      });
      const currentSnapshot =
        latestProjectsRef.current.find((p) => p.id === projectId) || targetProject;
      const previewMerge = mergeExtractedBible(currentSnapshot, synced.payload, 1);
      const stats = previewMerge.stats;

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const merged = mergeExtractedBible(p, synced.payload, 1);
          if (synced.source !== "ai") return merged.project;
          const runLog = buildBibleSyncRunLog({
            runId,
            projectTitle: p.title,
            chapterLabel: p.title,
            provider: synced.provider,
            model: synced.model,
            durationMs: synced.durationMs,
            stats: merged.stats,
          });
          return {
            ...merged.project,
            modelRuns: [runLog, ...merged.project.modelRuns],
          };
        }),
      );
      const totalNew =
        stats.addedCharacters +
        stats.addedOutfits +
        stats.addedEnvironments +
        stats.addedFacts;
      if (totalNew > 0 || stats.updatedCharacters > 0) {
        notify(
          `تم استخراج وتحديث موسوعة «${targetProject.title}»: +${stats.addedCharacters} شخصيات، +${stats.addedOutfits} أزياء، +${stats.addedEnvironments} مواقع، +${stats.addedFacts} حقائق.`,
        );
      }
    } catch {
      // Keep local seed if AI provider is unavailable
    } finally {
      setSyncingBibleProjectId((cur) => (cur === projectId ? null : cur));
    }
  };

  useEffect(() => {
    if (activeTab !== "bible" || !activeProject) return;
    const hasStoryContent = Boolean(
      activeProject.synopsis.logline.trim() ||
        activeProject.synopsis.premise.trim() ||
        activeProject.outline.length > 0 ||
        (activeProject.seasonArcs?.length || 0) > 0,
    );
    const needsBible =
      activeProject.characters.length === 0 &&
      activeProject.environments.length === 0;
    if (
      hasStoryContent &&
      needsBible &&
      !autoSeededBibleIdsRef.current.has(activeProject.id) &&
      syncingBibleProjectId !== activeProject.id
    ) {
      autoSeededBibleIdsRef.current.add(activeProject.id);
      void autoSeedBibleForProject(activeProject);
    }
  }, [activeTab, activeProject?.id, activeProject?.characters.length, activeProject?.environments.length]);

  const handleCreateProject = (title: string) => {
    const newProj = createBlankProject(title);
    const nextProjects = [...latestProjectsRef.current, newProj];
    setProjects(nextProjects);
    setActiveProjectId(newProj.id);
    if (serverHydrated) {
      void flushProjectsToServer(nextProjects);
    }
    notify(`تم إنشاء المشروع الجديد «${newProj.title}».`);
  };

  const handleRenameProject = (id: string, nextTitle: string) => {
    const clean = nextTitle.trim();
    if (!clean) return;
    const nextProjects = latestProjectsRef.current.map((p) =>
      p.id === id ? { ...p, title: clean, updatedAt: new Date().toISOString().slice(0, 10) } : p,
    );
    setProjects(nextProjects);
    if (serverHydrated) {
      void flushProjectsToServer(nextProjects);
    }
    notify(`تم تعديل اسم العمل إلى «${clean}».`);
  };

  const handleDeleteProject = (id: string) => {
    if (latestProjectsRef.current.length <= 1) {
      notify("لا يمكن حذف العمل الوحيد في الاستوديو.", true);
      return;
    }
    const target = latestProjectsRef.current.find((p) => p.id === id);
    const nextProjects = latestProjectsRef.current.filter((p) => p.id !== id);
    setProjects(nextProjects);
    if (activeProjectId === id && nextProjects[0]) {
      setActiveProjectId(nextProjects[0].id);
    }
    if (serverHydrated) {
      void flushProjectsToServer(nextProjects);
    }
    notify(`تم حذف العمل «${target?.title || ""}».`);
  };

  const handleImportProject = (imported: StudioProject) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === imported.id);
      return exists
        ? prev.map((p) => (p.id === imported.id ? imported : p))
        : [...prev, imported];
    });
    setActiveProjectId(imported.id);
  };

  const providerLabel = `${activeProject.selectedTextProviderId || "gemini-server"} · ${activeProject.selectedTextModel || "gemini-helium"}`;

  const hasBrief = Boolean(activeProject.synopsis.logline && activeProject.outline.length > 0);
  const hasBible = activeProject.characters.length > 0 && activeProject.environments.length > 0;
  const activeCh = activeProject.chapters[0];
  const hasPanels = (activeCh?.panels.length || 0) > 0;
  const hasRenderedImages = Boolean(activeCh?.panels.some((p) => Boolean(p.imageUrl)));

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-paper text-ink">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenExport={() => setShowExport(true)}
        onOpenProviders={() => setShowProviders(true)}
        activeProviderLabel={providerLabel}
      />

      {/* Compact Quick-Switch Bar: Project Switch + Guided 4-Step Flow */}
      <div className="bg-paper border-b border-line px-4 md:px-8 py-1.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-muted">العمل:</span>
              <select
                aria-label="تبديل المشروع النشط"
                value={activeProject.id}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold bg-sheet border border-line rounded text-ink cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <span aria-hidden="true" className="text-line-strong hidden sm:inline">|</span>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {[
                { tab: "overview" as const, num: "١", label: "الفكرة", done: hasBrief },
                { tab: "bible" as const, num: "٢", label: "الموسوعة", done: hasBible },
                { tab: "workspace" as const, num: "٣", label: "الفصل واللوحات", done: hasPanels },
                { tab: "reader" as const, num: "٤", label: "القارئ", done: hasRenderedImages },
              ].map((step, i) => {
                const current = activeTab === step.tab;
                return (
                  <div key={step.tab} className="flex items-center gap-2 shrink-0">
                    {i > 0 && <span aria-hidden="true" className="text-muted">←</span>}
                    <button
                      type="button"
                      onClick={() => setActiveTab(step.tab)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                        current
                          ? "bg-subtle text-ink font-semibold"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      <span className="tabular-nums">{step.num}.</span>
                      <span>{step.label}</span>
                      {step.done && <Check className="w-3 h-3 text-emerald-600" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="text-xs font-medium text-accent hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            تصدير مجلد Reels / YouTube ←
          </button>
        </div>
      </div>

      <main className="flex-1">
        {activeTab === "overview" && (
          <OverviewView
            projects={projects}
            project={activeProject}
            onSelectProject={setActiveProjectId}
            onCreateProject={handleCreateProject}
            onRenameProject={handleRenameProject}
            onDeleteProject={handleDeleteProject}
            onUpdateProject={updateActiveProject}
            onAddRun={addRun}
            onNavigateTab={(t) => setActiveTab(t)}
            onOpenProviders={() => setShowProviders(true)}
            onOpenExport={() => setShowExport(true)}
            onAutoSeedBible={autoSeedBibleForProject}
            onNotify={notify}
          />
        )}

        {activeTab === "bible" && (
          <BibleView
            project={activeProject}
            onUpdateProject={updateActiveProject}
            onAddRun={addRun}
            isAutoSyncing={syncingBibleProjectId === activeProject.id}
            onNotify={notify}
          />
        )}

        {activeTab === "workspace" && (
          <WorkspaceView
            project={activeProject}
            uiMode={uiMode}
            onChangeUiMode={setUiMode}
            onUpdateProject={updateActiveProject}
            onAddRun={addRun}
            onOpenProviders={() => setShowProviders(true)}
            onOpenAutomation={() => setActiveTab("automation")}
            onOpenReader={() => setActiveTab("reader")}
            onNotify={notify}
          />
        )}

        {activeTab === "automation" && (
          <AutomationView
            projects={projects}
            activeProject={activeProject}
            onSelectProject={setActiveProjectId}
            onCreateProject={handleCreateProject}
            onUpdateProject={updateActiveProject}
            onOpenProviders={() => setShowProviders(true)}
            onRefreshProjectsFromServer={refreshProjectsFromServer}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        )}

        {activeTab === "reader" && <ReaderView project={activeProject} />}

        {activeTab === "library" && (
          <KnowledgeEconomicsView
            project={activeProject}
            onUpdateProject={updateActiveProject}
            onAddRun={addRun}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="border-t border-line bg-sheet/60 mt-10">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-muted">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold text-ink">سِفر</span>
            <span aria-hidden="true">·</span>
            <span>استوديو إنتاج القصص المصورة وضبط الاستمرارية</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-line rounded hover:bg-subtle text-ink cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? "الوضع النهاري" : "الوضع الليلي"}</span>
            </button>
          </div>
        </div>
      </footer>

      {showProviders && (
        <ProviderSelectorModal
          project={activeProject}
          onUpdateProject={updateActiveProject}
          onClose={() => setShowProviders(false)}
          onNotify={notify}
        />
      )}

      {showExport && (
        <ExportModal
          project={activeProject}
          onUpdateProject={updateActiveProject}
          onClose={() => setShowExport(false)}
          onImportProject={handleImportProject}
          onNotify={notify}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-5 z-50 max-w-sm px-4 py-3 text-sm rounded-lg border shadow-lg transition-opacity ${
            toast.isError
              ? "bg-red-50 dark:bg-red-950 border-red-300 dark:border-red-800 text-red-900 dark:text-red-100"
              : "bg-sheet border-line-strong text-ink"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
