import type { FusionMetadata, KnowledgeWork, RagCollection, RagDomain } from "../types/studio";
import { isEligibleForRag } from "./knowledgeRag";
import { RAG_DOMAIN_META } from "./megaLegalCorpus";

export function inferFusionCollection(domains: RagDomain[]): Exclude<RagCollection, "series"> {
  if (domains.some((d) => d === "lighting" || d === "style_guide")) return "color_light";
  if (domains.some((d) => d === "combat" || d === "motion")) return "action";
  if (domains.some((d) => d === "page_templates")) return "drawing";
  return "story";
}

export function formatFusionFullText(work: KnowledgeWork): string {
  const meta = work.fusionMeta;
  if (!meta) {
    return [work.title, work.excerptOrNotes || ""].filter(Boolean).join("\n\n").trim();
  }
  return [
    `# ${work.title}`,
    "",
    `التصنيف الهجين: ${meta.domainLabels.join(" × ")}`,
    meta.sourceTitles.length > 0 ? `المصادر المستلهمة: ${meta.sourceTitles.join(" + ")}` : "",
    "",
    "## قانون العالم والسرد الجديد",
    meta.novelRule,
    "",
    "## لغة الإضاءة والتكوين",
    meta.lightingRule,
    meta.paletteMood ? `لوحة الألوان المقترحة: ${meta.paletteMood}` : "",
    "",
    "## الخطاف الافتتاحي (Cold Open)",
    meta.chapterHook,
    "",
    "## التسلسل البصري المقترح للوحات",
    ...meta.visualSequence.map((beat, idx) => `${idx + 1}. ${beat}`),
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}

export interface FusionResult {
  work: KnowledgeWork;
  fusionMeta: FusionMetadata;
}

const HYBRID_TITLE_TEMPLATES: {
  domains: [RagDomain, RagDomain];
  title: string;
  novelRule: string;
  chapterHook: string;
}[] = [
  {
    domains: ["economics", "combat"],
    title: "مبارزة الديون — كل ضربة تُدفع من ثروة الخصم أو عقده",
    novelRule:
      "في هذا القسم الهجين، لا ينتصر المقاتل بقوة النصل وحدها؛ كل مهارة قتالية أو درع أو دواء مرتبط برصيد مالي أو دين مُسجّل في دفتر النقابة، واستنزاف سلاح الخصم أو كسر سلسلة إمداده يُعد ضربة قاضية اقتصادية.",
    chapterHook:
      "قبل أن يرفع السيف، ألقى صكّ دينٍ مختوم بالرصاص على طاولة القتال: «أمامك ثلاث ضربات... بعدها تصبح قلعتك ملكًا للبنك.»",
  },
  {
    domains: ["science", "fantasy"],
    title: "تشريح الأساطير — كيمياء التنانين وهندسة الطاقة الملموسة",
    novelRule:
      "كل قدرة سحرية أو مخلوق أسطوري يخضع لقانون فيزيائي وبيولوجي صلب: حرارة الجسد، انكسار الضوء على الحراشف، احتياج الأجنحة للتيارات الهوائية، وأثر التعب على العضلات — مما يجعل الحل العلمي أخطر من التعويذة.",
    chapterHook:
      "لم يُطلق المحقق نارًا على التنين؛ بل قاس زاوية انعكاس الضوء على صدره وقال بهدوء: «الجناح الأيسر لا ينهار بالقوة... بل بتبريد الصمّام!»",
  },
  {
    domains: ["deception", "lighting"],
    title: "مسرح الظلال الكاذبة — استخدام الضوء كأداة خداع وحرب نفسية",
    novelRule:
      "كل مصدر ضوء في المشهد يُستعمل كشاهد غير موثوق: ظل متأخر عن صاحبه، انعكاس عدسة يكشف فخًا خارج الكادر، أو شمعة تُطفأ لحظة واحدة لتبديل الحقائق وإرباك الخصم نفسيًا قبل الصدام.",
    chapterHook:
      "الابتسامة على وجهه كانت واضحة في ضوء الفانوس... لكن الظلّ خلفه على الحائط كان يرفع خنجرًا بالفعل.",
  },
  {
    domains: ["study", "combat"],
    title: "مكتبة النزال الصامت — تفكيك خصم لا يُهزم بأدلة القتال",
    novelRule:
      "القتال يُكتب كتحقيق شرلوك هولمز عالي السرعة: كل حركة فاشلة تكشف دليلاً (خدش درع، زمن تنفّس، موطئ قدم)، والانتصار يحدث لحظة تجميع 3 أدلة بصرية في ذهن البطل داخل لوحة صامتة.",
    chapterHook:
      "لم يكن ينظر إلى نصل عدوه... بل إلى التراب العالق على كعبه الأيمن فقط.",
  },
  {
    domains: ["style_guide", "page_templates"],
    title: "هندسة الصفحة الحاكمة — دمج النوتان وقوالب المانهوا في إيقاع بصري واحد",
    novelRule:
      "يجمع هذا القالب بين قاعدة النوتان (60% أرضية داكنة هادئة + 30% كتل متوسطة + 10% بؤرة لونية فاقعة) وتدرّج القوالب العمودية، بحيث تقود كل لوحة عين القارئ من الفقاعة إلى نقطة الصراع دون تشتت أو مظهر بلاستيكي.",
    chapterHook:
      "ثلاث شرائح مظللة ضيقة للعين واليد والخطوة… ثم فراغ أسود عمودي يسبق لوحة طويلة بانفجار ضوئي وحيد على النصل.",
  },
  {
    domains: ["scifi", "economics"],
    title: "احتكار الساعة — اقتصاد الطاقة النادرة وتقنيات تقييد الزمن",
    novelRule:
      "التقنية المتقدمة لا تُمنح مجانًا: كل ثانية تشغيل لمفاعل أو ساعة تزامن تستهلك معدنًا نادرًا تحتكره نقابة تجارية واحدة، فتنفجر حروب الخيانة بين العلماء والمموّلين.",
    chapterHook:
      "توقفت آلات التصفية في الورشة فجأة… لأن المورّد أغلق صمّام الكوارتز قبل دقيقتين من إعلان التمرد.",
  },
  {
    domains: ["motion", "deception"],
    title: "رقصة الوهم الحركي — إيقاع المطاردة الذي يخفي الهدف الحقيقي",
    novelRule:
      "المطاردة الصاخبة عبر الأسطح والممرات ليست إلا تمويهًا بصريًا؛ الزخم الكامل للّقطات السريعة يصرف انتباه الخصم والقارئ عن التسليم الصغير أو الرسالة التي مرّت في الخلفية.",
    chapterHook:
      "طار ثلاثة فرسان خلف العباءة الحمراء في السماء... بينما كان الحارس يعبر البوابة بهدوء حاملًا الخريطة الحقيقية.",
  },
  {
    domains: ["lighting", "science"],
    title: "مراصد الطيف المكسور — قوانين البصريات كسلاح واستدلال",
    novelRule:
      "المرايا والعدسات وانكسار الشعاع الضوئي (على منهج ابن الهيثم ونيوتن) تتحول إلى أداة كشف أو دفاع؛ من زاوية السقوط وحدها يتنبأ البطل بمكان العدو المختبئ في الضباب.",
    chapterHook:
      "شعاع شمس واحد دخل عبر صدع القبة... فكشف أربع ظلال داخل غرفة قيل إنها فارغة.",
  },
  {
    domains: ["fantasy", "deception"],
    title: "عهود المكر — نقابات الأسطورة التي تُسقط التنانين بالاتفاقيات",
    novelRule:
      "بدل قتل الوحوش بالسيوف فقط، تدور المؤامرات حول صياغة شروط العهد القديم بثغرات قانونية ومنطقية تقلب ميزان القوة بين البشر والمخلوقات العاقلة.",
    chapterHook:
      "لم يخرق الصياد عهد التنين... لكنه أدرك أن لفظ «الرماد» في الاتفاقية لا يشمل قلب البركان.",
  },
  {
    domains: ["success", "deception"],
    title: "إمبراطورية الظل العصامية — الصعود من الصفر بذكاء ومناورات",
    novelRule:
      "يبدأ البطل مفلسًا ومنبوذًا، لكنه يوظف التخطيط المنهجي والهندسة الاجتماعية لبناء ورشته وشبكته التجارية، ثم يسقط خصومه الأثرياء بأدلة مالية وخطط تضليل ذكية لا بالقتال الأعمى.",
    chapterHook:
      "ضحك التجار على معطفه الممزق… دون أن يعلموا أنه اشترى صكّ الدَّين الوحيد لميناء القافلة قبل ساعة.",
  },
  {
    domains: ["horror", "fantasy"],
    title: "كابوس العهد الملعون — فانتازيا وحوش بثمن نفسي وإدراكي",
    novelRule:
      "كل قدرة قتالية أو بوابة أسطورية تحمل أثرًا نفسيًا مظلمًا يتسلل للواقع (هلوسة، تغيّر ظلال، أو نسيان الوجوه)، مما يحوّل معركة الصيادين إلى صراع بقاء عقلي تحت التهديد القوطي.",
    chapterHook:
      "سقط الوحش أخيرًا… لكن المرآة في آخر القاعة أظهرت انعكاس البطل وهو يبتسم بعيون الوحش.",
  },
];

function inferDomain(work: KnowledgeWork): RagDomain {
  if (work.domain) return work.domain;
  const hay = `${work.title} ${(work.tags || []).join(" ")} ${work.excerptOrNotes}`.toLowerCase();
  if (/style|notan|palette|cel shading|munsell|ستايل|أسلوب|نوتان|ألوان/.test(hay)) return "style_guide";
  if (/template|layout|page|perspective|gutter|transition|قالب|صفحة|منظور|تخطيط/.test(hay)) return "page_templates";
  if (/success|self made|robinson|franklin|mysterious island|قصة نجاح|عصامي|صعود|من الصفر/.test(hay)) return "success";
  if (/horror|gothic|dracula|carmilla|jekyll|nightmare|رعب|كابوس|أشباح|بوطي|قوطي/.test(hay)) return "horror";
  if (/econom|money|debt|trade|wealth|مال|اقتصاد|دين|ثروة|تجارة/.test(hay)) return "economics";
  if (/decept|trap|spy|betray|lupin|خداع|مكر|خيانة|تضليل|نفسية/.test(hay)) return "deception";
  if (/scifi|time|future|reactor|خيال علمي|تكنولوجيا|زمن/.test(hay)) return "scifi";
  if (/science|optic|physic|anatomy|علم|فيزياء|تشريح|بصريات/.test(hay)) return "science";
  if (/study|detective|clue|research|دراسة|تحقيق|استنتاج|لغز/.test(hay)) return "study";
  if (/light|chiaroscuro|shadow|fog|rim|إضاءة|ظل|ضباب/.test(hay)) return "lighting";
  if (/motion|chase|momentum|parkour|حركة|زخم|مطاردة/.test(hay)) return "motion";
  if (/combat|sword|battle|war|samurai|duel|قتال|معركة|حرب|سيف|ساموراي/.test(hay)) return "combat";
  if (/dragon|fantasy|myth|beast|murim|تنين|فانتازيا|موريم|أسطورة|وحش/.test(hay)) return "fantasy";
  return work.assetType === "image" ? "lighting" : "literature";
}

function domainLabel(d: RagDomain): string {
  return RAG_DOMAIN_META[d]?.shortLabel || d;
}

export function buildHybridFusionBlueprint(params: {
  textSources: KnowledgeWork[];
  visualSources: KnowledgeWork[];
  customTitle?: string;
  customGoal?: string;
  aiEnhanced?: {
    title?: string;
    novelRule?: string;
    lightingRule?: string;
    chapterHook?: string;
    visualSequence?: string[];
    paletteMood?: string;
  };
}): FusionResult {
  const { textSources, visualSources, customTitle, customGoal, aiEnhanced } = params;
  const allSources = [...textSources, ...visualSources];
  const uniqueDomains = Array.from(new Set(allSources.map(inferDomain)));
  const primaryD = uniqueDomains[0] || "fantasy";
  const secondaryD = uniqueDomains[1] || (visualSources.length > 0 ? "lighting" : "deception");

  const matchedTemplate =
    HYBRID_TITLE_TEMPLATES.find(
      (t) => t.domains.includes(primaryD) && t.domains.includes(secondaryD),
    ) ||
    HYBRID_TITLE_TEMPLATES.find(
      (t) => t.domains.includes(primaryD) || t.domains.includes(secondaryD),
    );

  const dLabels = uniqueDomains.slice(0, 4).map(domainLabel);
  const srcTitles = allSources.map((s) => s.title);
  const primaryVisual = visualSources.find((v) => Boolean(v.imageDataUrl)) || visualSources[0] || null;
  const primaryText = textSources[0] || null;

  const autoTitle =
    aiEnhanced?.title?.trim() ||
    customTitle?.trim() ||
    matchedTemplate?.title ||
    `قسم هجين: ${domainLabel(primaryD)} × ${domainLabel(secondaryD)} — عدسة ${primaryVisual ? "بصرية" : "درامية"} جديدة`;

  const novelRule =
    aiEnhanced?.novelRule?.trim() ||
    (matchedTemplate
      ? `${matchedTemplate.novelRule}${customGoal ? ` تركيز المشروع: ${customGoal.trim()}.` : ""}`
      : `يدمج هذا القسم الهجين منطق «${primaryText?.title || domainLabel(primaryD)}» مع التكوين البصري لـ «${primaryVisual?.title || domainLabel(secondaryD)}» لصناعة صراع له ثمن ملموس وقواعد غير تقليدية.${customGoal ? ` تركيز: ${customGoal.trim()}.` : ""}`);

  const lightingRule =
    aiEnhanced?.lightingRule?.trim() ||
    (primaryVisual
      ? `استخراج اللغة البصرية من «${primaryVisual.title}»: تباين إضاءة حاد مع فصل العمق إلى 3 مستويات (مقدمة داكنة / موضوع محدد بإضاءة حافة / خلفية ضبابية)، وعدم تداخل النص العربي مع بؤرة العينين أو الحركة.`
      : "إضاءة درامية متباينة (ظلال باردة عميقة مقابل حافة ضوء دافئة أو قمرية) تعكس تصاعد الرهان من لوحة إلى أخرى.");

  const chapterHook =
    aiEnhanced?.chapterHook?.trim() ||
    matchedTemplate?.chapterHook ||
    `افتتاحية صادمة تجمع ${dLabels.join(" + ")}: لقطة صامتة على الدليل أو الأثر، تليها جملة واحدة تكسر توقع القارئ.`;

  const visualSequence =
    aiEnhanced?.visualSequence && aiEnhanced.visualSequence.length >= 3
      ? aiEnhanced.visualSequence.slice(0, 4)
      : [
          `النبضة 1 (تأسيس هجين): لقطة واسعة مستلهمة من «${primaryVisual?.title || "المرجع البصري"}» تُثبّت المقياس ومصدر الخطر الرئيسي مع مساحة هادئة أعلى الكادر للفقاعة.`,
          `النبضة 2 (تفعيل القانون): لقطة متوسطة تكشف أثر قاعدة «${domainLabel(primaryD)} × ${domainLabel(secondaryD)}» على يد الشخصية أو الأداة أو الدليل المادي.`,
          `النبضة 3 (انقلاب صامت / خطاف): لقطة مقربة للعيون أو الظل المتباين تكشف حقيقة تغيّر حسابات الخصم، ثم فراغ درامي يقود إلى الفصل أو الصفحة التالية.`,
        ];

  const paletteMood =
    aiEnhanced?.paletteMood?.trim() ||
    (uniqueDomains.includes("scifi")
      ? "أزرق فلكي عميق × توهج سيان أو عنبري حاد"
      : uniqueDomains.includes("economics")
        ? "حبر داكن فاحم × ذهب مطفأ وبرونز قديم"
        : uniqueDomains.includes("lighting")
          ? "كياروسكورو قرمزي × رمادي ضبابي بارد"
          : "رمادي فحمي × كهرماني/ناري حاد مع ظلال باردة");

  const fusionMeta: FusionMetadata = {
    sourceWorkIds: allSources.map((s) => s.id),
    sourceTitles: srcTitles,
    domainLabels: dLabels,
    novelRule,
    lightingRule,
    chapterHook,
    visualSequence,
    paletteMood,
  };

  const today = new Date().toISOString().slice(0, 10);

  const fusionCollection = inferFusionCollection(uniqueDomains);

  const work: KnowledgeWork = {
    id: `kw-fusion-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    title: autoTitle,
    creator: "مختبر الدمج الإبداعي — سِفر (تأليفك الداخلي)",
    yearAndOrigin: `قسم هجين داخلي (${dLabels.join(" × ")})`,
    publicationYear: today,
    language: "ar",
    sourceUrl: "",
    licenseName: "محتوى داخلي مبتكر — مختبر الدمج (سِفر)",
    licenseUrl: "",
    assetType: "fusion",
    domain: "fusion",
    collection: fusionCollection,
    originType: "internal_authored",
    sourceKind: "fusion",
    tags: [
      "fusion",
      "هجين",
      "قسم جديد",
      "محتوى داخلي",
      ...uniqueDomains,
      ...dLabels,
    ],
    autoDiscovered: false,
    rightsStatus: "pending",
    permissions: {
      storeFull: true,
      analyze: true,
      retrieveInGeneration: false,
      derivatives: true,
      republish: false,
    },
    attributionNotice: `قسم هجين داخلي من مختبر الدمج (مستلهم بنيويًا من: ${srcTitles.slice(0, 4).join(" + ")}). يخضع للبصمة والمراجعة والتقييم قبل الاعتماد.`,
    sha256: "",
    hasFullText: false,
    usPublicDomainStatus: "n_a",
    jordanPublicDomainStatus: "n_a",
    verificationStatus: "verified",
    verificationIssues: [
      "بانتظار الحفظ كملف محلي وبصمة SHA-256 وفحص التشابه ثم الاعتماد اليدوي في فاحص RAG",
    ],
    imageDataUrl: primaryVisual?.imageDataUrl || null,
    excerptOrNotes: [
      `【قانون القسم الهجين】 ${novelRule}`,
      `【إضاءة وتكوين】 ${lightingRule}`,
      `【لوحة الألوان】 ${paletteMood}`,
      `【خطاف فصل جاهز】 ${chapterHook}`,
      `【تتابع 3 لقطات】 ${visualSequence.join(" | ")}`,
    ].join("\n"),
    fusionMeta,
    reviewedAt: "-",
    reviewerName: "-",
    revokedAt: null,
  };

  return { work, fusionMeta };
}

/**
 * Smartly picks 2 contrasting text/domain sources + 1-2 real image references
 * to invent an unexpected cross-domain hybrid section.
 */
export function pickSurpriseFusionCombination(library: KnowledgeWork[]): {
  textSources: KnowledgeWork[];
  visualSources: KnowledgeWork[];
} {
  const approved = library.filter((w) => isEligibleForRag(w) && w.assetType !== "fusion");
  const visuals = approved.filter((w) => w.assetType === "image" || Boolean(w.imageDataUrl));
  const texts = approved.filter((w) => w.assetType === "text" || w.assetType === "reference" || w.assetType === "metadata");

  const shuffle = <T,>(arr: T[]): T[] => [...arr].sort(() => Math.random() - 0.5);
  const shuffledTexts = shuffle(texts);
  const pickedTexts: KnowledgeWork[] = [];
  const usedDomains = new Set<RagDomain>();

  for (const t of shuffledTexts) {
    const d = inferDomain(t);
    if (!usedDomains.has(d) || pickedTexts.length < 2) {
      pickedTexts.push(t);
      usedDomains.add(d);
    }
    if (pickedTexts.length >= 2) break;
  }

  const pickedVisuals = shuffle(visuals).slice(0, 1);
  return { textSources: pickedTexts, visualSources: pickedVisuals };
}

/**
 * Builds 3 signature starter hybrid sections directly from an approved library
 * so users immediately discover creative cross-domain ideas.
 */
export function buildStarterFusionSections(library: KnowledgeWork[]): KnowledgeWork[] {
  const approved = library.filter((w) => isEligibleForRag(w) && w.assetType !== "fusion");
  const byDomain = (d: RagDomain) => approved.find((w) => inferDomain(w) === d);
  const imgs = approved.filter((w) => Boolean(w.imageDataUrl) || w.assetType === "image");

  const combos: { texts: (KnowledgeWork | undefined)[]; img: KnowledgeWork | undefined; goal: string }[] = [
    {
      texts: [byDomain("economics"), byDomain("combat")],
      img: imgs[0],
      goal: "تحويل الديون والندرة إلى سلاح قتالي بصري",
    },
    {
      texts: [byDomain("science"), byDomain("fantasy")],
      img: imgs[1] || imgs[0],
      goal: "تشريح التنانين والظواهر الأسطورية بالفيزياء والبصريات",
    },
    {
      texts: [byDomain("deception"), byDomain("lighting")],
      img: imgs[2] || imgs[0],
      goal: "استخدام الظلال والضوء كحرب نفسية وخداع بصري داخل المشاهد",
    },
  ];

  const out: KnowledgeWork[] = [];
  for (const c of combos) {
    const ts = c.texts.filter((x): x is KnowledgeWork => Boolean(x));
    if (ts.length === 0) continue;
    const vs = c.img ? [c.img] : [];
    const { work } = buildHybridFusionBlueprint({
      textSources: ts,
      visualSources: vs,
      customGoal: c.goal,
    });
    // Stable id so repeated runs don't duplicate starter cards
    work.id = `kw-fusion-starter-${out.length + 1}`;
    out.push(work);
  }
  return out;
}
