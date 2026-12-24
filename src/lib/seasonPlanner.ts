import type {
  AudienceMarketPlan,
  ChapterPlanBeat,
  ContentGuardrails,
  DiscoveryAnswers,
  SeasonRoadmapItem,
  StoryArc,
} from "../types/studio";

export function recommendMarketSizing(
  discovery: DiscoveryAnswers,
  guardrails?: ContentGuardrails,
  overrides?: { requestedSeasons?: number; requestedSeason1Chapters?: number },
): AudienceMarketPlan {
  const hay = `${discovery.primaryGenre || ""} ${discovery.secondaryGenres || ""} ${discovery.tone || ""} ${discovery.format || ""}`.toLowerCase();

  let defaultSeasons = 2;
  let defaultS1Chapters = 30;
  const chaptersPerArc = 10;
  let hookCadenceChapters = 10;
  let bingeThresholdChapters = 10;
  let retentionLead = "";
  let appealFactors: string[] = [];

  if (/أكشن|قتال|فانتازيا|نظام|action|fantasy|hunter|system|martial/.test(hay)) {
    defaultSeasons = 3;
    defaultS1Chapters = 40;
    hookCadenceChapters = 10;
    bingeThresholdChapters = 10;
    retentionLead =
      "في الويب تون الحركي والفانتازيا يتابع القراء عند وجود تصاعد واضح في القوى والرهانات كل 8–10 فصول،";
    appealFactors = [
      "خطاف افتتاحي سريع في الفصول 1–3 يضع البطل في أزمة ملموسة",
      "مكافأة قرائية أو كشف مهم كل 10 فصول عند ختام كل قوس",
      "ثمن واضح للقوة يوازن الانتصارات ويمنع الملل",
    ];
  } else if (/غموض|تحقيق|تشويق|إثارة|جريمة|نفسي|mystery|thriller|detective|crime/.test(hay)) {
    defaultSeasons = 2;
    defaultS1Chapters = 30;
    hookCadenceChapters = 5;
    bingeThresholdChapters = 8;
    retentionLead =
      "قصص الغموض والتحقيق تفقد الزخم إذا طالت بلا كشوفات؛ لذا يناسبها كشف خيط جديد كل 5 فصول،";
    appealFactors = [
      "زرع دليل ملموس أو شك حقيقي كل 3–5 فصول",
      "استخدام الشخصيات الثانوية والمهمّشة كشهود أو مفاتيح للغز",
      "إغلاق لغز كل قوس مع فتح باب اللغز الأكبر",
    ];
  } else if (/دراما|اجتماعي|عائلي|تاريخي|يومي|مدرسي|رومانسي|drama|social|slice|historical|family/.test(hay)) {
    defaultSeasons = 2;
    defaultS1Chapters = 30;
    hookCadenceChapters = 8;
    bingeThresholdChapters = 8;
    retentionLead =
      "الجمهور في الدراما الإنسانية والاجتماعية يرتبط بتحوّل العلاقات وتطور الشخصيات الثانوية دون تمطيط،";
    appealFactors = [
      "تطوير العلاقات والتحالفات وتغيير موازين القوى البشرية تدريجياً",
      "نتائج عاطفية ومادية ملموسة لكل قرار يتخذه البطل",
      "خاتمة قوس إنسانية تُشبع القارئ وتفتح سؤالاً للمرحلة التالية",
    ];
  } else {
    defaultSeasons = 2;
    defaultS1Chapters = 30;
    hookCadenceChapters = 10;
    bingeThresholdChapters = 10;
    retentionLead =
      "بنية الويب تون المتوازنة تحقق أعلى نسبة إكمال للقراء الجدد دون حشو أو تسريع مخل،";
    appealFactors = [
      "هدف واضح للبطل منذ الفصل الأول حتى العاشر",
      "توازن بين الصراع وتطور الشخصيات الثانوية",
      "جسور انتقال محكمة بين نهاية كل قوس وبداية القوس التالي",
    ];
  }

  // Parse explicit user chapter length hint if provided and no explicit override
  let parsedChapters = overrides?.requestedSeason1Chapters;
  if (!parsedChapters && discovery.lengthPlan) {
    const match = discovery.lengthPlan.match(/\b(1[2-9]|[2-9]\d|1[0-2]\d)\b/);
    if (match) {
      parsedChapters = Number(match[1]);
    }
  }

  const season1Chapters = Math.max(
    10,
    Math.min(100, Number(parsedChapters) || defaultS1Chapters),
  );
  const recommendedSeasons = Math.max(
    1,
    Math.min(6, Number(overrides?.requestedSeasons) || defaultSeasons),
  );

  // Choose clean arc count aligned around ~10 chapters per arc (or 8-12)
  const arcCount = Math.max(1, Math.min(6, Math.round(season1Chapters / chaptersPerArc) || 1));
  const computedPerArc = Math.max(5, Math.round(season1Chapters / arcCount));
  const retentionReason = `${retentionLead} ويُوصى بإطلاق موسم أول من ${season1Chapters} فصلاً (${arcCount} أقواس × ~${computedPerArc} فصول) من أصل ${recommendedSeasons} مواسم مقترحة لبناء قاعدة قراء متماسكة.`;

  const avoidedItems = [
    discovery.avoids?.trim(),
    guardrails?.enabled
      ? [
          guardrails.modestClothing ? "الاحتشام" : "",
          guardrails.noShirkOrOccult ? "منع الشركيات والسحر" : "",
          guardrails.noAlcoholGambling ? "منع الخمور والميسر" : "",
          guardrails.noRomanceIntimacy ? "علاقات نظيفة" : "",
          guardrails.noProfanityOrGore ? "حوار وعنف منضبط" : "",
          guardrails.customForbidden?.trim() || "",
        ]
          .filter(Boolean)
          .join("، ")
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const guardrailComplianceNote = avoidedItems
    ? `جميع المواسم والأقواس مضبوطة ضمن شروطك (${avoidedItems}) مع الحفاظ على التشويق الذي يجذب القرّاء.`
    : "الحبكة مصممة بقيم نظيفة وإيقاع متصاعد يحفظ تشويق القراء واستمراريتهم.";

  const seasonsRoadmap: SeasonRoadmapItem[] = Array.from({ length: recommendedSeasons }, (_, i) => {
    const sNum = i + 1;
    const chCount = sNum === 1 ? season1Chapters : Math.max(20, Math.round(season1Chapters * 0.9));
    if (sNum === 1) {
      return {
        seasonNumber: 1,
        title: "الموسم 1 — التأسيس وكسر التوازن الأول",
        chapterCount: chCount,
        focusSummary: "تقديم العالم والبطل والرهان الشخصي وبناء القاعدة الجماهيرية عبر أقواس متدرجة.",
      };
    }
    if (sNum === 2) {
      return {
        seasonNumber: 2,
        title: "الموسم 2 — اتساع العالم وانقلاب الموازين",
        chapterCount: chCount,
        focusSummary: "تصعيد الصراع مع الخصوم الكبار وكشف الأسرار التي غيّرت مسار الموسم الأول.",
      };
    }
    return {
      seasonNumber: sNum,
      title: `الموسم ${sNum} — المواجهة الكبرى والحسم`,
      chapterCount: chCount,
      focusSummary: "تلاقي جميع الخطوط السردية وحسم السؤال المركزي للقصة بشكل مرضٍ.",
    };
  });

  return {
    recommendedSeasons,
    season1Chapters,
    chaptersPerArc: computedPerArc,
    arcCount,
    hookCadenceChapters,
    bingeThresholdChapters,
    readerRetentionReason: retentionReason,
    genreAppealFactors: appealFactors,
    guardrailComplianceNote,
    seasonsRoadmap,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export function buildChapterBeatsForArc(
  arc: StoryArc,
  genreHint?: string,
): ChapterPlanBeat[] {
  const [rawStart, rawEnd] = arc.chapterRange || [1, 10];
  const startCh = Math.max(1, Math.min(rawStart, rawEnd));
  const endCh = Math.max(startCh, rawEnd);
  const count = endCh - startCh + 1;
  const existingMap = new Map<number, ChapterPlanBeat>();
  for (const ch of arc.chapters || []) {
    existingMap.set(ch.chapterNumber, ch);
  }

  const events = Array.isArray(arc.majorEvents) && arc.majorEvents.length > 0
    ? arc.majorEvents
    : [
        "افتتاح القوس وكسر التوازن القائم",
        "احتكاك أول وتوسع دائرة الشخصيات",
        "تصاعد العقبات وظهور أثر القاعدة الحاكمة",
        "انعطاف أو كشف حاسم يربك الحسابات",
        "ذروة القوس وتحديد الخسائر والمكاسب",
      ];

  const beats: ChapterPlanBeat[] = [];
  for (let offset = 0; offset < count; offset++) {
    const chNum = startCh + offset;
    const prev = existingMap.get(chNum);
    if (prev) {
      beats.push(prev);
      continue;
    }

    const ratio = count <= 1 ? 1 : offset / (count - 1);
    const eventIdx = Math.min(events.length - 1, Math.floor(ratio * events.length));
    const baseEvent = events[eventIdx];
    const isArcStart = offset === 0;
    const isArcEnd = offset === count - 1;
    const isMidpoint = offset === Math.floor(count / 2);

    const roleTag = isArcStart
      ? "بداية القوس"
      : isArcEnd
        ? "ذروة وخاتمة القوس"
        : isMidpoint
          ? "نقطة انعطاف"
          : offset <= Math.floor(count * 0.35)
            ? "تأسيس وتصاعد"
            : "تطوّر وضغط";

    const plotBeat = isArcEnd
      ? `${arc.climaxAndHook || baseEvent}`
      : isArcStart && arc.transitionFromPrev
        ? `${arc.transitionFromPrev} — ثم ينطلق الحدث: ${baseEvent}`
        : `${baseEvent} (${roleTag}${genreHint ? ` في إطار ${genreHint}` : ""}).`;

    const transitionIn = isArcStart
      ? arc.transitionFromPrev || (chNum === 1 ? "خطاف افتتاحي فوري من المشهد الأول" : `استلام مباشر من نهاية الفصل ${chNum - 1}`)
      : `تفاعل مباشر مع نتيجة الفصل ${chNum - 1}`;

    const transitionOut = isArcEnd
      ? arc.transitionToNext || `نهاية معلقة تسلم إلى القوس التالي (فصل ${chNum + 1})`
      : `يمهد لقرار أو مواجهة الفصل ${chNum + 1}`;

    beats.push({
      id: `chbeat-${arc.id}-${chNum}`,
      chapterNumber: chNum,
      title: `فصل ${chNum}: ${roleTag}`,
      plotBeat,
      worldRuleApplied: arc.scientificOrWorldRule,
      transitionIn,
      transitionOut,
      locked: true, // Protected by default so editing earlier chapters does not overwrite future chapters
      editedLocally: false,
    });
  }
  return beats;
}

export function ensureArcsHaveChapterBeats(
  arcs: StoryArc[],
  genreHint?: string,
): StoryArc[] {
  return arcs.map((arc, idx) => {
    const startCh = arc.chapterRange?.[0] || idx * 10 + 1;
    const endCh = arc.chapterRange?.[1] || startCh + 9;
    const normalized: StoryArc = {
      ...arc,
      seasonNumber: arc.seasonNumber || 1,
      chapterRange: [startCh, endCh],
      transitionFromPrev:
        arc.transitionFromPrev ||
        (idx === 0
          ? "انطلاقة الموسم الأول بخطاف مباشر يضع البطل في قلب الحدث."
          : `امتداد طبيعي لنتائج قوس ${arcs[idx - 1]?.name || idx} مع الحفاظ على الخطوط القادمة.`),
      transitionToNext:
        arc.transitionToNext ||
        (idx === arcs.length - 1
          ? "حسم قوس الموسم وإبقاء خيط تشويقي للموسم التالي."
          : `جسر تسليم متدرج يقود إلى بداية القوس ${idx + 2} (فصل ${endCh + 1}).`),
      locked: arc.locked ?? true,
    };
    return {
      ...normalized,
      chapters: buildChapterBeatsForArc(normalized, genreHint),
    };
  });
}

/**
 * Edits a single chapter inside an arc and bridges ONLY its outgoing transition
 * + the immediate next chapter's transitionIn, leaving EVERY upcoming chapter's
 * plotBeat, title, and worldRuleApplied completely untouched.
 */
export function applyIsolatedChapterEditAndReconcile(
  arcs: StoryArc[],
  arcId: string,
  chapterNumber: number,
  patch: Partial<Pick<ChapterPlanBeat, "title" | "plotBeat" | "worldRuleApplied" | "locked">>,
  bridgeOverride?: { editedTransitionOut: string; nextTransitionIn: string },
): StoryArc[] {
  const flatOrder: { arcIdx: number; chIdx: number }[] = [];
  const cloned: StoryArc[] = arcs.map((a, ai) => {
    const ensuredChapters = buildChapterBeatsForArc(a);
    ensuredChapters.forEach((_, ci) => {
      flatOrder.push({ arcIdx: ai, chIdx: ci });
    });
    return { ...a, chapters: ensuredChapters.map((c) => ({ ...c })) };
  });

  const targetArcIdx = cloned.findIndex((a) => a.id === arcId);
  if (targetArcIdx < 0) return cloned;
  const targetArc = cloned[targetArcIdx];
  const targetChIdx = (targetArc.chapters || []).findIndex(
    (c) => c.chapterNumber === chapterNumber,
  );
  if (targetChIdx < 0) return cloned;

  const targetCh = targetArc.chapters![targetChIdx];
  const didPlotChange =
    (patch.plotBeat !== undefined && patch.plotBeat !== targetCh.plotBeat) ||
    (patch.title !== undefined && patch.title !== targetCh.title) ||
    (patch.worldRuleApplied !== undefined && patch.worldRuleApplied !== targetCh.worldRuleApplied);

  targetArc.chapters![targetChIdx] = {
    ...targetCh,
    ...patch,
    editedLocally: didPlotChange ? true : targetCh.editedLocally,
  };

  // Find immediate next chapter in sequence without touching its core plot
  const currentPos = flatOrder.findIndex(
    (pos) => pos.arcIdx === targetArcIdx && pos.chIdx === targetChIdx,
  );
  if (currentPos >= 0 && currentPos + 1 < flatOrder.length) {
    const nextPos = flatOrder[currentPos + 1];
    const nextCh = cloned[nextPos.arcIdx].chapters![nextPos.chIdx];
    const updatedTarget = targetArc.chapters![targetChIdx];

    if (bridgeOverride) {
      updatedTarget.transitionOut = bridgeOverride.editedTransitionOut;
      nextCh.transitionIn = bridgeOverride.nextTransitionIn;
    } else if (didPlotChange) {
      const summaryAnchor = updatedTarget.plotBeat.slice(0, 80).trim();
      const nextGoalAnchor = nextCh.title.replace(/^فصل\s*\d+\s*:\s*/i, "").trim();
      updatedTarget.transitionOut = `جسر انتقال محدّث: يغلق «${summaryAnchor}» ويدفع مباشرة نحو مسار الفصل ${nextCh.chapterNumber} دون المساس بخطته.`;
      nextCh.transitionIn = `يستوعب التعديل الجديد من الفصل ${updatedTarget.chapterNumber} وينتقل بسلاسة إلى خطة «${nextGoalAnchor}» المحفوظة كما هي.`;
    }
  }

  return cloned;
}

/**
 * Edits one arc's rule/events/climax and bridges ONLY the handoff into the next arc,
 * preserving every upcoming arc's events, rule, climax, and chapter beats intact.
 */
export function applyIsolatedArcEditAndReconcile(
  arcs: StoryArc[],
  arcId: string,
  patch: Partial<Pick<StoryArc, "name" | "scientificOrWorldRule" | "majorEvents" | "climaxAndHook" | "locked">>,
  bridgeOverride?: { editedTransitionToNext: string; nextTransitionFromPrev: string },
): StoryArc[] {
  const cloned = arcs.map((a) => ({
    ...a,
    majorEvents: [...a.majorEvents],
    chapters: a.chapters ? a.chapters.map((c) => ({ ...c })) : undefined,
  }));
  const idx = cloned.findIndex((a) => a.id === arcId);
  if (idx < 0) return cloned;

  cloned[idx] = { ...cloned[idx], ...patch };

  if (idx + 1 < cloned.length) {
    const cur = cloned[idx];
    const next = cloned[idx + 1];
    if (bridgeOverride) {
      cur.transitionToNext = bridgeOverride.editedTransitionToNext;
      next.transitionFromPrev = bridgeOverride.nextTransitionFromPrev;
    } else {
      cur.transitionToNext = `تسليم محدّث بعد «${cur.name}» يمهّد بسلاسة لبداية «${next.name}» دون تعديل أحداث القوس القادم.`;
      next.transitionFromPrev = `ربط محلي محدّث يستقبل ختام القوس ${cur.arcNumber} مع الإبقاء التام على خطة القوس ${next.arcNumber} وفصوله.`;
    }
  }
  return cloned;
}
