import type { ContentGuardrails, ContinuityIssue, StudioProject } from "../types/studio";

export const DEFAULT_CONTENT_GUARDRAILS: ContentGuardrails = {
  enabled: true,
  modestClothing: true,
  noShirkOrOccult: true,
  noAlcoholGambling: true,
  noRomanceIntimacy: true,
  noProfanityOrGore: true,
  preferHijabForWomen: false,
  customForbidden: "",
};

export function resolveGuardrails(project?: Pick<StudioProject, "contentGuardrails">): ContentGuardrails {
  if (!project?.contentGuardrails) return DEFAULT_CONTENT_GUARDRAILS;
  return {
    ...DEFAULT_CONTENT_GUARDRAILS,
    ...project.contentGuardrails,
  };
}

export function buildImagePositiveGuardrail(
  g: ContentGuardrails,
  targetCharacters?: { name: string; gender?: "male" | "female" }[],
): string {
  if (!g.enabled) return "";
  const parts: string[] = [];
  if (g.modestClothing) {
    parts.push("modest fully-covered respectful attire for all characters, loose practical layered garments, zero revealing cutouts");
  }
  if (g.preferHijabForWomen) {
    if (targetCharacters && targetCharacters.length > 0) {
      const females = targetCharacters.filter((c) => c.gender === "female");
      const males = targetCharacters.filter((c) => c.gender === "male");
      if (females.length > 0) {
        parts.push(
          `ONLY female character(s) [${females.map((f) => f.name).join(", ")}] wear a modest headscarf/hijab covering hair and neck`,
        );
      }
      if (males.length > 0) {
        parts.push(
          `male character(s) [${males.map((m) => m.name).join(", ")}] MUST NOT wear a hijab or headscarf`,
        );
      }
    } else {
      parts.push("female characters wearing modest flowing clothing and tasteful headscarf/hijab covering hair and neck (NEVER on male characters)");
    }
  }
  if (g.noShirkOrOccult) {
    parts.push("clean fictional energy/artifact visuals without idols, demonic altars, pentagrams, ritual circles, or religious mockery");
  }
  if (g.noAlcoholGambling) {
    parts.push("no alcohol bottles, wine glasses, smoking, drugs, or gambling tables");
  }
  if (g.noRomanceIntimacy) {
    parts.push("respectful non-suggestive poses and proper distance between characters");
  }
  if (g.noProfanityOrGore) {
    parts.push("clean dramatic action without graphic mutilation or excessive gore");
  }
  return parts.length > 0 ? `MODESTY_AND_ETHICS_LOCK: ${parts.join("; ")}.` : "";
}

export function buildImageNegativeGuardrail(g: ContentGuardrails): string {
  if (!g.enabled) return "";
  const negs: string[] = [];
  if (g.modestClothing) {
    negs.push(
      "nsfw",
      "nudity",
      "exposed skin",
      "cleavage",
      "bikini",
      "lingerie",
      "tight revealing outfit",
      "short skirt",
      "suggestive pose",
      "ecchi",
      "fanservice",
      "erotic",
    );
  }
  if (g.noShirkOrOccult) {
    negs.push(
      "pentagram",
      "demonic ritual",
      "occult altar",
      "idol worship",
      "satanic symbol",
      "blasphemy",
      "cross halo",
      "tarot witchcraft",
    );
  }
  if (g.noAlcoholGambling) {
    negs.push("alcohol", "wine bottle", "beer mug", "drunk", "smoking", "cigarette", "drugs", "gambling", "poker chips", "casino");
  }
  if (g.noRomanceIntimacy) {
    negs.push("kissing", "intimate embrace", "bed scene", "romantic seduction", "hand holding romance");
  }
  if (g.noProfanityOrGore) {
    negs.push("graphic gore", "dismemberment", "blood pool", "self-harm", "middle finger");
  }
  if (g.customForbidden.trim()) {
    negs.push(
      ...g.customForbidden
        .split(/[،,;\n]/)
        .map((x) => x.trim())
        .filter(Boolean),
    );
  }
  return negs.join(", ");
}

interface GuardrailRuleDef {
  enabledKey: keyof Omit<ContentGuardrails, "enabled" | "customForbidden" | "preferHijabForWomen">;
  category: string;
  terms: string[];
  suggestion: string;
}

const AUDIT_RULES: GuardrailRuleDef[] = [
  {
    enabledKey: "noShirkOrOccult",
    category: "ضابط شرعي — شرك أو سحر محرّم",
    terms: ["شرك", "يعبد الصنم", "صنم", "تعويذة سحرية", "شعوذة", "كاهن ظلام", "دجال", "شيطان يستدعى", "قربان بشري", "إله الظلام", "آلهة", "رب السحر", "طلاسم"],
    suggestion: "استبدل الطقوس الشركية أو السحر بقوة خيالية طبيعية أو تقنية/أثرية بحتة لا تمس العقيدة.",
  },
  {
    enabledKey: "noAlcoholGambling",
    category: "ضابط شرعي — خمر أو قمار أو مخدرات",
    terms: ["خمر", "نبيذ", "كحول", "سكران", "حانة", "قمار", "مراهنة", "نرد رهان", "مخدرات", "سيجارة", "تدخين", "شمبانيا", "بيرة"],
    suggestion: "احذف المشهد أو استبدله بمشروب عادي (شاي/قهوة/ماء) وتنافس شريف بلا مراهنات.",
  },
  {
    enabledKey: "noRomanceIntimacy",
    category: "ضابط شرعي — علاقة أو إيحاء محرّم",
    terms: ["قبلها", "يقبلها", "قبلة", "عناق حميم", "عشيقة", "عشيق", "مواعدة", "غرفة نوم", "مغازلة", "رقص مختلط", "جسدها العاري", "إغواء"],
    suggestion: "حوّل المشهد إلى حوار محترم ومشاعر شريفة أو صراع درامي نظيف مناسب لجميع القراء.",
  },
  {
    enabledKey: "modestClothing",
    category: "ضابط شرعي — لباس غير ساتر",
    terms: ["عاري", "عارية", "ملابس فاضحة", "لباس مكشوف", "تنورة قصيرة", "صدر مكشوف", "ملابس داخلية", "شفاف"],
    suggestion: "صف لباسًا ساترًا عمليًا وأنيقًا يتناسب مع عالم القصة.",
  },
  {
    enabledKey: "noProfanityOrGore",
    category: "ضابط أخلاقي — ألفاظ بذيئة أو عنف مقزّز",
    terms: ["لعنة الله", "يا ابن", "اللعين", "انتحار", "يقطع رأسه", "أحشاء", "تعذيب وحشي"],
    suggestion: "حافظ على التوتر الدرامي والقتال النظيف دون شتائم بذيئة أو دموية مقززة أو إيذاء نفس.",
  },
];

export function scanTextForGuardrailViolations(
  text: string,
  guardrails: ContentGuardrails,
): ContinuityIssue[] {
  if (!guardrails.enabled || !text.trim()) return [];
  const issues: ContinuityIssue[] = [];
  const lowered = text.toLowerCase();

  for (const rule of AUDIT_RULES) {
    if (!guardrails[rule.enabledKey]) continue;
    for (const term of rule.terms) {
      if (lowered.includes(term.toLowerCase())) {
        issues.push({
          id: `guard-${rule.enabledKey}-${term}`,
          severity: "error",
          category: rule.category,
          excerpt: term,
          explanation: `رُصد تعبير («${term}») يخالف الضوابط الشرعية والأخلاقية المفعّلة في هذا المشروع.`,
          suggestion: rule.suggestion,
          source: "local",
        });
        break;
      }
    }
  }

  const customTerms = guardrails.customForbidden
    .split(/[،,;\n]/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);
  for (const term of customTerms) {
    if (lowered.includes(term.toLowerCase())) {
      issues.push({
        id: `guard-custom-${term}`,
        severity: "error",
        category: "ضابط شرعي — منع مخصص",
        excerpt: term,
        explanation: `ظهرت عبارة («${term}») من قائمة المحظورات المخصصة التي أضفتها.`,
        suggestion: "أعد صياغة المقطع بما يوافق ضوابطك الشرعية.",
        source: "local",
      });
    }
  }

  return issues;
}
