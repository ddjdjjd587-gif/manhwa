import type { StudioProject } from "../types/studio";

export interface ProjectLinkGap {
  id: string;
  severity: "high" | "medium" | "low";
  area: "brief" | "bible" | "chapters" | "panels" | "continuity" | "export";
  titleAr: string;
  detailAr: string;
  targetTab: "overview" | "bible" | "workspace" | "automation" | "reader";
}

export interface ProjectLinkReport {
  readinessPercent: number;
  totalPanels: number;
  linkedPanels: number;
  unlinkedPanels: number;
  missingContinuityCount: number;
  missingCharacterRefs: number;
  missingEnvironmentRefs: number;
  gaps: ProjectLinkGap[];
}

export interface AutoRepairResult {
  updatedProject: StudioProject;
  linkedCharactersCount: number;
  linkedOutfitsCount: number;
  linkedEnvironmentsCount: number;
  fixedContinuityCount: number;
  totalFixes: number;
  notesAr: string[];
}

function norm(s: string | undefined | null): string {
  return (s || "").toLowerCase().replace(/[َُِّْـ]/g, "").trim();
}

export function analyzeProjectLinks(project: StudioProject): ProjectLinkReport {
  const gaps: ProjectLinkGap[] = [];

  if (!project.synopsis.logline.trim()) {
    gaps.push({
      id: "missing-logline",
      severity: "high",
      area: "brief",
      titleAr: "الفكرة الأساسية غير مكتملة",
      detailAr: "أضف جملة محورية (Logline) حتى يربط الذكاء الاصطناعي الفصول والموسوعة بدقة.",
      targetTab: "overview",
    });
  }

  const missingCharacterRefs = project.characters.filter((c) => !c.portraitUrl).length;
  const missingEnvironmentRefs = project.environments.filter((e) => !e.referenceUrl).length;

  if (project.characters.length === 0) {
    gaps.push({
      id: "no-characters",
      severity: "high",
      area: "bible",
      titleAr: "لا توجد شخصيات في الموسوعة",
      detailAr: "عرّف الشخصيات الأساسية لضمان ثبات الملامح عند التوليد أو التحويل بين المزودات.",
      targetTab: "bible",
    });
  } else if (missingCharacterRefs > 0) {
    gaps.push({
      id: "missing-char-refs",
      severity: "medium",
      area: "bible",
      titleAr: `${missingCharacterRefs} شخصيات بدون صورة مرجعية`,
      detailAr: "الصور المرجعية تمنع تغيّر الوجوه عند انتقال التوليد من مزود لآخر.",
      targetTab: "bible",
    });
  }

  if (missingEnvironmentRefs > 0) {
    gaps.push({
      id: "missing-env-refs",
      severity: "medium",
      area: "bible",
      titleAr: `${missingEnvironmentRefs} مواقع بدون مرجع بصري`,
      detailAr: "اربط مرجعاً بصرياً لكل موقع رئيسي لتثبيت الإضاءة والمعمار.",
      targetTab: "bible",
    });
  }

  let totalPanels = 0;
  let linkedPanels = 0;
  let unlinkedPanels = 0;
  let missingContinuityCount = 0;
  let emptyChaptersCount = 0;
  let unrenderedPanelsCount = 0;

  for (const ch of project.chapters) {
    if (ch.panels.length === 0) {
      emptyChaptersCount += 1;
      continue;
    }
    const sorted = [...ch.panels].sort((a, b) => a.orderIndex - b.orderIndex);
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      totalPanels += 1;
      if (!p.imageUrl) unrenderedPanelsCount += 1;

      const hasEnv = Boolean(p.environmentId);
      const hasChar = p.characterIds.length > 0;
      if (hasEnv && hasChar) {
        linkedPanels += 1;
      } else {
        unlinkedPanels += 1;
      }

      if (i > 0 && (!p.priorState?.trim() || !p.resultingState?.trim())) {
        missingContinuityCount += 1;
      }
    }
  }

  if (emptyChaptersCount > 0) {
    gaps.push({
      id: "empty-chapters",
      severity: "medium",
      area: "chapters",
      titleAr: `${emptyChaptersCount} فصول بدون لوحات`,
      detailAr: "شغّل التوليد أو التخطيط التلقائي لبناء لوحات الفصول الناقصة.",
      targetTab: "automation",
    });
  }

  if (unlinkedPanels > 0) {
    gaps.push({
      id: "unlinked-panels",
      severity: "high",
      area: "panels",
      titleAr: `${unlinkedPanels} لوحة غير مرتبطة بشخصية أو موقع`,
      detailAr: "شغّل «الربط الذكي» لتحديد الشخصيات والأزياء والمواقع لكل لوحة تلقائياً.",
      targetTab: "automation",
    });
  }

  if (missingContinuityCount > 0) {
    gaps.push({
      id: "missing-continuity",
      severity: "medium",
      area: "continuity",
      titleAr: `${missingContinuityCount} لوحة بدون ربط انتقالي بين المشاهد`,
      detailAr: "نقص الحالة السابقة واللاحقة يسبب قفزات بصرية بين اللوحة والتي تليها.",
      targetTab: "workspace",
    });
  }

  if (unrenderedPanelsCount > 0) {
    gaps.push({
      id: "unrendered-panels",
      severity: "low",
      area: "export",
      titleAr: `${unrenderedPanelsCount} لوحة بانتظار الرسم`,
      detailAr: "اكتمال صور اللوحات يجهّز مجلدات Reels وYouTube النظيفة بدون صور بديلة.",
      targetTab: "workspace",
    });
  }

  // Transparent readiness score based strictly on real structural checks
  let score = 0;
  let maxScore = 0;
  maxScore += 15;
  if (project.synopsis.logline.trim()) score += 15;
  maxScore += 20;
  if (project.characters.length > 0) {
    const ratio = (project.characters.length - missingCharacterRefs) / project.characters.length;
    score += Math.round(10 + ratio * 10);
  }
  maxScore += 15;
  if (project.environments.length > 0) {
    const ratio = (project.environments.length - missingEnvironmentRefs) / project.environments.length;
    score += Math.round(7 + ratio * 8);
  }
  maxScore += 30;
  if (totalPanels > 0) {
    score += Math.round((linkedPanels / totalPanels) * 30);
  }
  maxScore += 20;
  if (totalPanels > 0) {
    const contRatio = Math.max(0, totalPanels - missingContinuityCount) / totalPanels;
    score += Math.round(contRatio * 20);
  }

  return {
    readinessPercent: maxScore > 0 ? Math.min(100, Math.round((score / maxScore) * 100)) : 0,
    totalPanels,
    linkedPanels,
    unlinkedPanels,
    missingContinuityCount,
    missingCharacterRefs,
    missingEnvironmentRefs,
    gaps,
  };
}

/**
 * Deterministically links missing characters, active outfits, environments, and
 * priorState -> resultingState continuity transitions across all chapters and panels.
 * Works instantaneously without requiring an external LLM key (and complements LLM orchestration).
 */
export function autoRepairProjectLinks(project: StudioProject): AutoRepairResult {
  let linkedCharactersCount = 0;
  let linkedOutfitsCount = 0;
  let linkedEnvironmentsCount = 0;
  let fixedContinuityCount = 0;
  const notesAr: string[] = [];

  const defaultEnv = project.environments[0];
  const defaultChar = project.characters[0];

  const nextChapters = project.chapters.map((ch) => {
    const sorted = [...ch.panels].sort((a, b) => a.orderIndex - b.orderIndex);
    const fixedPanels = sorted.map((p, idx) => {
      const textPool = norm(
        [
          p.action,
          p.englishVisualPrompt,
          p.outfitNotes,
          ...p.bubbles.map((b) => `${b.speaker || ""} ${b.text}`),
        ].join(" "),
      );

      // 1. Character linking (matches canonicalName + aliases)
      let nextCharIds = [...p.characterIds];
      if (nextCharIds.length === 0) {
        const matched = project.characters
          .filter((c) => {
            const candidateTokens = [c.canonicalName, ...(c.aliases || [])]
              .map((n) => norm((n || "").split(" ")[0]))
              .filter((t) => t.length >= 2);
            return candidateTokens.some((tok) => textPool.includes(tok));
          })
          .map((c) => c.id);
        if (matched.length > 0) {
          nextCharIds = matched;
          linkedCharactersCount += 1;
        } else if (defaultChar) {
          nextCharIds = [defaultChar.id];
          linkedCharactersCount += 1;
        }
      }

      // 2. Outfit linking (valid outfit matching primary character & chapter number)
      let nextOutfitId = p.outfitId;
      if (!nextOutfitId && nextCharIds.length > 0) {
        const matchingOutfit =
          project.outfits.find(
            (o) =>
              o.characterId === nextCharIds[0] &&
              o.validFromChapter <= ch.number &&
              (o.validToChapter === null || o.validToChapter >= ch.number),
          ) || project.outfits.find((o) => o.characterId === nextCharIds[0]);
        if (matchingOutfit) {
          nextOutfitId = matchingOutfit.id;
          linkedOutfitsCount += 1;
        }
      }

      // 3. Environment linking
      let nextEnvId = p.environmentId;
      if (!nextEnvId || !project.environments.some((e) => e.id === nextEnvId)) {
        const matchedEnv = project.environments.find((e) => {
          const keywords = norm(e.name)
            .split(/\s+/)
            .filter((w) => w.length >= 3);
          return keywords.some((kw) => textPool.includes(kw));
        });
        if (matchedEnv) {
          nextEnvId = matchedEnv.id;
          linkedEnvironmentsCount += 1;
        } else if (defaultEnv) {
          nextEnvId = defaultEnv.id;
          linkedEnvironmentsCount += 1;
        }
      }

      // 4. Continuity chain repair (priorState <- previous panel resultingState)
      let nextPrior = p.priorState?.trim() || "";
      let nextResult = p.resultingState?.trim() || "";
      let changedCont = false;
      if (!nextPrior && idx > 0) {
        const prev = sorted[idx - 1];
        nextPrior =
          prev.resultingState?.trim() ||
          `استكمالاً للوحة ${prev.orderIndex}: ${prev.action.slice(0, 72)}`;
        changedCont = true;
      }
      if (!nextResult) {
        nextResult = `نهاية اللوحة ${p.orderIndex}: ${p.action.slice(0, 84)}`;
        changedCont = true;
      }
      if (changedCont) fixedContinuityCount += 1;

      return {
        ...p,
        characterIds: nextCharIds,
        outfitId: nextOutfitId,
        environmentId: nextEnvId,
        priorState: nextPrior,
        resultingState: nextResult,
      };
    });

    return { ...ch, panels: fixedPanels };
  });

  if (linkedCharactersCount > 0) {
    notesAr.push(`تم ربط الشخصيات في ${linkedCharactersCount} لوحة.`);
  }
  if (linkedOutfitsCount > 0) {
    notesAr.push(`تم توحيد وتثبيت الأزياء في ${linkedOutfitsCount} لوحة.`);
  }
  if (linkedEnvironmentsCount > 0) {
    notesAr.push(`تم تعيين الموقع المرجعي في ${linkedEnvironmentsCount} لوحة.`);
  }
  if (fixedContinuityCount > 0) {
    notesAr.push(`تم ترميم الربط الانتقالي بين الأحداث في ${fixedContinuityCount} لوحة.`);
  }

  const totalFixes =
    linkedCharactersCount + linkedOutfitsCount + linkedEnvironmentsCount + fixedContinuityCount;

  if (totalFixes === 0) {
    notesAr.push("جميع اللوحات والروابط متناسقة بالفعل — لا توجد فجوات ربط.");
  }

  return {
    updatedProject: {
      ...project,
      chapters: nextChapters,
      updatedAt: new Date().toISOString().slice(0, 10),
    },
    linkedCharactersCount,
    linkedOutfitsCount,
    linkedEnvironmentsCount,
    fixedContinuityCount,
    totalFixes,
    notesAr,
  };
}
