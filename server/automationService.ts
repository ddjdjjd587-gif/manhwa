import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  buildCharactersLlmContext,
  buildEnvironmentsLlmContext,
  buildOutfitsLlmContext,
} from "../src/lib/bibleContext";
import {
  extractBibleLocallyFromProject,
  inferEntityType,
  mergeExtractedBible,
  type ExtractedBiblePayload,
} from "../src/lib/bibleExtractor";
import {
  autoBindPanelsToChapterBible,
  compileCharacterSheetPrompt,
  compileEnvironmentSheetPrompt,
  resolveImageAdapter,
} from "../src/lib/chapterAutoBinder";
import { resolveGuardrails } from "../src/lib/contentGuardrails";
import { retrieveApprovedContext } from "../src/lib/knowledgeRag";
import { STUDIO_MOTION_CHOREOGRAPHY_PACK } from "../src/lib/motionLibrary";
import {
  compilePanelPrompt,
  prioritizePanelCharacters,
  resolveChapterSize,
  runLocalContinuityAudit,
} from "../src/lib/promptCompiler";
import type {
  ChapterEntry,
  ContinuityIssue,
  DialogueBubble,
  ModelRun,
  StoryboardPanel,
  StudioProject,
} from "../src/types/studio";

export interface AutoStepState {
  key: "plan" | "draft" | "audit" | "bible" | "storyboard" | "images";
  label: string;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  detail?: string;
}

export interface AutoChapterResult {
  chapterNumber: number;
  title: string;
  status: "pending" | "running" | "done" | "failed" | "cancelled";
  panelsCount: number;
  imagesCount: number;
  issuesCount: number;
  error?: string;
}

export interface AutoPipelineJob {
  jobId: string;
  source: "studio" | "api" | "telegram";
  projectId: string;
  projectTitle: string;
  chapterNumber: number;
  chapterTitle: string;
  totalChapters: number;
  completedChapters: number;
  chapterResults: AutoChapterResult[];
  cancelRequested?: boolean;
  targetPanelCount: number;
  status: "running" | "completed" | "failed" | "cancelled";
  currentStep: string;
  steps: AutoStepState[];
  summary?: string;
  error?: string;
  errors?: string[];
  includeImages?: boolean;
  checkpointPanelIndex?: number;
  startedAt: string;
  finishedAt?: string;
}

export interface DirectImageResult {
  imageUrl: string;
  model: string;
  adapterUsed?: string;
  referenceModeUsed?: string;
  referenceCountUsed?: number;
  identityLockKept?: boolean;
}

export interface AutomationDeps {
  mediaDir: string;
  readProjects: () => StudioProject[];
  writeProjects: (projects: StudioProject[]) => void;
  resolveProviderId: (requested: unknown) => string;
  runStructuredProvider: <T>(
    providerId: string,
    systemInstruction: string,
    userPrompt: string,
    schema: unknown,
    promptVersion: string,
    runId?: string,
    thinkingLevel?: "low" | "medium" | "high",
    modelOverride?: string,
  ) => Promise<{ data: T; provider: string; model: string; durationMs: number; costDisplay: string }>;
  generateImageDirect: (body: Record<string, unknown>) => Promise<DirectImageResult>;
  getPublicAppUrl: () => string;
}

const AUTOMATION_JOBS_FILE = path.join(process.cwd(), "data", "automation-jobs.json");
const jobsMap = new Map<string, AutoPipelineJob>();
const telegramSelectedProjectByChat = new Map<string, string>();

function loadJobsFromDisk() {
  try {
    if (!fs.existsSync(AUTOMATION_JOBS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(AUTOMATION_JOBS_FILE, "utf8"));
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (item && typeof item.jobId === "string") {
          jobsMap.set(item.jobId, item as AutoPipelineJob);
        }
      }
    }
  } catch (err) {
    console.warn("[automation] failed to load saved jobs:", err);
  }
}

function saveJobsToDisk() {
  try {
    fs.mkdirSync(path.dirname(AUTOMATION_JOBS_FILE), { recursive: true });
    const list = Array.from(jobsMap.values())
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 30);
    const tmp = `${AUTOMATION_JOBS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list), "utf8");
    fs.renameSync(tmp, AUTOMATION_JOBS_FILE);
  } catch (err) {
    console.warn("[automation] failed to persist jobs checkpoint:", err);
  }
}

loadJobsFromDisk();

export function listAutomationJobs(): AutoPipelineJob[] {
  return Array.from(jobsMap.values()).sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
}

export function getAutomationJob(jobId: string): AutoPipelineJob | undefined {
  return jobsMap.get(jobId);
}

export function cancelAutomationJob(jobId: string): AutoPipelineJob | undefined {
  const job = jobsMap.get(jobId);
  if (!job) return undefined;
  if (job.status === "running") {
    job.cancelRequested = true;
    job.currentStep = "سيتم الإيقاف فور انتهاء الخطوة الحالية...";
    saveJobsToDisk();
  }
  return job;
}

function recordJob(job: AutoPipelineJob) {
  jobsMap.set(job.jobId, job);
  if (jobsMap.size > 30) {
    const oldest = Array.from(jobsMap.values()).sort((a, b) =>
      a.startedAt.localeCompare(b.startedAt),
    )[0];
    if (oldest) jobsMap.delete(oldest.jobId);
  }
  saveJobsToDisk();
}

export function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseAllowedChatIds(): Set<string> {
  const raw = (process.env.TELEGRAM_ALLOWED_CHAT_IDS || "").trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function formatRagText(snippets: { title: string; licenseName: string; excerptOrNotes?: string; text?: string }[]): string {
  if (!snippets.length) return "";
  return `\n\n[APPROVED KNOWLEDGE REFS]\n${snippets
    .map((s, i) => `${i + 1}) ${s.title} (${s.licenseName}): ${(s.text || s.excerptOrNotes || "").slice(0, 350)}`)
    .join("\n")}`;
}

export interface RunPipelineOptions {
  projectId?: string;
  chapterNumber?: number;
  chapterCount?: number;
  batchMode?: "append-next" | "from-chapter";
  newChapterTitle?: string;
  goalHint?: string;
  targetPanelCount?: number;
  includeAudit?: boolean;
  includeBibleExtract?: boolean;
  includeImages?: boolean;
  source?: "studio" | "api" | "telegram";
}

function updateStoredProject(
  deps: AutomationDeps,
  projectId: string,
  updater: (proj: StudioProject) => StudioProject,
): StudioProject {
  const all = deps.readProjects();
  let updatedProj: StudioProject | null = null;
  const nextAll = all.map((p) => {
    if (p.id !== projectId) return p;
    updatedProj = updater(p);
    return updatedProj;
  });
  if (!updatedProj) {
    throw new Error("المشروع المطلوب غير موجود.");
  }
  deps.writeProjects(nextAll);
  return updatedProj;
}

function makeFreshSteps(
  targetCount: number,
  includeAudit: boolean,
  includeBible: boolean,
  includeImages: boolean,
): AutoStepState[] {
  return [
    { key: "plan", label: `1. خطة الفصل (${targetCount} لوحة)`, status: "running" },
    { key: "draft", label: "2. صياغة المسودة المتسلسلة", status: "pending" },
    {
      key: "audit",
      label: "3. تدقيق الاستمرارية والمحظورات",
      status: includeAudit ? "pending" : "skipped",
    },
    {
      key: "bible",
      label: "4. تحديث الموسوعة والبيئات",
      status: includeBible ? "pending" : "skipped",
    },
    { key: "storyboard", label: `5. تقسيم ${targetCount} لوحة مترابطة`, status: "pending" },
    {
      key: "images",
      label: "6. توليد الصور المرجعية واللوحات",
      status: includeImages ? "pending" : "skipped",
    },
  ];
}

export function createAutomationJobRecord(
  deps: AutomationDeps,
  opts: RunPipelineOptions,
): AutoPipelineJob {
  const projects = deps.readProjects();
  if (projects.length === 0) {
    throw new Error("لا توجد مشاريع محفوظة في الاستوديو.");
  }
  const project =
    (opts.projectId ? projects.find((p) => p.id === opts.projectId) : projects[0]) ||
    projects[0];

  const targetCount = Math.min(23, Math.max(8, Number(opts.targetPanelCount) || 13));
  const chapterCount = Math.min(12, Math.max(1, Number(opts.chapterCount) || 1));
  const maxExisting =
    project.chapters.length > 0
      ? Math.max(...project.chapters.map((c) => c.number))
      : 0;

  let startNum: number;
  if (opts.batchMode === "append-next") {
    startNum = maxExisting + 1;
  } else if (opts.newChapterTitle && !opts.chapterNumber) {
    startNum = maxExisting + 1;
  } else {
    startNum = Math.max(1, Number(opts.chapterNumber) || project.chapters[0]?.number || 1);
  }

  const includeAudit = opts.includeAudit !== false;
  const includeBible = opts.includeBibleExtract !== false;
  const includeImages = Boolean(opts.includeImages);

  const chapterResults: AutoChapterResult[] = [];
  for (let i = 0; i < chapterCount; i++) {
    const chNum = startNum + i;
    const existing = project.chapters.find((c) => c.number === chNum);
    const chTitle =
      i === 0 && (opts.newChapterTitle || "").trim()
        ? (opts.newChapterTitle || "").trim()
        : existing?.title || `الفصل ${chNum}`;
    chapterResults.push({
      chapterNumber: chNum,
      title: chTitle,
      status: i === 0 ? "running" : "pending",
      panelsCount: existing?.panels.length || 0,
      imagesCount: existing?.panels.filter((p) => Boolean(p.imageUrl)).length || 0,
      issuesCount: existing?.continuityIssues.length || 0,
    });
  }

  const job: AutoPipelineJob = {
    jobId: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: opts.source || "studio",
    projectId: project.id,
    projectTitle: project.title,
    chapterNumber: chapterResults[0].chapterNumber,
    chapterTitle: chapterResults[0].title,
    totalChapters: chapterCount,
    completedChapters: 0,
    chapterResults,
    cancelRequested: false,
    targetPanelCount: targetCount,
    status: "running",
    currentStep:
      chapterCount > 1
        ? `الفصل ${chapterResults[0].chapterNumber} (1/${chapterCount}): تجهيز خطة الفصل...`
        : "تجهيز خطة الفصل...",
    steps: makeFreshSteps(targetCount, includeAudit, includeBible, includeImages),
    includeImages,
    errors: [],
    startedAt: new Date().toISOString(),
  };

  recordJob(job);
  return job;
}

export async function executeAutomationJob(
  deps: AutomationDeps,
  job: AutoPipelineJob,
  opts: RunPipelineOptions,
  onProgress?: (j: AutoPipelineJob) => Promise<void> | void,
): Promise<AutoPipelineJob> {
  const includeAudit = opts.includeAudit !== false;
  const includeBible = opts.includeBibleExtract !== false;
  const includeImages = Boolean(opts.includeImages);

  const setStep = async (
    key: AutoStepState["key"],
    status: AutoStepState["status"],
    currentLabel?: string,
    detail?: string,
  ) => {
    const s = job.steps.find((x) => x.key === key);
    if (s) {
      s.status = status;
      if (detail) s.detail = detail;
    }
    if (currentLabel) {
      job.currentStep =
        job.totalChapters > 1
          ? `الفصل ${job.chapterNumber} (${job.completedChapters + 1}/${job.totalChapters}): ${currentLabel}`
          : currentLabel;
    }
    recordJob(job);
    if (onProgress) await onProgress(job);
  };

  try {
    let project = deps
      .readProjects()
      .find((p) => p.id === job.projectId);
    if (!project) throw new Error("لم يتم العثور على المشروع.");

    // Ensure project has studio motion choreography rules
    if (!project.motionRules || project.motionRules.length < 4) {
      const existingCodes = new Set((project.motionRules || []).map((r) => r.framingCode));
      const additions = STUDIO_MOTION_CHOREOGRAPHY_PACK
        .filter((r) => !existingCodes.has(r.framingCode))
        .map((r, idx) => ({ id: `motion-auto-${Date.now()}-${idx}`, ...r }));
      if (additions.length > 0) {
        project = updateStoredProject(deps, project.id, (prev) => ({
          ...prev,
          motionRules: [...(prev.motionRules || []), ...additions],
        }));
      }
    }

    const providerId = deps.resolveProviderId(project.selectedTextProviderId || "gemini-server");
    const textModel = project.selectedTextModel || undefined;
    const guardrails = resolveGuardrails(project);
    const clampedCount = job.targetPanelCount;

    for (let batchIdx = 0; batchIdx < job.chapterResults.length; batchIdx++) {
      if (job.cancelRequested) {
        for (let rem = batchIdx; rem < job.chapterResults.length; rem++) {
          job.chapterResults[rem].status = "cancelled";
        }
        job.status = "cancelled";
        job.finishedAt = new Date().toISOString();
        job.currentStep = `تم الإيقاف بعد إنجاز ${job.completedChapters} من ${job.totalChapters} فصول`;
        job.summary = `أُنجز ${job.completedChapters} من ${job.totalChapters} فصول قبل الإيقاف.`;
        recordJob(job);
        if (onProgress) await onProgress(job);
        return job;
      }

      const chItem = job.chapterResults[batchIdx];
      chItem.status = "running";
      job.chapterNumber = chItem.chapterNumber;
      job.chapterTitle = chItem.title;
      job.steps = makeFreshSteps(clampedCount, includeAudit, includeBible, includeImages);
      recordJob(job);

      project = deps.readProjects().find((p) => p.id === job.projectId) || project;
      // Create chapter if requested / missing
      let chapter = project.chapters.find((c) => c.number === chItem.chapterNumber);
      if (!chapter) {
        const outlineHint = project.outline[chItem.chapterNumber - 1]?.summary || "";
        const chObjective =
          batchIdx === 0 && (opts.goalHint || "").trim()
            ? (opts.goalHint || "").trim()
            : outlineHint || chItem.title;
        const newCh: ChapterEntry = {
          id: `ch-${Date.now()}-${chItem.chapterNumber}`,
          number: chItem.chapterNumber,
          title: chItem.title,
          arcName: chItem.chapterNumber <= 4 ? "القوس الأول" : "القوس الثاني",
          standardSize: project.chapters[0]?.standardSize || "webtoon-long-800x1600",
          status: "planning",
          editedAfterCanon: false,
          plan: {
            version: 1,
            objective: chObjective,
            arcFunction: "تصاعد درامي",
            closingHook: "",
            allowedReveals: [],
            continuityRequirements: [],
            scenes: [],
            approvalStatus: "pending",
            updatedAt: new Date().toISOString(),
          },
          revisions: [],
          activeRevisionId: null,
          panels: [],
          latestSnapshot: null,
          continuityIssues: [],
        };
        project = updateStoredProject(deps, project.id, (prev) => ({
          ...prev,
          chapters: [...prev.chapters, newCh],
        }));
        chapter = project.chapters.find((c) => c.id === newCh.id)!;
      }

      const prevCh = project.chapters.find((c) => c.number === chapter!.number - 1);
      const prevRecap =
        prevCh?.revisions.find((r) => r.id === prevCh.activeRevisionId)?.recapAfter ||
        "هذا أول فصل في القصة.";

      const ragSnippets = retrieveApprovedContext(
        project.knowledgeLibrary,
        `${project.discovery.primaryGenre} ${project.discovery.tone} ${chapter.title} ${chapter.plan.objective}`,
        5,
        "text",
      );
      const ragBlock = formatRagText(ragSnippets);

    // --- STEP 1: PLAN ---
    await setStep("plan", "running", `١/٦ بناء خطة الفصل في ${clampedCount} لوحة...`);
    const idealSceneCount =
      clampedCount <= 13 ? "2 إلى 3 مشاهد مركزة" : clampedCount <= 17 ? "3 إلى 4 مشاهد" : "4 إلى 6 مشاهد";
    const planSchema = {
      type: "object",
      properties: {
        objective: { type: "string" },
        arcFunction: { type: "string" },
        closingHook: { type: "string" },
        allowedReveals: { type: "array", items: { type: "string" } },
        continuityRequirements: { type: "array", items: { type: "string" } },
        scenes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              locationName: { type: "string" },
              timeOfDay: { type: "string" },
              charactersInScene: { type: "array", items: { type: "string" } },
              conflict: { type: "string" },
              outcomeShift: { type: "string" },
              panelBudget: { type: "integer" },
            },
            required: ["title", "locationName", "timeOfDay", "charactersInScene", "conflict", "outcomeShift", "panelBudget"],
          },
        },
      },
      required: ["objective", "arcFunction", "closingHook", "allowedReveals", "continuityRequirements", "scenes"],
    };

    const planRes = await deps.runStructuredProvider<{
      objective?: string;
      arcFunction?: string;
      closingHook?: string;
      allowedReveals?: string[];
      continuityRequirements?: string[];
      scenes?: {
        title: string;
        locationName: string;
        timeOfDay: string;
        charactersInScene: string[];
        conflict: string;
        outcomeShift: string;
        panelBudget?: number;
      }[];
    }>(
      providerId,
      `أنت مخطط فصول مانهوا وويب تون محترف. صمّم خطة الفصل ${chapter.number} لتُرسَم بالضبط في ${clampedCount} لوحة (${idealSceneCount} متسلسلة من الافتتاح إلى الخاتمة المعلقة) بحيث يساوي مجموع panelBudget لجميع المشاهد ${clampedCount}.`,
      `${JSON.stringify(
        {
          projectTitle: project.title,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          targetPanelCount: clampedCount,
          goalHint: (opts.goalHint || "").trim() || chapter.plan.objective,
          prevRecap,
          canonFacts: project.worldFacts.filter((f) => f.status === "locked" || f.status === "approved"),
          characters: buildCharactersLlmContext(project, chapter.number, "plan"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          avoids: project.discovery.avoids,
        },
        null,
        2,
      )}${ragBlock}`,
      planSchema,
      "auto-plan-v6.0",
      undefined,
      "medium",
      textModel,
    );

    const nextPlan = {
      version: chapter.plan.version + 1,
      objective: planRes.data.objective || chapter.plan.objective || chapter.title,
      arcFunction: planRes.data.arcFunction || chapter.plan.arcFunction,
      closingHook: planRes.data.closingHook || chapter.plan.closingHook,
      allowedReveals: Array.isArray(planRes.data.allowedReveals) ? planRes.data.allowedReveals : [],
      continuityRequirements: Array.isArray(planRes.data.continuityRequirements)
        ? planRes.data.continuityRequirements
        : [],
      scenes: Array.isArray(planRes.data.scenes)
        ? planRes.data.scenes.map((s, idx) => ({
            id: `sc-auto-${Date.now()}-${idx}`,
            title: s.title,
            locationName: s.locationName,
            timeOfDay: s.timeOfDay,
            charactersInScene: Array.isArray(s.charactersInScene) ? s.charactersInScene : [],
            conflict: s.conflict,
            outcomeShift: s.outcomeShift,
            panelBudget: typeof s.panelBudget === "number" ? s.panelBudget : undefined,
          }))
        : chapter.plan.scenes,
      approvalStatus: "approved" as const,
      updatedAt: new Date().toISOString(),
    };

    project = updateStoredProject(deps, project.id, (prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapter!.id ? { ...c, plan: nextPlan } : c,
      ),
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    await setStep("plan", "done", undefined, `${nextPlan.scenes.length} مشاهد`);

    // --- STEP 2: DRAFT ---
    await setStep("draft", "running", "٢/٦ كتابة مسودة الفصل المتسلسلة...");
    const draftSchema = {
      type: "object",
      properties: {
        draftText: { type: "string" },
        recapAfterChapter: { type: "string" },
        proposedStateUpdates: {
          type: "array",
          items: {
            type: "object",
            properties: { entity: { type: "string" }, change: { type: "string" } },
            required: ["entity", "change"],
          },
        },
      },
      required: ["draftText", "recapAfterChapter"],
    };

    const draftRes = await deps.runStructuredProvider<{
      draftText?: string;
      recapAfterChapter?: string;
    }>(
      providerId,
      `أنت كاتب سيناريو مانهوا بالعربية. صُغ مسودة الفصل ${chapter.number} مضبوطة الإيقاع لتغطي جميع مشاهد الخطة في ${clampedCount} نبضة/لوحة بصرية مترابطة من الخطاف الافتتاحي إلى نهاية التشويق المعلقة، مع حوارات قصيرة (3–10 كلمات).`,
      `${JSON.stringify(
        {
          projectTitle: project.title,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
          tone: project.discovery.tone,
          targetPanelCount: clampedCount,
          plan: nextPlan,
          prevRecap,
          canonFacts: project.worldFacts.filter((f) => f.status === "locked" || f.status === "approved"),
          characters: buildCharactersLlmContext(project, chapter.number, "draft"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          avoids: project.discovery.avoids,
        },
        null,
        2,
      )}${ragBlock}`,
      draftSchema,
      "auto-draft-v6.0",
      undefined,
      "high",
      textModel,
    );

    const draftText = draftRes.data.draftText || chapter.revisions.find((r) => r.id === chapter!.activeRevisionId)?.text || "";
    const newRevId = `rev-auto-${Date.now()}`;
    project = updateStoredProject(deps, project.id, (prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapter!.id
          ? {
              ...c,
              status: c.status === "canon" ? "canon" : "review",
              activeRevisionId: newRevId,
              revisions: [
                ...c.revisions,
                {
                  id: newRevId,
                  revisionNumber: c.revisions.length + 1,
                  text: draftText,
                  recapAfter: draftRes.data.recapAfterChapter || "",
                  createdAt: new Date().toLocaleString("ar-EG"),
                  sourceLabel: `أتمتة سِفر (${draftRes.model})`,
                  providerRunId: null,
                  approvalStatus: "pending" as const,
                  note: `توليد تلقائي مضبوط على ${clampedCount} لوحة.`,
                },
              ],
            }
          : c,
      ),
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    chapter = project.chapters.find((c) => c.id === chapter!.id)!;
    await setStep("draft", "done", undefined, `${draftText.length} حرف`);

    // --- STEP 3: AUDIT ---
    if (opts.includeAudit !== false) {
      await setStep("audit", "running", "٣/٦ تدقيق الاستمرارية والحقائق والمحظورات...");
      const localIssues = runLocalContinuityAudit(project, chapter, draftText);
      const auditSchema = {
        type: "object",
        properties: {
          summary: { type: "string" },
          issues: {
            type: "array",
            items: {
              type: "object",
              properties: {
                severity: { type: "string" },
                category: { type: "string" },
                excerpt: { type: "string" },
                explanation: { type: "string" },
                suggestion: { type: "string" },
              },
              required: ["severity", "category", "excerpt", "explanation", "suggestion"],
            },
          },
        },
        required: ["summary", "issues"],
      };
      let aiIssues: ContinuityIssue[] = [];
      try {
        const auditRes = await deps.runStructuredProvider<{
          summary?: string;
          issues?: { severity: string; category: string; excerpt: string; explanation: string; suggestion: string }[];
        }>(
          providerId,
          "أنت مدقق استمرارية (Continuity Editor) صارم. قارن النص بالحقائق المقفلة ومعرفة الشخصيات وصلاحية الأزياء والمحظورات. القيمة المسموحة لـ severity: error أو warning أو note.",
          JSON.stringify(
            {
              chapterNumber: chapter.number,
              textToAudit: draftText,
              canonFacts: project.worldFacts.filter((f) => f.status === "locked" || f.status === "approved"),
              characters: buildCharactersLlmContext(project, chapter.number, "audit"),
              outfits: buildOutfitsLlmContext(project, chapter.number),
              environments: buildEnvironmentsLlmContext(project),
              avoids: project.discovery.avoids,
              guardrails,
            },
            null,
            2,
          ),
          auditSchema,
          "auto-audit-v2.0",
          undefined,
          "medium",
          textModel,
        );
        aiIssues = (auditRes.data.issues || []).map((it, i) => ({
          id: `ai-auto-${Date.now()}-${i}`,
          severity: it.severity === "error" || it.severity === "warning" ? it.severity : "note",
          category: it.category || "ملاحظة اتساق",
          excerpt: it.excerpt || "",
          explanation: it.explanation || "",
          suggestion: it.suggestion || "",
          source: "ai" as const,
        }));
      } catch {
        // Keep local issues if AI audit fails gracefully
      }
      const combined = [...localIssues, ...aiIssues];
      project = updateStoredProject(deps, project.id, (prev) => ({
        ...prev,
        chapters: prev.chapters.map((c) =>
          c.id === chapter!.id ? { ...c, continuityIssues: combined } : c,
        ),
      }));
      chapter = project.chapters.find((c) => c.id === chapter!.id)!;
      const errCount = combined.filter((x) => x.severity === "error").length;
      await setStep("audit", "done", undefined, `${combined.length} ملاحظة (${errCount} حرجة)`);
    }

    // --- STEP 4: BIBLE EXTRACT ---
    if (opts.includeBibleExtract !== false) {
      await setStep("bible", "running", "٤/٦ تحديث الموسوعة والبيئات...");
      const bibleSchema = {
        type: "object",
        properties: {
          characters: {
            type: "array",
            items: {
              type: "object",
              properties: {
                canonicalName: { type: "string" },
                role: { type: "string" },
                externalGoal: { type: "string" },
                flaw: { type: "string" },
                voiceNotes: { type: "string" },
                ageLook: { type: "string" },
                build: { type: "string" },
                faceAndEyes: { type: "string" },
                hair: { type: "string" },
                marks: { type: "string" },
                palette: { type: "string" },
                defaultOutfitFrontDesc: { type: "string" },
              },
              required: ["canonicalName", "role", "ageLook", "faceAndEyes", "hair"],
            },
          },
          environments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                compassLayout: { type: "string" },
                landmarks: { type: "string" },
                lightingDefault: { type: "string" },
                spatialZones: {
                  type: "object",
                  properties: {
                    foreground: { type: "string" },
                    midground: { type: "string" },
                    background: { type: "string" },
                  },
                  required: ["foreground", "midground", "background"],
                },
                movementPaths: { type: "string" },
                elevationAndScale: { type: "string" },
                englishDesc: { type: "string" },
              },
              required: ["name", "compassLayout", "landmarks", "spatialZones", "movementPaths", "lightingDefault", "englishDesc"],
            },
          },
          worldFacts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                category: { type: "string" },
                fact: { type: "string" },
                validFromChapter: { type: "integer" },
              },
              required: ["category", "fact", "validFromChapter"],
            },
          },
        },
        required: ["characters", "environments", "worldFacts"],
      };
      let extracted: ExtractedBiblePayload | null = null;
      try {
        const bibleRes = await deps.runStructuredProvider<ExtractedBiblePayload>(
          providerId,
          "استخرج أي شخصيات أو مواقع معمارية (مع englishDesc) أو حقائق جديدة وردت في الفصل ولم تُسجّل بعد في الموسوعة.",
          JSON.stringify(
            {
              projectTitle: project.title,
              chapterNumber: chapter.number,
              chapterPlan: nextPlan,
              draftText: draftText.slice(0, 10000),
              existingCharacters: project.characters.map((c) => c.canonicalName),
              existingEnvironments: project.environments.map((e) => e.name),
            },
            null,
            2,
          ),
          bibleSchema,
          "auto-bible-v2.0",
          undefined,
          "low",
          textModel,
        );
        extracted = bibleRes.data;
      } catch {
        extracted = extractBibleLocallyFromProject(project);
      }
      if (extracted) {
        const merged = mergeExtractedBible(project, extracted, chapter.number);
        project = merged.project;
        deps.writeProjects(
          deps.readProjects().map((p) => (p.id === project!.id ? project! : p)),
        );
        chapter = project.chapters.find((c) => c.id === chapter!.id)!;
        await setStep(
          "bible",
          "done",
          undefined,
          `+${merged.stats.addedCharacters} شخصية · +${merged.stats.addedEnvironments} موقع`,
        );
      } else {
        await setStep("bible", "done", undefined, "محدثة");
      }
    }

    // --- STEP 5: STORYBOARD ---
    await setStep("storyboard", "running", `٥/٦ تقسيم وترابط ${clampedCount} لوحة...`);
    const sbSchema = {
      type: "object",
      properties: {
        panels: {
          type: "array",
          items: {
            type: "object",
            properties: {
              sceneIndex: { type: "integer" },
              shotType: { type: "string" },
              cameraAngle: { type: "string" },
              blockingAxis: { type: "string" },
              action: { type: "string" },
              priorState: { type: "string" },
              resultingState: { type: "string" },
              lighting: { type: "string" },
              colorMood: { type: "string" },
              environmentId: { type: "string" },
              characterIds: { type: "array", items: { type: "string" } },
              outfitId: { type: "string" },
              outfitNotes: { type: "string" },
              exclusions: { type: "string" },
              englishVisualPrompt: { type: "string" },
              bubbles: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kind: { type: "string" },
                    speaker: { type: "string" },
                    text: { type: "string" },
                  },
                  required: ["kind", "speaker", "text"],
                },
              },
            },
            required: [
              "sceneIndex",
              "shotType",
              "cameraAngle",
              "blockingAxis",
              "action",
              "priorState",
              "resultingState",
              "lighting",
              "colorMood",
              "environmentId",
              "characterIds",
              "outfitNotes",
              "exclusions",
              "englishVisualPrompt",
              "bubbles",
            ],
          },
        },
      },
      required: ["panels"],
    };

    const sbRes = await deps.runStructuredProvider<{
      panels?: {
        sceneIndex?: number;
        shotType: string;
        cameraAngle: string;
        blockingAxis: string;
        action: string;
        priorState: string;
        resultingState: string;
        lighting: string;
        colorMood: string;
        environmentId?: string;
        characterIds?: string[];
        outfitId?: string;
        outfitNotes: string;
        exclusions: string;
        englishVisualPrompt: string;
        bubbles?: { kind: string; speaker: string; text: string }[];
      }[];
    }>(
      providerId,
      `أنت مخرج ستوريبورد مانهوا عمودية محترف. قسّم كامل الفصل ${chapter.number} إلى ${clampedCount} لوحة متسلسلة بالضبط (تغطي كل مشاهد الخطة حتى الخاتمة المعلقة):
- اجعل priorState في كل لوحة امتدادًا لـ resultingState السابقة، وثبّت blockingAxis والإضاءة.
- استخدم معرّفات characterIds وenvironmentId الصحيحة، واكتب englishVisualPrompt بإنجليزية مركزة (300–450 حرفًا) مع ميكانيكا جسم متحركة، دون أي كلمات نص أو فقاعات.`,
      JSON.stringify(
        {
          chapterNumber: chapter.number,
          targetPanelCount: clampedCount,
          chapterPlan: nextPlan,
          draftText,
          characters: buildCharactersLlmContext(project, chapter.number, "storyboard"),
          outfits: buildOutfitsLlmContext(project, chapter.number),
          environments: buildEnvironmentsLlmContext(project),
          motionRules: project.motionRules,
          styleProfile: project.styleProfile,
        },
        null,
        2,
      ),
      sbSchema,
      "auto-storyboard-v7.0",
      undefined,
      "high",
      textModel,
    );

    const rawPanels = Array.isArray(sbRes.data.panels)
      ? sbRes.data.panels.slice(0, clampedCount)
      : [];
    const builtPanels: StoryboardPanel[] = rawPanels.map((p, idx) => ({
      id: `pan-auto-${Date.now()}-${idx}`,
      sceneIndex: p.sceneIndex || 1,
      orderIndex: idx + 1,
      shotType: p.shotType || "لقطة متوسطة (MS)",
      cameraAngle: p.cameraAngle || "مستوى العين",
      blockingAxis: p.blockingAxis || "left-to-right",
      action: p.action || "",
      priorState: p.priorState || "",
      resultingState: p.resultingState || "",
      lighting: p.lighting || "",
      colorMood: p.colorMood || "",
      environmentId:
        project!.environments.find((e) => e.id === p.environmentId)?.id ||
        project!.environments[0]?.id ||
        "",
      characterIds: Array.isArray(p.characterIds)
        ? p.characterIds.filter((id) => project!.characters.some((c) => c.id === id))
        : [],
      outfitId: p.outfitId,
      outfitNotes: p.outfitNotes || "",
      exclusions: p.exclusions || "",
      englishVisualPrompt: p.englishVisualPrompt || "",
      imageUrl: null,
      seed: 420000 + idx * 17,
      modelUsed: sbRes.model,
      workflowVersion: "auto-pipeline-v7",
      approvalStatus: "pending",
      bubbles: Array.isArray(p.bubbles)
        ? p.bubbles.slice(0, 2).map((b, bIdx): DialogueBubble => ({
            id: `bub-auto-${Date.now()}-${idx}-${bIdx}`,
            kind:
              b.kind === "thought" || b.kind === "narration" || b.kind === "sfx"
                ? b.kind
                : "speech",
            speaker: b.speaker || "",
            text: b.text || "",
            xPercent: 8 + (bIdx % 2) * 34,
            yPercent: 5 + bIdx * 16,
            widthPercent: 44,
            tail: bIdx % 2 === 0 ? "left" : "right",
            fontSize: "md",
            showSpeaker: b.kind === "speech",
          }))
        : [],
    }));

    const { panels: boundPanels } = autoBindPanelsToChapterBible(
      project,
      chapter.number,
      nextPlan,
      builtPanels,
    );

    const autoRunLog: ModelRun = {
      id: job.jobId,
      stage: "أتمتة الفصل الكامل",
      chapterLabel: `الفصل ${chapter.number}: ${chapter.title}`,
      provider: providerId,
      model: sbRes.model,
      promptVersion: "auto-pipeline-v7.0",
      snapshotId: null,
      branchLabel: job.source,
      status: "completed",
      durationMs: Date.now() - Date.parse(job.startedAt),
      costDisplay: sbRes.costDisplay,
      createdAt: new Date().toLocaleString("ar-EG"),
      note: `توليد وتدقيق وتقسيم ${boundPanels.length} لوحة تلقائيًا.`,
    };

    project = updateStoredProject(deps, project.id, (prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapter!.id ? { ...c, panels: boundPanels } : c,
      ),
      modelRuns: [autoRunLog, ...prev.modelRuns],
      updatedAt: new Date().toISOString().slice(0, 10),
    }));
    chapter = project.chapters.find((c) => c.id === chapter!.id)!;
    await setStep("storyboard", "done", undefined, `${boundPanels.length} لوحة مربوطة`);

    // --- STEP 6: OPTIONAL IMAGE RENDERING ---
    if (opts.includeImages) {
      await setStep("images", "running", "٦/٦ توليد الصور المرجعية ولوحات الفصل...");
      const adapter = resolveImageAdapter(project.selectedImageProviderId);
      const imageModel = project.selectedImageModel || undefined;
      let renderedCount = 0;

      // 6a. Missing character turnaround sheets used in this chapter
      const usedCharIds = new Set(chapter.panels.flatMap((p) => p.characterIds));
      for (const chId of usedCharIds) {
        const char = project.characters.find((c) => c.id === chId);
        if (!char || char.portraitUrl) continue;
        try {
          const sheet = compileCharacterSheetPrompt(project, char, chapter.number);
          const out = await deps.generateImageDirect({
            adapter,
            modelOverride: imageModel,
            prompt: sheet.prompt,
            negativePrompt: sheet.negativePrompt,
            size: sheet.size,
            aspectRatio: sheet.aspectRatio,
            guardrails,
          });
          project = updateStoredProject(deps, project.id, (prev) => ({
            ...prev,
            characters: prev.characters.map((c) =>
              c.id === char.id
                ? { ...c, portraitUrl: out.imageUrl, sheetLayout: sheet.layout }
                : c,
            ),
          }));
          renderedCount++;
        } catch (err) {
          console.error(`[automation] character portrait failed (${char.canonicalName}):`, err);
          job.errors = job.errors || [];
          job.errors.push(`فشل بورتريه «${char.canonicalName}»: ${err instanceof Error ? err.message : "خطأ غير معروف"}`);
        }
      }

      // 6b. Missing environments
      const usedEnvIds = new Set(chapter.panels.map((p) => p.environmentId).filter(Boolean));
      for (const envId of usedEnvIds) {
        const env = project.environments.find((e) => e.id === envId);
        if (!env || env.referenceUrl) continue;
        try {
          const envSheet = compileEnvironmentSheetPrompt(project, env);
          const out = await deps.generateImageDirect({
            adapter,
            modelOverride: imageModel,
            prompt: envSheet.prompt,
            negativePrompt: envSheet.negativePrompt,
            size: envSheet.size,
            aspectRatio: envSheet.aspectRatio,
            guardrails,
          });
          project = updateStoredProject(deps, project.id, (prev) => ({
            ...prev,
            environments: prev.environments.map((e) =>
              e.id === env.id ? { ...e, referenceUrl: out.imageUrl } : e,
            ),
          }));
          renderedCount++;
        } catch (err) {
          console.error(`[automation] environment ref failed (${env.name}):`, err);
          job.errors = job.errors || [];
          job.errors.push(`فشل مرجع البيئة «${env.name}»: ${err instanceof Error ? err.message : "خطأ غير معروف"}`);
        }
      }

      // 6c. Chapter panels sequentially with explicit failure tracking
      let failedPanelsCount = 0;
      const chSizeSpec = resolveChapterSize(chapter.standardSize);
      for (const panel of chapter.panels) {
        const latestCh = project.chapters.find((c) => c.id === chapter!.id) || chapter;
        const compiled = compilePanelPrompt(project, panel, latestCh);
        const panelChars = prioritizePanelCharacters(project, panel, 3);
        const charRefs = panelChars
          .filter((c) => Boolean(c.portraitUrl))
          .map((c) => ({
            name: c.canonicalName,
            url: c.portraitUrl,
            sheetLayout: c.sheetLayout,
            entityType: inferEntityType(c.canonicalName, c.role, c.entityType, c.visualFixed.ageLook),
          }));
        const envObj = project.environments.find((e) => e.id === panel.environmentId);
        const envRef =
          charRefs.length < 4 && envObj?.referenceUrl
            ? { name: envObj.name, url: envObj.referenceUrl }
            : null;
        const prevPanelImg = latestCh.panels
          .filter((p) => p.orderIndex < panel.orderIndex && Boolean(p.imageUrl))
          .sort((a, b) => b.orderIndex - a.orderIndex)[0];
        const styleRef =
          charRefs.length + (envRef ? 1 : 0) < 4 && prevPanelImg?.imageUrl
            ? { name: `اللوحة السابقة #${prevPanelImg.orderIndex}`, url: prevPanelImg.imageUrl }
            : null;
        try {
          const out = await deps.generateImageDirect({
            adapter,
            modelOverride: imageModel,
            prompt: compiled.structuredText,
            compactPrompt: compiled.compactImagePrompt,
            negativePrompt: compiled.negativePrompt,
            size: chSizeSpec.openaiSize,
            seed: panel.seed,
            strictReferenceLock: project.strictReferenceLock ?? true,
            characterReferences: charRefs,
            environmentReference: envRef,
            styleReference: styleRef,
            cameraAngle: panel.cameraAngle,
            shotType: panel.shotType,
            guardrails,
          });
          project = updateStoredProject(deps, project.id, (prev) => ({
            ...prev,
            chapters: prev.chapters.map((c) =>
              c.id === chapter!.id
                ? {
                    ...c,
                    panels: c.panels.map((pan) =>
                      pan.id === panel.id
                        ? {
                            ...pan,
                            imageUrl: out.imageUrl,
                            imageUpdatedAt: new Date().toISOString(),
                            modelUsed: out.model,
                            adapterUsed: out.adapterUsed,
                            referenceModeUsed: out.referenceModeUsed as typeof pan.referenceModeUsed,
                            referenceCountUsed: out.referenceCountUsed ?? 0,
                            identityLockKept: out.identityLockKept,
                          }
                        : pan,
                    ),
                  }
                : c,
            ),
          }));
          renderedCount++;
        } catch (err) {
          failedPanelsCount += 1;
          console.error(`[automation] panel #${panel.orderIndex} failed:`, err);
          job.errors = job.errors || [];
          job.errors.push(`فشل رسم اللوحة #${panel.orderIndex}: ${err instanceof Error ? err.message : "خطأ غير معروف"}`);
        }
      }
      if (failedPanelsCount > 0) {
        await setStep(
          "images",
          renderedCount > 0 ? "done" : "failed",
          `${failedPanelsCount} لوحة فشلت`,
          `${renderedCount} ناجحة · ${failedPanelsCount} فاشلة`,
        );
      } else {
        await setStep("images", "done", undefined, `${renderedCount} صورة مولّدة`);
      }
    }

      // Record per-chapter outcome honestly (never mark done if all panels failed or zero panels exist with errors)
      const latestChState = project.chapters.find((c) => c.id === chapter!.id) || chapter;
      const missingPanelImages = latestChState.panels.filter((p) => !p.imageUrl).length;
      chItem.status =
        job.includeImages && latestChState.panels.length > 0 && missingPanelImages === latestChState.panels.length
          ? "failed"
          : "done";
      chItem.title = latestChState.title;
      chItem.panelsCount = latestChState.panels.length;
      chItem.imagesCount = latestChState.panels.filter((p) => Boolean(p.imageUrl)).length;
      chItem.issuesCount = latestChState.continuityIssues.length;
      job.completedChapters = batchIdx + 1;
      recordJob(job);
      if (onProgress) await onProgress(job);
    }

    const errorCount = job.errors?.length || 0;
    const anyFailedChapter = job.chapterResults.some((r) => r.status === "failed");
    job.status = anyFailedChapter && job.completedChapters === 0 ? "failed" : "completed";
    job.finishedAt = new Date().toISOString();
    job.currentStep =
      errorCount > 0
        ? `اكتملت الدفعة مع ${errorCount} تنبيه/خطأ بحاجة لمراجعة`
        : job.totalChapters > 1
          ? `اكتمل إنتاج ${job.completedChapters} فصول متتالية بنجاح`
          : "اكتمل التشغيل الآلي بنجاح";
    job.summary =
      job.totalChapters > 1
        ? `تم تأليف وتدقيق وتجهيز ${job.completedChapters} فصول لمشروع «${project.title}» (${job.targetPanelCount} لوحة/فصل)${errorCount > 0 ? ` — مع ${errorCount} خطأ مُسجّل.` : "."}`
        : `تم تجهيز وتدقيق الفصل ${job.chapterResults[0]?.chapterNumber || 1} (${job.chapterResults[0]?.title || ""}) في ${job.chapterResults[0]?.panelsCount || job.targetPanelCount} لوحة${errorCount > 0 ? ` — مع ${errorCount} خطأ مُسجّل.` : "."}`;
    recordJob(job);
    if (onProgress) await onProgress(job);
    return job;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "فشل التشغيل التلقائي";
    job.status = "failed";
    job.error = msg;
    job.finishedAt = new Date().toISOString();
    const activeStep = job.steps.find((s) => s.status === "running");
    if (activeStep) {
      activeStep.status = "failed";
      activeStep.detail = msg;
    }
    recordJob(job);
    if (onProgress) await onProgress(job);
    return job;
  }
}

// =========================================================================
// TELEGRAM BOT INTEGRATION (Server-side Bot Token + Secret Token Verified)
// =========================================================================

async function tgApiCall<T = unknown>(
  method: string,
  body?: Record<string, unknown> | FormData,
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN غير مضاف في Settings > Secrets.");
  }
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const resp =
    body instanceof FormData
      ? await fetch(url, { method: "POST", body })
      : await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
  const json = (await resp.json()) as { ok: boolean; result?: T; description?: string };
  if (!resp.ok || !json.ok) {
    throw new Error(json.description || `Telegram API error (${resp.status})`);
  }
  return json;
}

async function sendTelegramText(chatId: number | string, text: string) {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += 3800) {
    chunks.push(text.slice(i, i + 3800));
  }
  for (const part of chunks) {
    await tgApiCall("sendMessage", {
      chat_id: chatId,
      text: part,
    });
  }
}

function resolveMediaFileSafe(mediaDir: string, imageUrl: string | null): string | null {
  if (!imageUrl || !imageUrl.startsWith("/api/media/")) return null;
  const filename = path.basename(imageUrl);
  if (!/^[a-f0-9]{12,64}\.(?:png|jpe?g|webp|gif)$/i.test(filename)) return null;
  const resolved = path.resolve(mediaDir, filename);
  if (!resolved.startsWith(mediaDir + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}

async function sendTelegramPhotoSafe(
  mediaDir: string,
  chatId: number | string,
  imageUrl: string,
  caption: string,
) {
  const localFile = resolveMediaFileSafe(mediaDir, imageUrl);
  if (!localFile) return false;
  const buf = fs.readFileSync(localFile);
  const ext = path.extname(localFile).slice(1).toLowerCase() || "png";
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("caption", caption.slice(0, 1000));
  form.append(
    "photo",
    new Blob([buf], { type: `image/${ext === "jpg" ? "jpeg" : ext}` }),
    path.basename(localFile),
  );
  await tgApiCall("sendPhoto", form);
  return true;
}

export async function getTelegramStatusInfo(publicBaseUrl: string) {
  const tokenSet = Boolean((process.env.TELEGRAM_BOT_TOKEN || "").trim());
  const secretSet = Boolean((process.env.TELEGRAM_WEBHOOK_SECRET || "").trim());
  const allowedIds = parseAllowedChatIds();
  const webhookUrl = publicBaseUrl
    ? `${publicBaseUrl.replace(/\/+$/, "")}/api/telegram/webhook`
    : "";

  if (!tokenSet) {
    return {
      configured: false,
      webhookSecretConfigured: secretSet,
      allowedChatsCount: allowedIds.size,
      webhookUrl,
      bot: null,
      webhookInfo: null,
    };
  }

  try {
    const [me, wh] = await Promise.all([
      tgApiCall<{ id: number; username?: string; first_name?: string }>("getMe"),
      tgApiCall<{ url?: string; pending_update_count?: number; last_error_message?: string }>(
        "getWebhookInfo",
      ),
    ]);
    return {
      configured: true,
      webhookSecretConfigured: secretSet,
      allowedChatsCount: allowedIds.size,
      webhookUrl,
      bot: me.result || null,
      webhookInfo: wh.result || null,
    };
  } catch (err) {
    return {
      configured: true,
      webhookSecretConfigured: secretSet,
      allowedChatsCount: allowedIds.size,
      webhookUrl,
      bot: null,
      webhookInfo: null,
      error: err instanceof Error ? err.message : "تعذر الاتصال بـ Telegram API",
    };
  }
}

export async function registerTelegramWebhook(publicBaseUrl: string) {
  const webhookUrl = `${publicBaseUrl.replace(/\/+$/, "")}/api/telegram/webhook`;
  if (!/^https:\/\//i.test(webhookUrl)) {
    throw new Error("يتطلب تفعيل Webhook رابط HTTPS علنيًا (APP_URL).");
  }
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ["message"],
  };
  if (secret) {
    payload.secret_token = secret;
  }
  await tgApiCall("setWebhook", payload);
  await tgApiCall("setMyCommands", {
    commands: [
      { command: "projects", description: "عرض مشاريع الاستوديو" },
      { command: "use", description: "اختيار مشروع للعمل عليه" },
      { command: "status", description: "حالة الفصل واللوحات والتدقيق" },
      { command: "audit", description: "تدقيق الاستمرارية والمحظورات" },
      { command: "run", description: "تشغيل آلي لفصل (مثال: /run 1 13)" },
      { command: "batch", description: "تشغيل آلي لعدة فصول (مثال: /batch 3 13)" },
      { command: "render", description: "تشغيل آلي + رسم صور اللوحات" },
      { command: "chapter", description: "تأليف فصل جديد كامل تلقائيًا" },
      { command: "panel", description: "عرض صورة لوحة محددة" },
    ],
  });
  return getTelegramStatusInfo(publicBaseUrl);
}

export async function handleTelegramWebhookUpdate(
  deps: AutomationDeps,
  update: {
    message?: {
      chat?: { id?: number | string };
      from?: { id?: number | string; first_name?: string };
      text?: string;
    };
  },
) {
  const msg = update?.message;
  const chatId = msg?.chat?.id;
  const text = (msg?.text || "").trim();
  if (!chatId || !text) return;

  const chatKey = String(chatId);
  const allowedChats = parseAllowedChatIds();
  const secretConfigured = Boolean((process.env.TELEGRAM_WEBHOOK_SECRET || "").trim());

  // Fail-closed access policy: if TELEGRAM_ALLOWED_CHAT_IDS is set, enforce it strictly.
  if (allowedChats.size > 0 && !allowedChats.has(chatKey)) {
    await sendTelegramText(
      chatId,
      `هذا البوت مقيّد بصلاحية المالك فقط.\nمعرّف محادثتك: ${chatKey}`,
    );
    return;
  }

  // If neither allowlist nor webhook secret is set, answer /start & /id safely and block quota-spending runs
  const isAuthorizedByEnv = allowedChats.size > 0 || secretConfigured;
  if (text.startsWith("/start") || text.startsWith("/help") || text.startsWith("/id")) {
    const authHint = !isAuthorizedByEnv
      ? `\n\nتنبيه أمان: أضف معرف محادثتك (${chatKey}) في TELEGRAM_ALLOWED_CHAT_IDS داخل Settings > Secrets قبل تشغيل الأتمتة.`
      : "";
    await sendTelegramText(
      chatId,
      `مرحبًا بك في بوت سِفر الآلي!\nمعرف محادثتك: ${chatKey}\n\nالأوامر:\n• /projects — قائمة المشاريع\n• /use 1 — تحديد المشروع النشط\n• /status — حالة الفصل الحالي\n• /audit 1 — تدقيق الفصل 1\n• /run 1 13 — بناء خطة ومسودة وتدقيق وتقسيم 13 لوحة\n• /render 1 13 — نفس السابق + رسم الصور وإرسال عينات\n• /chapter عنوان الفكرة — إنشاء فصل جديد كامل آليًا\n• /panel 3 1 — إرسال اللوحة 3 من الفصل 1${authHint}`,
    );
    return;
  }

  if (!isAuthorizedByEnv) {
    await sendTelegramText(
      chatId,
      `يرجى إضافة معرف المحادثة (${chatKey}) في TELEGRAM_ALLOWED_CHAT_IDS أو ضبط TELEGRAM_WEBHOOK_SECRET في Settings > Secrets لحماية البوت قبل تشغيل المهام.`,
    );
    return;
  }

  const projects = deps.readProjects();
  if (projects.length === 0) {
    await sendTelegramText(chatId, "لا توجد مشاريع في الاستوديو حاليًا.");
    return;
  }

  const resolveChatProject = (): StudioProject => {
    const chosenId = telegramSelectedProjectByChat.get(chatKey);
    return (chosenId ? projects.find((p) => p.id === chosenId) : projects[0]) || projects[0];
  };

  if (text.startsWith("/projects") || text === "مشاريعي") {
    const activeId = resolveChatProject().id;
    const lines = projects.map((p, i) => {
      const panels = p.chapters.reduce((acc, c) => acc + c.panels.length, 0);
      return `${p.id === activeId ? "✅ " : ""}${i + 1}. ${p.title} (${p.chapters.length} فصول · ${panels} لوحة)`;
    });
    await sendTelegramText(chatId, `مشاريع الاستوديو:\n${lines.join("\n")}\n\nللتبديل: /use رقم`);
    return;
  }

  if (text.startsWith("/use ")) {
    const arg = text.slice(5).trim();
    const numIdx = Number(arg);
    const found =
      Number.isFinite(numIdx) && numIdx >= 1 && numIdx <= projects.length
        ? projects[numIdx - 1]
        : projects.find((p) => p.title.includes(arg) || p.id === arg);
    if (!found) {
      await sendTelegramText(chatId, `لم أجد مشروعًا مطابقًا لـ "${arg}". اكتب /projects لعرض القائمة.`);
      return;
    }
    telegramSelectedProjectByChat.set(chatKey, found.id);
    await sendTelegramText(chatId, `تم تحديد المشروع النشط: «${found.title}».`);
    return;
  }

  const project = resolveChatProject();

  if (text.startsWith("/status")) {
    const chNum = Number(text.split(/\s+/)[1]) || 1;
    const ch = project.chapters.find((c) => c.number === chNum) || project.chapters[0];
    if (!ch) {
      await sendTelegramText(chatId, `المشروع «${project.title}» لا يحتوي فصولًا بعد.`);
      return;
    }
    const rendered = ch.panels.filter((p) => Boolean(p.imageUrl)).length;
    const missingChars = project.characters.filter((c) => !c.portraitUrl).length;
    const missingEnvs = project.environments.filter((e) => !e.referenceUrl).length;
    const issues = runLocalContinuityAudit(
      project,
      ch,
      ch.revisions.find((r) => r.id === ch.activeRevisionId)?.text || ch.plan.objective || "",
    );
    await sendTelegramText(
      chatId,
      `📊 حالة «${project.title}» — الفصل ${ch.number}: ${ch.title}\n• المشاهد في الخطة: ${ch.plan.scenes.length}\n• اللوحات: ${ch.panels.length} (صور جاهزة: ${rendered}/${ch.panels.length})\n• شخصيات ناقصة الصور: ${missingChars} · مواقع ناقصة الصور: ${missingEnvs}\n• ملاحظات التدقيق المحلي: ${issues.length}`,
    );
    return;
  }

  if (text.startsWith("/audit")) {
    const chNum = Number(text.split(/\s+/)[1]) || 1;
    const ch = project.chapters.find((c) => c.number === chNum) || project.chapters[0];
    if (!ch) {
      await sendTelegramText(chatId, "الفصل غير موجود.");
      return;
    }
    const textBody = ch.revisions.find((r) => r.id === ch.activeRevisionId)?.text || ch.plan.objective || "";
    const local = runLocalContinuityAudit(project, ch, textBody);
    const ai = (ch.continuityIssues || []).filter((i) => i.source === "ai");
    const all = [...local, ...ai];
    if (all.length === 0) {
      await sendTelegramText(chatId, `✅ تدقيق الفصل ${ch.number} («${project.title}»): نظيف بدون أي مخالفات أو تسرب معرفة.`);
    } else {
      const sample = all
        .slice(0, 8)
        .map((it, i) => `${i + 1}. [${it.severity}] ${it.category}: ${it.explanation}`)
        .join("\n");
      await sendTelegramText(chatId, `🔎 نتائج تدقيق الفصل ${ch.number} (${all.length} ملاحظة):\n${sample}`);
    }
    return;
  }

  if (text.startsWith("/panel")) {
    const parts = text.split(/\s+/);
    const panNum = Math.max(1, Number(parts[1]) || 1);
    const chNum = Number(parts[2]) || 1;
    const ch = project.chapters.find((c) => c.number === chNum) || project.chapters[0];
    const pan = ch?.panels.find((p) => p.orderIndex === panNum);
    if (!pan) {
      await sendTelegramText(chatId, `اللوحة #${panNum} غير موجودة في الفصل ${chNum}.`);
      return;
    }
    const bubblesSummary = (pan.bubbles || [])
      .map((b) => `${b.speaker ? `${b.speaker}: ` : ""}${b.text}`)
      .join(" | ");
    const caption = `الفصل ${ch!.number} — لوحة #${pan.orderIndex} (${pan.shotType})\n${pan.action}${bubblesSummary ? `\n💬 ${bubblesSummary}` : ""}`;
    if (pan.imageUrl) {
      const sent = await sendTelegramPhotoSafe(deps.mediaDir, chatId, pan.imageUrl, caption);
      if (sent) return;
    }
    await sendTelegramText(chatId, `${caption}\n(لم تُولّد صورة لهذه اللوحة بعد)`);
    return;
  }

  if (text.startsWith("/run") || text.startsWith("/render")) {
    const withImages = text.startsWith("/render");
    const parts = text.split(/\s+/);
    const chNum = Math.max(1, Number(parts[1]) || 1);
    const count = Math.min(23, Math.max(8, Number(parts[2]) || 13));
    const opts: RunPipelineOptions = {
      projectId: project.id,
      chapterNumber: chNum,
      targetPanelCount: count,
      includeAudit: true,
      includeBibleExtract: true,
      includeImages: withImages,
      source: "telegram",
    };
    const job = createAutomationJobRecord(deps, opts);
    await sendTelegramText(
      chatId,
      `⏳ بدأ التشغيل الآلي لمشروع «${project.title}» — الفصل ${chNum} (${count} لوحة${withImages ? " + توليد الصور" : ""})...`,
    );
    void executeAutomationJob(deps, job, opts).then(async (done) => {
      if (done.status === "completed") {
        const appUrl = deps.getPublicAppUrl();
        const latestProj = deps.readProjects().find((p) => p.id === done.projectId);
        const latestCh = latestProj?.chapters.find((c) => c.number === done.chapterNumber);
        const renderedCount = latestCh?.panels.filter((p) => Boolean(p.imageUrl)).length || 0;
        const issueCount = latestCh?.continuityIssues.length || 0;
        await sendTelegramText(
          chatId,
          `✅ ${done.summary}\n• اللوحات المولدة: ${latestCh?.panels.length || 0} (صور جاهزة: ${renderedCount})\n• ملاحظات التدقيق: ${issueCount}${appUrl ? `\n🔗 افتح الاستوديو: ${appUrl}` : ""}`,
        );
        if (withImages && latestCh) {
          const firstImg = latestCh.panels.find((p) => Boolean(p.imageUrl));
          if (firstImg?.imageUrl) {
            await sendTelegramPhotoSafe(
              deps.mediaDir,
              chatId,
              firstImg.imageUrl,
              `معاينة لوحة #${firstImg.orderIndex} من الفصل ${latestCh.number}`,
            );
          }
        }
      } else {
        await sendTelegramText(chatId, `❌ تعذّر إكمال التشغيل الآلي: ${done.error || "خطأ غير معروف"}`);
      }
    });
    return;
  }

  if (text.startsWith("/batch")) {
    const parts = text.split(/\s+/);
    const chCount = Math.min(10, Math.max(1, Number(parts[1]) || 3));
    const panelsPerCh = Math.min(23, Math.max(8, Number(parts[2]) || 13));
    const opts: RunPipelineOptions = {
      projectId: project.id,
      chapterCount: chCount,
      batchMode: "append-next",
      targetPanelCount: panelsPerCh,
      includeAudit: true,
      includeBibleExtract: true,
      includeImages: false,
      source: "telegram",
    };
    const job = createAutomationJobRecord(deps, opts);
    await sendTelegramText(
      chatId,
      `⏳ بدأ إنتاج دفعة من ${chCount} فصول متتالية لمشروع «${project.title}» (${panelsPerCh} لوحة/فصل)...`,
    );
    void executeAutomationJob(deps, job, opts).then(async (done) => {
      if (done.status === "completed") {
        await sendTelegramText(chatId, `✅ ${done.summary}`);
      } else {
        await sendTelegramText(chatId, `❌ تعذّر إكمال الدفعة: ${done.error || "خطأ"}`);
      }
    });
    return;
  }

  if (text.startsWith("/chapter ")) {
    const idea = text.slice(9).trim();
    if (!idea) {
      await sendTelegramText(chatId, "اكتب عنوان أو فكرة الفصل بعد الأمر: /chapter هجوم التنين على البرج");
      return;
    }
    const opts: RunPipelineOptions = {
      projectId: project.id,
      newChapterTitle: idea.slice(0, 70),
      goalHint: idea,
      targetPanelCount: 13,
      includeAudit: true,
      includeBibleExtract: true,
      includeImages: false,
      source: "telegram",
    };
    const job = createAutomationJobRecord(deps, opts);
    await sendTelegramText(
      chatId,
      `⏳ جاري إنشاء الفصل ${job.chapterNumber} («${job.chapterTitle}») في مشروع «${project.title}» من الخطة حتى ١٣ لوحة...`,
    );
    void executeAutomationJob(deps, job, opts).then(async (done) => {
      if (done.status === "completed") {
        await sendTelegramText(chatId, `✅ ${done.summary}`);
      } else {
        await sendTelegramText(chatId, `❌ فشل إنشاء الفصل الآلي: ${done.error || ""}`);
      }
    });
    return;
  }

  await sendTelegramText(
    chatId,
    "الأمر غير معروف. أرسل /help لعرض جميع أوامر التحكم السريع.",
  );
}
