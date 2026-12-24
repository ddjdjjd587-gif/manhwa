import type { CharacterEntry, OutfitVersion, StoryboardPanel } from "../types/studio";

export interface StorySanitizeChange {
  kind: "rule-leak" | "anatomy-typo" | "outfit-color";
  from: string;
  to: string;
  characterName?: string;
}

export interface StorySanitizeResult {
  text: string;
  changes: StorySanitizeChange[];
}

const ARABIC_GARMENT_COLOR_WORDS: Array<{ label: string; re: RegExp }> = [
  { label: "كحلي", re: /كحلي[ةه]?|نيلي[ةه]?/i },
  { label: "جملي", re: /جملي[ةه]?|عسلي[ةه]?/i },
  { label: "رمادي", re: /رمادي[ةه]?/i },
  { label: "أسود", re: /أسود|اسود|سوداء|فحمي[ةه]?/i },
  { label: "بني", re: /بني[ةه]?/i },
  { label: "زيتوني", re: /زيتوني[ةه]?/i },
  { label: "بيج", re: /بيج|كريمي[ةه]?|عاجي[ةه]?/i },
  { label: "أبيض", re: /أبيض|ابيض|بيضاء/i },
  { label: "أحمر", re: /أحمر|احمر|حمراء|قرمزي[ةه]?|عنابي[ةه]?/i },
  { label: "أزرق", re: /أزرق|ازرق|زرقاء/i },
  { label: "أخضر", re: /أخضر|اخضر|خضراء|زمردي[ةه]?/i },
];

const HEX_TO_AR_COLOR: Array<[RegExp, string]> = [
  [/^#(0|1|2)[0-9a-f](1|2|3|4)[0-9a-f](3|4|5|6|7|8|9|a)/i, "كحلي"],
  [/^#(b|c|d)[0-9a-f](8|9|a)[0-9a-f](4|5|6)/i, "جملي"],
  [/^#(0|1)[0-9a-f](0|1)[0-9a-f](0|1|2)/i, "أسود"],
  [/^#(4|5|6|7|8|9)[0-9a-f](4|5|6|7|8|9)[0-9a-f](4|5|6|7|8|9)/i, "رمادي"],
  [/^#(6|7|8|9)[0-9a-f](3|4|5)[0-9a-f](1|2|3)/i, "بني"],
  [/^#(3|4|5)[0-9a-f](4|5|6)[0-9a-f](2|3)/i, "زيتوني"],
];

function extractCanonicalColorLabel(
  char: CharacterEntry,
  outfit?: OutfitVersion,
): string | null {
  const source = [
    outfit?.materialsAndColors || "",
    outfit?.frontDesc || "",
    outfit?.label || "",
    char.primaryGarment || "",
    char.visualFixed?.palette || "",
  ].join(" ");
  for (const entry of ARABIC_GARMENT_COLOR_WORDS) {
    if (entry.re.test(source)) return entry.label;
  }
  const hex = (outfit?.primaryColorHex || char.primaryColorHex || "").trim();
  if (hex) {
    for (const [rx, label] of HEX_TO_AR_COLOR) {
      if (rx.test(hex)) return label;
    }
  }
  return null;
}

const RULE_LEAK_PATTERNS: Array<{ re: RegExp; replace: string }> = [
  { re: /\s*دون\s+أي\s+تفسير\s+خارق\s*/g, replace: " " },
  { re: /\s*بلا\s+أي\s+تفسير\s+خارق\s*/g, replace: " " },
  { re: /\s*دون\s+تفسير\s+خارق\s*/g, replace: " " },
  { re: /\s*بلا\s+ظواهر\s+خارقة\s*/g, replace: " " },
  { re: /\s*لا\s+وجود\s+لأي\s+ظواهر\s+خارقة\s*/g, replace: " " },
  { re: /\s*وفق\s+قاعدة\s+التحقيق\s+العادل\s*/g, replace: " " },
  { re: /\s*وفق\s+قانون\s+القوس\s*/g, replace: " " },
  { re: /منتصف\s+الليل\s+المزيف/g, replace: "منتصف الليل" },
  { re: /الساعة\s+المزيفة/g, replace: "الساعة" },
  { re: /\s*دون\s+أي\s+تكبير\s+مبالغ\s*/g, replace: " " },
  { re: /\s*مع\s+الالتزام\s+بالاحتشام\s*/g, replace: " " },
];

const ANATOMY_TYPO_PATTERNS: Array<{ re: RegExp; replace: string }> = [
  { re: /وعينه\s+اليسرى\s+توازن/g, replace: "ويده اليسرى توازن" },
  { re: /عينه\s+اليسرى\s+توازن/g, replace: "يده اليسرى توازن" },
  { re: /وعينها\s+اليسرى\s+توازن/g, replace: "ويدها اليسرى توازن" },
  { re: /عينها\s+اليسرى\s+توازن/g, replace: "يدها اليسرى توازن" },
  { re: /وعينه\s+اليمنى\s+توازن/g, replace: "ويده اليمنى توازن" },
  { re: /وعينه\s+(اليمنى|اليسرى)\s+(تمسك|ترفع|تستند|تلتقط|تشير|تضغط|تفتح)/g, replace: "ويده $1 $2" },
  { re: /وعينها\s+(اليمنى|اليسرى)\s+(تمسك|ترفع|تستند|تلتقط|تشير|تضغط|تفتح)/g, replace: "ويدها $1 $2" },
];

/**
 * Cleans reader-facing Arabic chapter plans, drafts, and storyboard beats:
 * 1) Strips leaked world-rule/meta phrasing ("دون أي تفسير خارق", "منتصف الليل المزيف").
 * 2) Fixes bizarre anatomical typos ("عينه اليسرى توازن" -> "يده اليسرى توازن").
 * 3) Locks character coat/jacket colors strictly to each character's canonical card/outfit.
 */
export function sanitizeAndLockStoryText(
  rawText: string,
  characters: CharacterEntry[] = [],
  outfits: OutfitVersion[] = [],
): StorySanitizeResult {
  if (!rawText || typeof rawText !== "string") {
    return { text: rawText || "", changes: [] };
  }

  let text = rawText;
  const changes: StorySanitizeChange[] = [];

  for (const rule of RULE_LEAK_PATTERNS) {
    text = text.replace(rule.re, (match) => {
      changes.push({ kind: "rule-leak", from: match.trim(), to: rule.replace.trim() || "(حُذفت)" });
      return rule.replace;
    });
  }

  for (const typo of ANATOMY_TYPO_PATTERNS) {
    text = text.replace(typo.re, (match, g1, g2) => {
      const replacement = typo.replace.replace("$1", g1 || "").replace("$2", g2 || "");
      changes.push({ kind: "anatomy-typo", from: match, to: replacement });
      return replacement;
    });
  }

  // Reconcile garment color mentions close to each character's first name/canonical name
  const altColorsPattern = ARABIC_GARMENT_COLOR_WORDS.map((c) => c.re.source).join("|");
  for (const char of characters) {
    const firstName = (char.canonicalName || "").trim().split(/\s+/)[0];
    if (!firstName || firstName.length < 2) continue;
    const outfit = outfits.find((o) => o.characterId === char.id);
    const canonicalColor = extractCanonicalColorLabel(char, outfit);
    if (!canonicalColor) continue;

    // Match "<Name> ... معطفه/معطفها/سترته/جاكيته ال<color>" within a short 70-char window
    const escapedName = firstName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const garmentColorRe = new RegExp(
      `(${escapedName}[^.\\n]{0,70}?(?:معطف(?:ه|ها)?|سترت(?:ه|ها)?|جاكيت(?:ه|ها)?)\\s+(?:ال)?)(${altColorsPattern})`,
      "g",
    );

    text = text.replace(garmentColorRe, (full, prefix: string, foundColor: string) => {
      const normFound = foundColor.replace(/[ةه]$/, "").replace(/^أ/, "ا");
      const normCanon = canonicalColor.replace(/[ةه]$/, "").replace(/^أ/, "ا");
      if (normFound.startsWith(normCanon) || normCanon.startsWith(normFound)) {
        return full;
      }
      const hasAl = /\s+ال$/.test(prefix);
      const corrected = `${prefix}${canonicalColor}`;
      changes.push({
        kind: "outfit-color",
        characterName: char.canonicalName,
        from: `${hasAl ? "ال" : ""}${foundColor}`,
        to: `${hasAl ? "ال" : ""}${canonicalColor}`,
      });
      return corrected;
    });
  }

  // Tidy whitespace/punctuation artifacts created by stripping leaked phrases
  text = text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([،.;:!?])/g, "$1")
    .replace(/،\s*،+/g, "، ")
    .trim();

  return { text, changes };
}

/**
 * Determines whether a panel should automatically pass the immediately preceding
 * generated panel in the SAME scene as a sequential visual anchor (prevents
 * outfit/face/lighting drift across adjacent shots without copying pose/angle).
 */
export function selectPreviousPanelForChaining(
  panels: StoryboardPanel[],
  currentPanel: StoryboardPanel,
): StoryboardPanel | null {
  if (currentPanel.usePreviousPanelRef === false) return null;
  const idx = panels.findIndex((p) => p.id === currentPanel.id);
  if (idx <= 0) return null;

  for (let i = idx - 1; i >= 0; i--) {
    const cand = panels[i];
    if (cand.sceneIndex !== currentPanel.sceneIndex) break;
    if (cand.environmentId !== currentPanel.environmentId) break;
    if ((cand.timelineMode || "present") !== (currentPanel.timelineMode || "present")) break;
    if (cand.qualityAudit?.counts?.bakedForeignTextOrBubble === true) continue;
    if (cand.imageUrl) return cand;
  }
  return null;
}

/**
 * Formats a short, unambiguous canonical character garment lock block for LLM
 * plan/draft/storyboard prompts so every chapter stays loyal to character cards.
 */
export function buildCanonicalGarmentCardPromptBlock(
  characters: Array<{ canonicalName?: string; name?: string; primaryGarment?: string; visualFixed?: { palette?: string } }>,
  outfits: Array<{ characterId?: string; label?: string; materialsAndColors?: string; frontDesc?: string }>,
): string {
  const lines: string[] = [];
  for (let i = 0; i < characters.length; i++) {
    const c = characters[i] as CharacterEntry;
    const name = c.canonicalName || (characters[i] as { name?: string }).name || "";
    if (!name) continue;
    const outfit = outfits.find((o) => o.characterId === c.id);
    const color = extractCanonicalColorLabel(c, outfit as OutfitVersion | undefined);
    const garmentDesc = [
      outfit?.label,
      outfit?.materialsAndColors,
      c.primaryGarment,
      c.visualFixed?.palette,
    ]
      .filter(Boolean)
      .join(" — ")
      .slice(0, 120);
    if (color || garmentDesc) {
      lines.push(
        `- ${name}: اللون المرجعي الوحيد «${color || "من البطاقة"}»${garmentDesc ? ` (${garmentDesc})` : ""} — ممنوع تغييره أو استبداله بلون آخر.`,
      );
    }
  }
  return lines.length > 0
    ? `\nقفل الأزياء الرسمي من بطاقات الشخصيات (مرجع وحيد لا يُخالف):\n${lines.join("\n")}\n`
    : "";
}
