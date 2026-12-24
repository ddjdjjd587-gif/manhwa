import { Fountain, type Token } from "fountain-js";
import type {
  ChapterEntry,
  CharacterEntry,
  DialogueBubble,
  EnvironmentEntry,
  MangaEffectKind,
  StoryboardPanel,
  StudioProject,
  TimelineMode,
} from "../types/studio";
import { inferTimelineMode } from "./arcChapterCausality";
import { assignDynamicBubbleStylesForPanel } from "./manhwaBubbleLibrary";

export interface ParsedScriptBubble {
  kind: DialogueBubble["kind"];
  speaker: string;
  text: string;
  bubbleStyle?: DialogueBubble["bubbleStyle"];
  palette?: DialogueBubble["palette"];
}

export interface ParsedScriptPanel {
  sceneIndex: number;
  panelNumber: number;
  title: string;
  locationName?: string;
  timelineMode?: TimelineMode;
  timelineLabel?: string;
  temporalStateDelta?: string;
  shotType: string;
  cameraAngle: string;
  lighting: string;
  mangaEffect: MangaEffectKind;
  gutterAfter: NonNullable<StoryboardPanel["gutterAfter"]>;
  actionLines: string[];
  bubbles: ParsedScriptBubble[];
}

export interface ParsedComicScript {
  fountainTokens: Token[];
  panels: ParsedScriptPanel[];
  stats: {
    panelCount: number;
    dialogueCount: number;
    thoughtCount: number;
    narrationCount: number;
    sfxCount: number;
    wordCount: number;
    avgWordsPerBubble: number;
    estimatedScrollScreens: number;
  };
}

export const MANHWA_SCRIPT_TEMPLATE = `# المشهد 1: الجسر المعلّق فوق الضباب

## لوحة 1
[لقطة: تأسيسية واسعة] [كاميرا: زاوية منخفضة] [إضاءة: غسق رمادي بارد] [فاصل: درامي]
الضباب يبتلع أعمدة الجسر الحجري القديم، والفوانيس المطفأة تتأرجح ببطء.
> لم يَعُد الجسر يقود إلى المدينة... بل إلى ما نَسِيَه الرماد.

## لوحة 2
[لقطة: قريبة للقدمين] [مؤثر: سرعة عمودية]
حذاء طارق يخطو فوق البلاط المبلّل، وحبات المطر تتطاير عند الحافة.
[SFX: طَقْ... طَقْ]

## لوحة 3
[لقطة: متوسطة] [كاميرا: فوق الكتف]
طارق يتوقف فجأةً واضعًا يده على مقبض الإسطرلاب النحاسي المصدوع.
طارق: (همس)
سمعتُ الصوت نفسه قبل أن يختفي البرج...

## لوحة 4
[لقطة: قريبة جدًا للعينين] [مؤثر: هالة تركيز]
تضيق حدقتا طارق وهو يرى انعكاس ضوء أزرق خافت داخل العدسة المكسورة.
طارق: (فكرة)
ليست ريحًا... إنها إشارة!

## لوحة 5
[لقطة: صدمة درامية] [مؤثر: انفجار حركي] [فاصل: درامي]
[SFX: كرااااك!]
طارق: (صرخة)
تراجعوا جميعًا! البوابة تنفتح الآن!
`;

function detectBubbleHint(rawHint: string): {
  kind: DialogueBubble["kind"];
  bubbleStyle?: DialogueBubble["bubbleStyle"];
  palette?: DialogueBubble["palette"];
} {
  const h = rawHint.toLowerCase().trim();
  if (h.includes("صرخة") || h.includes("صراخ") || h.includes("shout") || h.includes("scream")) {
    return { kind: "speech", bubbleStyle: "shout" };
  }
  if (h.includes("همس") || h.includes("whisper")) {
    return { kind: "speech", bubbleStyle: "whisper" };
  }
  if (h.includes("فكرة") || h.includes("داخل") || h.includes("thought") || h.includes("think") || h.includes("مونولوج")) {
    return { kind: "thought" };
  }
  if (h.includes("تقني") || h.includes("نظام") || h.includes("رسالة") || h.includes("system")) {
    return { kind: "speech", bubbleStyle: "electronic", palette: "ice" };
  }
  if (h.includes("داكن") || h.includes("تهديد") || h.includes("dark") || h.includes("menace")) {
    return { kind: "speech", bubbleStyle: "dark", palette: "ink" };
  }
  if (h.includes("سرد") || h.includes("راو") || h.includes("narration") || h.includes("v.o")) {
    return { kind: "narration" };
  }
  return { kind: "speech", bubbleStyle: "classic" };
}

function isRecognizedVoiceHint(rawHint: string): boolean {
  const h = rawHint.toLowerCase().trim();
  if (!h || h.length > 26) return false;
  return /(صرخة|صراخ|همس|فكرة|داخلي|تقني|نظام|رسالة|داكن|تهديد|سرد|راو|مونولوج|whisper|shout|scream|thought|think|system|dark|menace|narration|v\.o)/i.test(h);
}

function cleanMonologueOrBracketText(rawText: string): string {
  const t = rawText.trim();
  const paren = t.match(/^\((.+)\)\s*[.،!؟؛]?$/);
  if (paren?.[1]) return paren[1].trim();
  return t;
}

function detectEffectTag(val: string): MangaEffectKind {
  const v = val.toLowerCase().trim();
  if (v.includes("تركيز") || v.includes("radial") || v.includes("focus")) return "speed-radial";
  if (v.includes("عمود") || v.includes("vertical") || v.includes("سقوط")) return "speed-vertical";
  if (v.includes("انفجار") || v.includes("impact") || v.includes("صدمة")) return "impact-burst";
  if (v.includes("إطار") || v.includes("داكن") || v.includes("frame") || v.includes("ظلام")) return "dark-frame";
  if (v.includes("نقاط") || v.includes("تون") || v.includes("screentone") || v.includes("halftone")) return "screentone";
  return "none";
}

function detectGutterTag(val: string): NonNullable<StoryboardPanel["gutterAfter"]> {
  const v = val.toLowerCase().trim();
  if (v.includes("درام") || v.includes("طويل") || v.includes("dramatic")) return "dramatic";
  if (v.includes("ضيق") || v.includes("سريع") || v.includes("tight")) return "tight";
  if (v.includes("بدون") || v.includes("متصل") || v.includes("none")) return "none";
  return "normal";
}

function inferCameraAngleFromArabic(text: string): string {
  const t = text.toLowerCase();
  if (/منخفضة|سفلية|من الأسفل|نحو الأعلى|low[-_\s]?angle/i.test(t)) return "زاوية منخفضة";
  if (/علوية|من الأعلى|من فوق|نظرة طائر|high[-_\s]?angle|top[-_\s]?down/i.test(t)) return "زاوية علوية";
  if (/فوق الكتف|من خلف كتف|ots|over[-_\s]?the[-_\s]?shoulder/i.test(t)) return "فوق الكتف (OTS)";
  if (/من الخلف|ظهره|خلفية|rear/i.test(t)) return "من الخلف";
  if (/جانبية|بروفايل|side/i.test(t)) return "جانبية (Profile)";
  return "مستوى العين";
}

function inferShotTypeFromArabic(text: string): string {
  const t = text.toLowerCase();
  if (/قريبة جدًا|لقطة ماكرو|حدقتا|عينيه|أصابع|extreme[-_\s]?close|\becu\b/i.test(t)) {
    return "لقطة قريبة جدًا (ECU)";
  }
  if (/لقطة مقربة|عن قرب|مقربة|تفصيل|وجهه|وجهها|ساعة الجيب|الأرضية|close[-_\s]?up|\bcu\b/i.test(t)) {
    return "لقطة قريبة (CU)";
  }
  if (/واسعة|تأسيسية|عريضة|بانوراما|wide|establishing/i.test(t)) {
    return "لقطة واسعة (WS)";
  }
  if (/كاملة|من الرأس|جسده الكامل|full[-_\s]?body/i.test(t)) {
    return "لقطة كاملة (FS)";
  }
  return "لقطة متوسطة (MS)";
}

/**
 * Separates inline dialogue like `طارق: «يوسف! هل أنت هنا؟»` or `يهتف طارق: "توقف!"`
 * out of visual action lines so diffusion models never receive spoken words in `action`.
 */
export function extractInlineSpeechFromActionLine(rawLine: string): {
  visualLine: string;
  extractedBubbles: ParsedScriptBubble[];
} {
  let working = (rawLine || "").trim();
  const extractedBubbles: ParsedScriptBubble[] = [];

  // Match `Speaker: «quote»` or `Verb Speaker: "quote"`
  const speakerQuoteRe =
    /(?:^|[،.\s])((?:(?:يقول|تقول|يهتف|تهتف|ينادي|تنادي|يهمس|تهمس|يصرخ|تصرخ)\s+)?[^\s:،.«"“]{2,18})\s*[:：]\s*[«"“]([^»"”]{2,220})[»"”]/gu;
  working = working.replace(speakerQuoteRe, (_full, rawSpk: string, rawSpeech: string) => {
    const cleanSpk = rawSpk
      .replace(/^(?:ثم|بينما|و|ف|يقول|تقول|يهتف|تهتف|ينادي|تنادي|يهمس|تهمس|يصرخ|تصرخ)\s+/i, "")
      .trim();
    const isMonologue = /^(?:مونولوج|فكرة|داخلي|thought|monologue)$/i.test(cleanSpk);
    const isNarration = /^(?:الراوي|سرد|narrator)$/i.test(cleanSpk);
    const speechText = rawSpeech.trim();
    if (speechText) {
      extractedBubbles.push({
        kind: isMonologue ? "thought" : isNarration ? "narration" : "speech",
        speaker: isMonologue ? "" : isNarration ? "الراوي" : cleanSpk,
        text: speechText,
        bubbleStyle: /!{2,}|يصرخ|يهتف/.test(`${rawSpk} ${speechText}`)
          ? "shout"
          : /يهمس|همس/.test(rawSpk)
            ? "whisper"
            : "classic",
      });
    }
    return " ";
  });

  // Also strip any bare standalone quoted speech «...» left inside visual action
  working = working.replace(/[«"“]([^»"”]{2,220})[»"”]/gu, (_full, speech: string) => {
    const s = speech.trim();
    if (s && extractedBubbles.every((b) => b.text !== s)) {
      extractedBubbles.push({
        kind: "speech",
        speaker: "",
        text: s,
        bubbleStyle: /!{2,}/.test(s) ? "shout" : "classic",
      });
    }
    return " ";
  });

  const visualLine = working
    .replace(/\s{2,}/g, " ")
    .replace(/^[،.\-:\s]+|[،:\s]+$/g, "")
    .trim();

  return { visualLine, extractedBubbles };
}

/**
 * Parses a comic/manhwa script using the open-source MIT `fountain-js` parser
 * extended with Arabic webtoon directives (panels, [اللوحة N], المكان, الوصف البصري, مونولوج, shot/camera tags, SFX, narration, voice hints).
 */
export function parseComicScript(rawText: string): ParsedComicScript {
  const rawNormalized = (rawText || "")
    .replace(/\r\n/g, "\n")
    // Ensure inline `النبضة 2:` or `النَّبْضَة 1 (الساعة 23:54):` start on their own panel line
    .replace(
      /([^\n \t])[ \t]+((?:\*{0,2})?(?:ال)?ن[ّ]?بضة\s*(?:رقم\s*)?\d+(?:\s*\([^)]+\))?\s*[:：])/g,
      "$1\n$2",
    );
  const source = rawNormalized;
  const fountain = new Fountain();
  let fountainTokens: Token[] = [];
  try {
    const parsed = fountain.parse(source, true);
    fountainTokens = Array.isArray(parsed.tokens) ? parsed.tokens : [];
  } catch {
    fountainTokens = [];
  }

  const lines = source.split("\n");
  const panels: ParsedScriptPanel[] = [];
  let sceneIndex = 1;
  let current: ParsedScriptPanel | null = null;
  let pendingSpeaker = "";
  let pendingHint = "";

  const ensurePanel = () => {
    if (!current) {
      current = {
        sceneIndex,
        panelNumber: panels.length + 1,
        title: `لوحة ${panels.length + 1}`,
        shotType: "لقطة متوسطة (MS)",
        cameraAngle: "مستوى العين",
        lighting: "إضاءة درامية متوازنة",
        mangaEffect: "none",
        gutterAfter: "normal",
        actionLines: [],
        bubbles: [],
      };
      panels.push(current);
    }
    return current;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Chapter / Cold-open heading: e.g. `الفصل الأول — الخطاف الافتتاحي.`
    if (
      panels.length === 0 &&
      /^(?:\*{0,2})?(?:ال)?فصل\s+[^\n]{1,50}(?:الخطاف\s*الافتتاحي|[—\-–])/i.test(line)
    ) {
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Scene heading: # المشهد ... OR INT./EXT. OR [المشهد 1: ...]
    if (
      /^#\s+/.test(line) ||
      /^\[?\s*(INT\.|EXT\.|INT\/EXT\.|مشهد\s*\d+|المشهد\s*\d+)(?=[\s:\-\]—–]|$)/i.test(line)
    ) {
      if (panels.length > 0 && (/^#\s+/.test(line) || /^\[?\s*(?:ال)?مشهد\s*\d+/i.test(line))) {
        sceneIndex += 1;
      }
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Numbered visual beat line: e.g. `النبضة 1 (الساعة 23:54): يدلف طارق...` or `النبضة 5 (المشهد الثاني - 23:58): يقف...`
    const beatMatch = line.match(
      /^(?:\*{0,2}\s*)?(?:ال)?ن[ّ]?بضة\s*(?:رقم\s*)?(\d+)(?:\s*\(([^)]+)\))?\s*[:：]\s*(.*)$/i,
    );
    if (beatMatch) {
      const beatNum = beatMatch[1];
      const beatTag = (beatMatch[2] || "").trim();
      const beatBodyRaw = (beatMatch[3] || "").trim();
      const separated = extractInlineSpeechFromActionLine(beatBodyRaw);
      const beatBody = separated.visualLine || beatBodyRaw;
      const sceneTagNum = beatTag.match(/(?:المشهد|مشهد)\s*(?:الثاني|الثالث|الرابع|الخامس|\d+)/i)?.[0];
      if (sceneTagNum) {
        if (/الثاني|2/.test(sceneTagNum)) sceneIndex = Math.max(sceneIndex, 2);
        else if (/الثالث|3/.test(sceneTagNum)) sceneIndex = Math.max(sceneIndex, 3);
        else if (/الرابع|4/.test(sceneTagNum)) sceneIndex = Math.max(sceneIndex, 4);
        else if (/الخامس|5/.test(sceneTagNum)) sceneIndex = Math.max(sceneIndex, 5);
      }
      const inferredMode = inferTimelineMode(undefined, `${beatTag} ${beatBody}`);
      const cleanTimelineLabel =
        inferredMode !== "present" && beatTag
          ? beatTag.replace(/(?:المشهد|مشهد)\s*(?:الثاني|الثالث|الرابع|الخامس|\d+)\s*[-–—]?\s*/i, "").trim() || beatTag
          : undefined;
      current = {
        sceneIndex,
        panelNumber: panels.length + 1,
        title: beatTag ? `النبضة ${beatNum} (${beatTag})` : `النبضة ${beatNum}`,
        ...(inferredMode !== "present" ? { timelineMode: inferredMode } : {}),
        ...(cleanTimelineLabel ? { timelineLabel: cleanTimelineLabel } : {}),
        shotType: inferShotTypeFromArabic(beatBody),
        cameraAngle: inferCameraAngleFromArabic(beatBody),
        lighting:
          inferredMode === "flashback"
            ? "إضاءة ذاكرة دافئة مع ضبابية عنبرية"
            : inferredMode === "future"
              ? "إضاءة استشراف حادة عالية التباين"
              : /باردة|ليلي|معتم|ظلام|ضباب/i.test(beatBody)
                ? "إضاءة ليلية باردة مع تباين ظلال"
                : "إضاءة درامية متوازنة",
        mangaEffect: "none",
        gutterAfter: inferredMode !== "present" ? "dramatic" : "normal",
        actionLines: beatBody ? [beatBody] : [],
        bubbles: separated.extractedBubbles,
      };
      panels.push(current);
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Panel heading: ## لوحة ... OR === لوحة === OR [اللوحة 1] OR اللوحة 1: OR PANEL N
    const panelMatch =
      line.match(/^##+\s*(.+)$/) ||
      line.match(/^===\s*(.+?)\s*===?$/) ||
      line.match(
        /^(?:\*{0,2}\s*)?(?:\[)?\s*(?:ال)?(?:لوحة|PANEL)\s*(?:رقم\s*)?\d+(?:\s*[:\-–—]\s*(.+?))?\s*(?:\])?(?:\s*\*{0,2})[:：]?$/i,
      );
    if (panelMatch) {
      current = {
        sceneIndex,
        panelNumber: panels.length + 1,
        title: (panelMatch[1] || line.replace(/^\[|\]$/g, "")).trim() || `لوحة ${panels.length + 1}`,
        shotType: "لقطة متوسطة (MS)",
        cameraAngle: "مستوى العين",
        lighting: "إضاءة درامية متوازنة",
        mangaEffect: "none",
        gutterAfter: "normal",
        actionLines: [],
        bubbles: [],
      };
      panels.push(current);
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Bracket directives: [لقطة: ...] [كاميرا: ...] [إضاءة: ...] [مؤثر: ...] [فاصل: ...] [SFX: ...] [المكان: ...]
    if (line.includes("[") && line.includes("]")) {
      const p = ensurePanel();
      let consumed = false;
      const tags = Array.from(line.matchAll(/\[([^\]]+)\]/g));
      for (const m of tags) {
        const inner = m[1].trim();
        const colonIdx = inner.search(/[:：]/);
        if (colonIdx !== -1) {
          const key = inner.slice(0, colonIdx).trim().toLowerCase();
          const val = inner.slice(colonIdx + 1).trim();
          if (key === "sfx" || key === "مؤثر صوتي" || key === "صوت") {
            p.bubbles.push({ kind: "sfx", speaker: "", text: val, palette: "amber" });
            consumed = true;
          } else if (key === "المكان" || key === "مكان" || key === "الموقع" || key === "location") {
            p.locationName = val;
            consumed = true;
          } else if (key === "لقطة" || key === "اللقطة" || key === "shot") {
            p.shotType = val;
            consumed = true;
          } else if (key === "كاميرا" || key === "الكاميرا" || key === "angle" || key === "زاوية" || key === "الزاوية") {
            p.cameraAngle = val;
            consumed = true;
          } else if (key === "إضاءة" || key === "الإضاءة" || key === "اضاءة" || key === "light") {
            p.lighting = val;
            consumed = true;
          } else if (key === "مؤثر" || key === "effect" || key === "حركة") {
            p.mangaEffect = detectEffectTag(val);
            consumed = true;
          } else if (key === "فاصل" || key === "gutter") {
            p.gutterAfter = detectGutterTag(val);
            consumed = true;
          } else if (key === "زمن" || key === "الخط الزمني" || key === "timeline") {
            const tm = inferTimelineMode(undefined, val);
            p.timelineMode = tm;
            p.timelineLabel = val;
            consumed = true;
          } else if (key === "تغير المظهر" || key === "فارق المظهر" || key === "delta") {
            p.temporalStateDelta = val;
            consumed = true;
          }
        }
      }
      if (consumed) continue;
    }

    // Narration line: > text
    if (line.startsWith(">")) {
      const p = ensurePanel();
      const txt = line.replace(/^>+\s*/, "").trim();
      if (txt) {
        p.bubbles.push({ kind: "narration", speaker: "الراوي", text: txt });
      }
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Parenthetical standing alone after speaker cue
    if (/^\([^)]+\)$/.test(line) && pendingSpeaker) {
      pendingHint = line.slice(1, -1).trim();
      continue;
    }

    // Arabic / Fountain inline colon line: check metadata keys BEFORE character dialogue
    const colonMatch = line.match(/^([^\s:،.][^:：]{0,28})[:：]\s*(.*)$/);
    if (colonMatch) {
      const rawKey = colonMatch[1].replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
      const normKey = rawKey.toLowerCase();
      const rawVal = (colonMatch[2] || "").trim();

      // 1. Structured Location / Setting directive (NEVER treat as character speech)
      if (/^(?:المكان|مكان|الموقع|موقع|بيئة المشهد|مكان الحدث|location|setting)$/i.test(normKey)) {
        const p = ensurePanel();
        const cleanedLoc = rawVal.replace(/[.،]+$/, "").trim();
        if (cleanedLoc) {
          p.locationName = cleanedLoc;
          if (/ليل|منتصف الليل|غسق|فجر|ظلام/.test(cleanedLoc) && p.lighting === "إضاءة درامية متوازنة") {
            p.lighting = cleanedLoc.includes("منتصف الليل") || cleanedLoc.includes("ليل")
              ? "إضاءة ليلية باردة مع تباين ظلال"
              : p.lighting;
          }
        }
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 2. Structured Visual Action directive (NEVER treat as character speech)
      if (/^(?:الوصف البصري|وصف بصري|الوصف|وصف المشهد|المشهد البصري|الحركة|الفعل|visual|action|description)$/i.test(normKey)) {
        const p = ensurePanel();
        if (rawVal) {
          const separated = extractInlineSpeechFromActionLine(rawVal);
          const cleanVisual = separated.visualLine || rawVal;
          p.actionLines.push(cleanVisual);
          if (separated.extractedBubbles.length > 0) {
            p.bubbles.push(...separated.extractedBubbles);
          }
          const inferredShot = inferShotTypeFromArabic(cleanVisual);
          if (inferredShot !== "لقطة متوسطة (MS)" || p.shotType === "لقطة متوسطة (MS)") {
            p.shotType = inferredShot;
          }
          const inferredAngle = inferCameraAngleFromArabic(cleanVisual);
          if (inferredAngle !== "مستوى العين") {
            p.cameraAngle = inferredAngle;
          }
        }
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 3. Inline shot/camera/lighting/effect/gutter directives
      if (/^(?:اللقطة|لقطة|حجم اللقطة|shot)$/i.test(normKey)) {
        if (rawVal) ensurePanel().shotType = rawVal;
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }
      if (/^(?:الكاميرا|كاميرا|الزاوية|زاوية|angle|camera)$/i.test(normKey)) {
        if (rawVal) ensurePanel().cameraAngle = rawVal;
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }
      if (/^(?:الإضاءة|إضاءة|الاضاءة|اضاءة|lighting)$/i.test(normKey)) {
        if (rawVal) ensurePanel().lighting = rawVal;
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }
      if (/^(?:المؤثر|مؤثر|effect)$/i.test(normKey)) {
        if (rawVal) ensurePanel().mangaEffect = detectEffectTag(rawVal);
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }
      if (/^(?:الفاصل|فاصل|gutter)$/i.test(normKey)) {
        if (rawVal) ensurePanel().gutterAfter = detectGutterTag(rawVal);
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 4. SFX directive
      if (/^(?:مؤثر صوتي|مؤثر\s*صوتي|صوت|sfx)$/i.test(normKey)) {
        if (rawVal) ensurePanel().bubbles.push({ kind: "sfx", speaker: "", text: rawVal, palette: "amber" });
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 5. Narration directive
      if (/^(?:الراوي|سرد|راوي|راوٍ|تعليق|narrator|narration|caption)$/i.test(normKey)) {
        if (rawVal) {
          ensurePanel().bubbles.push({
            kind: "narration",
            speaker: "الراوي",
            text: cleanMonologueOrBracketText(rawVal),
          });
        }
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 6. Monologue / internal thought directive (e.g. `مونولوج: (السكون هنا يبعث على الريبة).`)
      if (/^(?:مونولوج|مونولوج داخلي|تفكير|فكرة|خواطر|همس داخلي|monologue|thought|internal)$/i.test(normKey)) {
        const thoughtText = cleanMonologueOrBracketText(rawVal);
        if (thoughtText) {
          ensurePanel().bubbles.push({
            kind: "thought",
            speaker: "",
            text: thoughtText,
          });
        }
        pendingSpeaker = "";
        pendingHint = "";
        continue;
      }

      // 7. Character dialogue (`طارق: (همس) نص...` or `طارق: (همس)` or `طارق: نص...`)
      if (!rawVal) {
        pendingSpeaker = rawKey;
        pendingHint = "";
        continue;
      }

      const hintSplit = rawVal.match(/^\(([^)]+)\)\s*(.*)$/);
      if (hintSplit) {
        const candidateHint = hintSplit[1].trim();
        const remainder = (hintSplit[2] || "").trim();
        if (!remainder && !isRecognizedVoiceHint(candidateHint)) {
          // Whole line is parenthetical speech/thought like `طارق: (لن أسمح بمروره).`
          ensurePanel().bubbles.push({
            kind: "speech",
            speaker: rawKey,
            text: candidateHint,
            bubbleStyle: "classic",
          });
          pendingSpeaker = "";
          pendingHint = "";
          continue;
        }
        if (!remainder && isRecognizedVoiceHint(candidateHint)) {
          pendingSpeaker = rawKey;
          pendingHint = candidateHint;
          continue;
        }
        if (remainder && isRecognizedVoiceHint(candidateHint)) {
          const mapped = detectBubbleHint(candidateHint);
          ensurePanel().bubbles.push({
            kind: mapped.kind,
            speaker: rawKey,
            text: remainder,
            bubbleStyle: mapped.bubbleStyle,
            palette: mapped.palette,
          });
          pendingSpeaker = "";
          pendingHint = "";
          continue;
        }
      }

      ensurePanel().bubbles.push({
        kind: "speech",
        speaker: rawKey,
        text: rawVal,
        bubbleStyle: "classic",
      });
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Dialogue continuation right after `SPEAKER:` cue line
    if (pendingSpeaker) {
      const mapped = detectBubbleHint(pendingHint);
      ensurePanel().bubbles.push({
        kind: mapped.kind,
        speaker: pendingSpeaker,
        text: cleanMonologueOrBracketText(line),
        bubbleStyle: mapped.bubbleStyle,
        palette: mapped.palette,
      });
      pendingSpeaker = "";
      pendingHint = "";
      continue;
    }

    // Otherwise treat as visual action line inside the panel (strip inline quoted speech into bubbles)
    const targetPanelForAction = ensurePanel();
    const separatedLine = extractInlineSpeechFromActionLine(line);
    if (separatedLine.visualLine) {
      targetPanelForAction.actionLines.push(separatedLine.visualLine);
    }
    if (separatedLine.extractedBubbles.length > 0) {
      targetPanelForAction.bubbles.push(...separatedLine.extractedBubbles);
    }
  }

  const allBubbles = panels.flatMap((p) => p.bubbles);
  const dialogueCount = allBubbles.filter((b) => b.kind === "speech").length;
  const thoughtCount = allBubbles.filter((b) => b.kind === "thought").length;
  const narrationCount = allBubbles.filter((b) => b.kind === "narration").length;
  const sfxCount = allBubbles.filter((b) => b.kind === "sfx").length;
  const wordCount = allBubbles.reduce(
    (sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length,
    0,
  );
  const bubbleTotal = Math.max(1, dialogueCount + thoughtCount + narrationCount);

  return {
    fountainTokens,
    panels,
    stats: {
      panelCount: panels.length,
      dialogueCount,
      thoughtCount,
      narrationCount,
      sfxCount,
      wordCount,
      avgWordsPerBubble: Math.round((wordCount / bubbleTotal) * 10) / 10,
      estimatedScrollScreens: Math.max(1, Math.round(panels.length * 1.15)),
    },
  };
}

function normalizeScriptLocKey(s: string): string {
  return (s || "")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s*[-–—]\s*(?:ليل|منتصف الليل|صباح|نهار|غسق|مساء|فجر).*$/i, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function stripQuotesAndAbsenceForScriptMatch(raw: string): string {
  return (raw || "")
    .replace(/[«"“][^»"”]{1,260}[»"”]/gu, " ")
    .replace(
      /(?:اختفاء|غياب|فقدان|لم\s+يجد|لا\s+أثر\s+لـ?|يبحث\s+عن|بحث\s+عن|يسأل\s+عن|يتساءل\s+عن|أين)\s+[^\n،.؛!?]{1,36}/gi,
      " ",
    )
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Converts parsed Fountain-JS comic script panels into studio StoryboardPanel records
 * with balanced vertical-scroll manhwa bubble coordinates and automatic tail alternation.
 */
export function scriptPanelsToStoryboard(
  parsedPanels: ParsedScriptPanel[],
  characters: CharacterEntry[],
  environments: EnvironmentEntry[],
  startingOrderIndex = 1,
): StoryboardPanel[] {
  const now = Date.now();
  return parsedPanels.map((sp, idx) => {
    const cleanActionLines = sp.actionLines
      .map((l) => extractInlineSpeechFromActionLine(l).visualLine || l)
      .filter(Boolean);
    const visualOnlyAction = stripQuotesAndAbsenceForScriptMatch(cleanActionLines.join(" "));
    const onCameraSpeakers = sp.bubbles
      .filter(
        (b) =>
          b.kind === "speech" &&
          b.speaker &&
          !/الراوي|سرد|هاتف|جوال|مكالمة|إذاعة|سماعة|صوت\s+خارج|offscreen|phone|radio|narrator/i.test(
            `${b.speaker} ${b.text.slice(0, 32)}`,
          ),
      )
      .map((b) => b.speaker)
      .join(" ");

    const scoredChars = characters
      .map((c) => {
        const first = c.canonicalName.split(/\s+/)[0] || "";
        const terms = [c.canonicalName, ...(c.aliases || []), ...(first.length >= 2 ? [first] : [])].filter(
          (t) => t.length >= 2,
        );
        let earliestIdx = Number.POSITIVE_INFINITY;
        let visualMatches = 0;
        for (const t of terms) {
          const pos = visualOnlyAction.indexOf(t);
          if (pos !== -1) {
            visualMatches += 1;
            if (pos < earliestIdx) earliestIdx = pos;
          }
        }
        const speakerMatch = terms.some((t) => onCameraSpeakers.includes(t));
        if (visualMatches === 0 && !speakerMatch) return null;
        return {
          id: c.id,
          score: (visualMatches > 0 ? 100 : 0) + (speakerMatch ? 30 : 0) - Math.min(80, earliestIdx * 0.25),
        };
      })
      .filter((x): x is { id: string; score: number } => x !== null)
      .sort((a, b) => b.score - a.score);
    const matchedCharIds = scoredChars.map((s) => s.id);

    const joinedTextForLoc = `${sp.locationName || ""} ${visualOnlyAction}`;
    const spLocNorm = normalizeScriptLocKey(sp.locationName || "");
    const matchedEnv =
      (spLocNorm
        ? environments.find((e) => {
            const envNorm = normalizeScriptLocKey(e.name);
            return (
              envNorm === spLocNorm ||
              (envNorm.length >= 5 && spLocNorm.includes(envNorm)) ||
              (spLocNorm.length >= 5 && envNorm.includes(spLocNorm))
            );
          })
        : undefined) ||
      environments.find((e) => joinedTextForLoc.includes(e.name)) ||
      environments[0];

    const actionText =
      cleanActionLines.join(" ").trim() || sp.title || `لقطة ${startingOrderIndex + idx}`;

    const rawBubbles: DialogueBubble[] = sp.bubbles.slice(0, 4).map((b, bi) => {
      const isRight = bi % 2 === 0;
      const baseTop = b.kind === "narration" ? 6 + bi * 20 : 10 + bi * 24;
      return {
        id: `bub-fnt-${now}-${idx}-${bi}`,
        kind: b.kind,
        speaker: b.speaker,
        text: b.text,
        xPercent: b.kind === "narration" ? 10 : isRight ? 40 : 6,
        yPercent: Math.min(76, baseTop),
        widthPercent: b.kind === "sfx" ? 42 : b.kind === "narration" ? 76 : 52,
        tail: b.kind === "speech" ? (isRight ? "right" : "left") : b.kind === "thought" ? "center" : "none",
        fontSize: b.kind === "sfx" ? "lg" : "md",
        bubbleStyle: b.bubbleStyle || (b.kind === "speech" ? "classic" : undefined),
        palette: b.palette || (b.kind === "narration" ? "amber" : "auto"),
        rotation: b.kind === "sfx" ? -7 : 0,
      };
    });
    const bubbles = assignDynamicBubbleStylesForPanel({
      bubbles: rawBubbles,
      action: actionText,
      colorMood: "درامي متوازن",
      lighting: sp.lighting,
      shotType: sp.shotType,
      timelineMode: sp.timelineMode,
    });

    return {
      id: `pan-fnt-${now}-${idx}`,
      sceneIndex: sp.sceneIndex || 1,
      orderIndex: startingOrderIndex + idx,
      shotType: sp.shotType,
      cameraAngle: sp.cameraAngle,
      blockingAxis: "ثابت — يسار إلى يمين",
      action: actionText,
      priorState: "حالة البداية",
      resultingState: "تقدّم المشهد",
      lighting: sp.lighting,
      colorMood: "درامي متوازن",
      environmentId: matchedEnv?.id || "",
      characterIds: matchedCharIds,
      outfitNotes: "",
      exclusions: "multiple views, duplicate character, split frame, watermark",
      englishVisualPrompt: `Korean webtoon keyframe illustration, ${sp.shotType}, ${sp.cameraAngle}, ${sp.lighting}. ${sp.locationName ? `${sp.locationName}. ` : ""}${visualOnlyAction || actionText}. Pure textless artwork, clean uncluttered upper negative space.`,
      imageUrl: null,
      panelFormat: "vertical",
      gutterAfter: sp.gutterAfter,
      mangaEffect: sp.mangaEffect,
      seed: 100000 + ((now + idx * 7919) % 890000),
      modelUsed: "مستورد من سكربت Fountain-JS",
      workflowVersion: "wf-fountain-v1",
      approvalStatus: "pending",
      ...(sp.timelineMode ? { timelineMode: sp.timelineMode } : {}),
      ...(sp.timelineLabel ? { timelineLabel: sp.timelineLabel } : {}),
      ...(sp.temporalStateDelta ? { temporalStateDelta: sp.temporalStateDelta } : {}),
      bubbles,
    };
  });
}

/**
 * Exports a chapter's existing storyboard panels and dialogue bubbles back into
 * clean, portable Fountain comic script syntax.
 */
export function exportChapterToFountain(
  project: StudioProject,
  chapter: ChapterEntry,
): string {
  const lines: string[] = [
    `Title: ${project.title} — الفصل ${chapter.number}: ${chapter.title}`,
    `Format: Korean Vertical Webtoon (${chapter.standardSize || "vertical-1080x1920"})`,
    `Style: ${project.styleProfile.name}`,
    "",
  ];

  let lastScene = -1;
  chapter.panels.forEach((p) => {
    if (p.sceneIndex !== lastScene) {
      lines.push(`# المشهد ${p.sceneIndex}`);
      lines.push("");
      lastScene = p.sceneIndex;
    }
    lines.push(`## لوحة ${p.orderIndex}`);
    const tags: string[] = [];
    if (p.shotType) tags.push(`[لقطة: ${p.shotType}]`);
    if (p.cameraAngle) tags.push(`[كاميرا: ${p.cameraAngle}]`);
    if (p.lighting) tags.push(`[إضاءة: ${p.lighting}]`);
    if (p.mangaEffect && p.mangaEffect !== "none") {
      const effLabel =
        p.mangaEffect === "speed-radial"
          ? "تركيز"
          : p.mangaEffect === "speed-vertical"
            ? "عمودي"
            : p.mangaEffect === "impact-burst"
              ? "انفجار"
              : p.mangaEffect === "dark-frame"
                ? "إطار داكن"
                : "نقاط تون";
      tags.push(`[مؤثر: ${effLabel}]`);
    }
    if (p.gutterAfter && p.gutterAfter !== "normal") {
      const gLabel =
        p.gutterAfter === "dramatic"
          ? "درامي"
          : p.gutterAfter === "tight"
            ? "ضيق"
            : "بدون";
      tags.push(`[فاصل: ${gLabel}]`);
    }
    if (p.timelineLabel || (p.timelineMode && p.timelineMode !== "present")) {
      tags.push(`[زمن: ${p.timelineLabel || p.timelineMode}]`);
    }
    if (p.temporalStateDelta) {
      tags.push(`[تغير المظهر: ${p.temporalStateDelta}]`);
    }
    if (tags.length > 0) lines.push(tags.join(" "));
    if (p.action) lines.push(p.action);
    p.bubbles.forEach((b) => {
      if (b.kind === "sfx") {
        lines.push(`[SFX: ${b.text}]`);
      } else if (b.kind === "narration") {
        lines.push(`> ${b.text}`);
      } else if (b.kind === "thought") {
        lines.push(`${b.speaker || "الشخصية"}: (فكرة) ${b.text}`);
      } else {
        const hint =
          b.bubbleStyle === "shout"
            ? "(صرخة) "
            : b.bubbleStyle === "whisper"
              ? "(همس) "
              : b.bubbleStyle === "electronic"
                ? "(تقني) "
                : b.bubbleStyle === "dark"
                  ? "(داكن) "
                  : "";
        lines.push(`${b.speaker || "الشخصية"}: ${hint}${b.text}`);
      }
    });
    lines.push("");
  });

  return lines.join("\n");
}
