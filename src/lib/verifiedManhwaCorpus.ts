import type { KnowledgeWork, RagCollection } from "../types/studio";

export interface VerifiedGutenbergBookSpec {
  id: string;
  gutenbergId: number;
  collection: Exclude<RagCollection, "series">;
  title: string;
  creator: string;
  authorLifespan: string;
  translator: string;
  editionYear: string;
  language: string;
  sourcePageUrl: string;
  sourceUrl: string;
  licenseName: string;
  licenseUrl: string;
  originalRightsNote: string;
  translationRightsNote: string;
  illustrationRightsNote: string;
  tags: string[];
  domain: KnowledgeWork["domain"];
}

/**
 * 10 verified Project Gutenberg public-domain works tailored for Manhwa creation
 * (2 per craft/literature collection: drawing, color_light, action, story, literature).
 * Every work is verified separately across original text, translation, illustrations,
 * US Public Domain status, and Jordan Public Domain status (author/translator died <= 1975).
 * NEVER carries placeholder SHA-256 hashes and NEVER auto-approves.
 */
export const VERIFIED_MANHWA_GUTENBERG_SPECS: VerifiedGutenbergBookSpec[] = [
  // === drawing (2) ===
  {
    id: "pg-14264-speed-drawing",
    gutenbergId: 14264,
    collection: "drawing",
    title: "The Practice and Science of Drawing — Harold Speed",
    creator: "Harold Speed (1873–1957)",
    authorLifespan: "1873–1957 (توفي 1957)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1913",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/14264",
    sourceUrl: "https://www.gutenberg.org/cache/epub/14264/pg14264.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #14264 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف Harold Speed (1873–1957)، نُشر 1913 — منتهي الحماية في أمريكا (قبل 1931) وفي الأردن (وفاة 1957 + 50 عامًا = 2007).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote:
      "الرسومات: يُخزَّن ملف النص فقط (.txt) بدون ملفات لوحات مصوّرة؛ ورسومات المؤلف نفسه (توفي 1957) منتهية الحماية أيضًا.",
    tags: ["drawing", "anatomy", "proportions", "line", "mass", "rhythm", "portrait"],
    domain: "page_templates",
  },
  {
    id: "pg-20165-storey-perspective",
    gutenbergId: 20165,
    collection: "drawing",
    title: "The Theory and Practice of Perspective — G. A. Storey",
    creator: "G. A. Storey (1834–1919)",
    authorLifespan: "1834–1919 (توفي 1919)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1910",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/20165",
    sourceUrl: "https://www.gutenberg.org/cache/epub/20165/pg20165.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #20165 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف George Adolphus Storey (1834–1919)، طبعة 1910 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1919 + 50 = 1969).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote:
      "الرسومات: يُخزَّن ملف النص فقط (.txt) بدون رسوم توضيحية؛ ورسومات المؤلف (توفي 1919) ملك عام كذلك.",
    tags: ["drawing", "perspective", "horizon", "vanishing point", "foreshortening", "architecture"],
    domain: "page_templates",
  },

  // === color_light (2) ===
  {
    id: "pg-45410-dow-composition",
    gutenbergId: 45410,
    collection: "color_light",
    title: "Composition (Notan, Line & Color Structure) — Arthur W. Dow",
    creator: "Arthur Wesley Dow (1857–1922)",
    authorLifespan: "1857–1922 (توفي 1922)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1914 (9th ed.)",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/45410",
    sourceUrl: "https://www.gutenberg.org/cache/epub/45410/pg45410.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #45410 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف Arthur Wesley Dow (1857–1922)، الطبعة التاسعة 1914 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1922 + 50 = 1972).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote:
      "الرسومات: يُخزَّن ملف النص فقط (.txt) بدون صور مرفقة؛ وتخطيطات المؤلف (توفي 1922) ملك عام.",
    tags: ["color_light", "notan", "value", "contrast", "composition", "dark and light"],
    domain: "lighting",
  },
  {
    id: "pg-26054-munsell-color",
    gutenbergId: 26054,
    collection: "color_light",
    title: "A Color Notation (Hue, Value & Chroma) — A. H. Munsell",
    creator: "Albert Henry Munsell (1858–1918)",
    authorLifespan: "1858–1918 (توفي 1918)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1907 (2nd ed.)",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/26054",
    sourceUrl: "https://www.gutenberg.org/cache/epub/26054/pg26054.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #26054 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف Albert Henry Munsell (1858–1918)، طبعة 1905/1907 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1918 + 50 = 1968).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote:
      "الرسومات: يُخزَّن ملف النص فقط (.txt) بدون مخططات لونية مصوّرة؛ وأعمال المؤلف (توفي 1918) ملك عام.",
    tags: ["color_light", "hue", "value", "chroma", "palette", "harmony", "color theory"],
    domain: "lighting",
  },

  // === action (2) ===
  {
    id: "pg-67257-waite-sabre",
    gutenbergId: 67257,
    collection: "action",
    title: "Lessons in Sabre, Singlestick, Sabre & Bayonet, and Sword Feats — J. M. Waite",
    creator: "John Musgrave Waite (1820?–1884)",
    authorLifespan: "1820?–1884 (توفي 1884)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "قبل 1884 (لندن — Weldon & Co.)",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/67257",
    sourceUrl: "https://www.gutenberg.org/cache/epub/67257/pg67257.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #67257 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف J. M. Waite (توفي 1884)، نُشر في حياته قبل 1884 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1884 + 50 = 1934).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote:
      "الرسومات: ملف النص فقط (.txt) محفوظ بدون الرسوم الـ34 المطبوعة؛ وأي رسوم من طبعة ما قبل 1884 ملك عام.",
    tags: ["action", "sword", "sabre", "combat", "guard", "parry", "cut", "thrust", "stance"],
    domain: "combat",
  },
  {
    id: "pg-132-sunzi-art-of-war",
    gutenbergId: 132,
    collection: "action",
    title: "The Art of War (tr. Lionel Giles) — Sunzi",
    creator: "Sunzi (active 6th century B.C.)",
    authorLifespan: "القرن السادس قبل الميلاد",
    translator: "Lionel Giles (1875–1958)",
    editionYear: "1910",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/132",
    sourceUrl: "https://www.gutenberg.org/cache/epub/132/pg132.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #132 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: نص صيني قديم لسون تزو (القرن 6 ق.م) — ملك عام عالميًا في كل الدول.",
    translationRightsNote:
      "الترجمة والحواشي: ترجمة Lionel Giles (1875–1958) المنشورة سنة 1910 — منتهية الحماية في أمريكا (قبل 1931) وفي الأردن (وفاة 1958 + 50 = 2008).",
    illustrationRightsNote: "الرسومات: نصي بالكامل بدون رسومات.",
    tags: ["action", "strategy", "combat", "deception", "momentum", "tactics", "duel"],
    domain: "combat",
  },

  // === story (2) ===
  {
    id: "pg-10865-archer-play-making",
    gutenbergId: 10865,
    collection: "story",
    title: "Play-Making: A Manual of Craftsmanship — William Archer",
    creator: "William Archer (1856–1924)",
    authorLifespan: "1856–1924 (توفي 1924)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1912",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/10865",
    sourceUrl: "https://www.gutenberg.org/cache/epub/10865/pg10865.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #10865 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف William Archer (1856–1924)، طبعة 1912 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1924 + 50 = 1974).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote: "الرسومات: نصي بالكامل بدون رسومات.",
    tags: ["story", "plot", "tension", "foreshadowing", "hook", "crisis", "dialogue", "scene"],
    domain: "craft",
  },
  {
    id: "pg-1974-aristotle-poetics",
    gutenbergId: 1974,
    collection: "story",
    title: "The Poetics of Aristotle (tr. S. H. Butcher)",
    creator: "Aristotle (385 BCE–323 BCE)",
    authorLifespan: "385–323 ق.م",
    translator: "S. H. Butcher (1850–1910)",
    editionYear: "قبل 1910",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/1974",
    sourceUrl: "https://www.gutenberg.org/cache/epub/1974/pg1974.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #1974 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote: "الأصل: أرسطو (385–323 ق.م) — ملك عام عالميًا.",
    translationRightsNote:
      "الترجمة: ترجمة Samuel Henry Butcher (1850–1910) — ملك عام في أمريكا والأردن (وفاة المترجم 1910 + 50 = 1960).",
    illustrationRightsNote: "الرسومات: نصي بالكامل بدون رسومات.",
    tags: ["story", "plot", "reversal", "recognition", "character", "tragedy", "drama"],
    domain: "craft",
  },

  // === literature (2) ===
  {
    id: "pg-1661-sherlock-holmes",
    gutenbergId: 1661,
    collection: "literature",
    title: "The Adventures of Sherlock Holmes — Arthur Conan Doyle",
    creator: "Arthur Conan Doyle (1859–1930)",
    authorLifespan: "1859–1930 (توفي 1930)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1892 (أول نشر)",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/1661",
    sourceUrl: "https://www.gutenberg.org/cache/epub/1661/pg1661.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #1661 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف Arthur Conan Doyle (1859–1930)، نُشر 1892 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1930 + 50 = 1980).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي؛ نسخة #1661 غير المصوّرة).",
    illustrationRightsNote: "الرسومات: نصي بالكامل بدون رسومات.",
    tags: ["literature", "mystery", "detective", "clues", "tension", "deduction"],
    domain: "deception",
  },
  {
    id: "pg-43-jekyll-and-hyde",
    gutenbergId: 43,
    collection: "literature",
    title: "The Strange Case of Dr. Jekyll and Mr. Hyde — R. L. Stevenson",
    creator: "Robert Louis Stevenson (1850–1894)",
    authorLifespan: "1850–1894 (توفي 1894)",
    translator: "لا يوجد (النص الإنجليزي الأصلي)",
    editionYear: "1886 (أول نشر)",
    language: "en",
    sourcePageUrl: "https://www.gutenberg.org/ebooks/43",
    sourceUrl: "https://www.gutenberg.org/cache/epub/43/pg43.txt",
    licenseName: "Public Domain (Project Gutenberg eBook #43 — Text Only)",
    licenseUrl: "https://www.gutenberg.org/policy/permission.html",
    originalRightsNote:
      "الأصل: تأليف Robert Louis Stevenson (1850–1894)، نُشر 1886 — ملك عام في أمريكا (قبل 1931) والأردن (وفاة 1894 + 50 = 1944).",
    translationRightsNote: "الترجمة: لا توجد ترجمة (النص الإنجليزي الأصلي).",
    illustrationRightsNote: "الرسومات: نصي بالكامل بدون رسومات.",
    tags: ["literature", "thriller", "mystery", "shadow", "dark", "suspense", "secret"],
    domain: "horror",
  },
];

export function buildPendingWorkFromVerifiedGutenbergSpec(
  spec: VerifiedGutenbergBookSpec,
  indexed: {
    filePath: string;
    sha256: string;
    byteSize: number;
    chunksCount: number;
    indexedModel: string;
    indexedAt: string;
    excerpt: string;
  },
): KnowledgeWork {
  return {
    id: spec.id,
    title: spec.title,
    creator: spec.creator,
    yearAndOrigin: `${spec.editionYear} · Project Gutenberg #${spec.gutenbergId}`,
    publicationYear: spec.editionYear,
    language: spec.language,
    sourceUrl: spec.sourceUrl,
    licenseName: spec.licenseName,
    licenseUrl: spec.licenseUrl,
    assetType: "text",
    domain: spec.domain,
    collection: spec.collection,
    originType: "external_source",
    // Strictly quarantined until the user manually inspects and approves!
    rightsStatus: "pending",
    permissions: {
      storeFull: true,
      analyze: true,
      retrieveInGeneration: false,
      derivatives: true,
      republish: false,
    },
    attributionNotice: `Project Gutenberg #${spec.gutenbergId} (${spec.sourcePageUrl}) — تم التحقق من المؤلف والترجمة والرسومات وبصمة الملف، بانتظار الاعتماد اليدوي.`,
    sha256: indexed.sha256,
    hasFullText: true,
    filePath: indexed.filePath,
    byteSize: indexed.byteSize,
    ocrNeedsReview: false,
    ocrReviewedAt: null,
    extractionMethod: "utf8_text",
    chunksCount: indexed.chunksCount,
    indexedModel: indexed.indexedModel,
    indexedAt: indexed.indexedAt,
    authorDeathYear: spec.authorLifespan,
    translator: spec.translator,
    originalRightsNote: spec.originalRightsNote,
    translationRightsNote: spec.translationRightsNote,
    illustrationRightsNote: spec.illustrationRightsNote,
    usPublicDomainStatus: "likely_pd",
    jordanPublicDomainStatus: "likely_pd",
    verificationStatus: "verified",
    verificationIssues: ["بانتظار مراجعة النص والاعتماد اليدوي من المستخدم"],
    verifiedAt: indexed.indexedAt.slice(0, 10),
    sourceKind: "gutendex",
    tags: spec.tags,
    autoDiscovered: false,
    excerptOrNotes: indexed.excerpt,
    reviewedAt: "",
    reviewerName: "",
    revokedAt: null,
  };
}
