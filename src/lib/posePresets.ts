import type { PoseActorBlueprint, PoseBlueprint, PoseJointPoint } from "../types/studio";

export interface PosePresetSpec {
  id: string;
  labelAr: string;
  category: "calm" | "action" | "investigate" | "dialogue" | "dramatic";
  recommendedFrames: PoseBlueprint["frame"][];
  facing: NonNullable<PoseActorBlueprint["facing"]>;
  poseDirectiveEn: string;
  defaultLeftHand: string;
  defaultRightHand: string;
  keywords: RegExp;
  /** Normalized full-body joints (0..1000) centered around cx=500; adapted per frame at build time. */
  jointsOffset: {
    head: PoseJointPoint;
    neck: PoseJointPoint;
    lShoulder: PoseJointPoint;
    rShoulder: PoseJointPoint;
    lElbow: PoseJointPoint;
    lWrist: PoseJointPoint;
    rElbow: PoseJointPoint;
    rWrist: PoseJointPoint;
    hip: PoseJointPoint;
    lKnee: PoseJointPoint;
    rKnee: PoseJointPoint;
    lAnkle: PoseJointPoint;
    rAnkle: PoseJointPoint;
  };
}

export interface HandTaskPreset {
  id: string;
  labelAr: string;
  directiveEn: string;
}

export const HAND_TASK_PRESETS: HandTaskPreset[] = [
  { id: "relaxed-side", labelAr: "مسترخية بجانب الجسم", directiveEn: "relaxed naturally at side, five separated fingers" },
  { id: "pocket", labelAr: "داخل الجيب", directiveEn: "tucked cleanly inside coat pocket, wrist visible" },
  { id: "hold-chest", labelAr: "تمسك بمقتنى قرب الصدر", directiveEn: "firmly holding the key prop near chest height with natural thumb wrap" },
  { id: "hold-eye", labelAr: "ترفع مقتنى للمعاينة", directiveEn: "holding the object steady at eye level for close inspection, clear silhouette" },
  { id: "point-forward", labelAr: "تشير نحو هدف", directiveEn: "extended gently pointing toward focal target with clean palm line" },
  { id: "chin-think", labelAr: "على الذقن (تفكير)", directiveEn: "resting lightly against chin in quiet thought, clear wrist angle" },
  { id: "braced-wall", labelAr: "مسندة على جدار أو طاولة", directiveEn: "planted flat on nearby wall or desk surface with realistic contact shadow" },
  { id: "grip-collar", labelAr: "تعدل الياقة / المعطف", directiveEn: "adjusting coat lapel or collar naturally with clear fingers" },
  { id: "shield-face", labelAr: "مرتفعة لحماية أو تردد", directiveEn: "raised partway near shoulder in guarded hesitation, away from face center" },
  { id: "empty-open", labelAr: "مفتوحة بإيماءة حوار", directiveEn: "open palm gesturing slightly mid-conversation, away from torso overlap" },
];

export const POSE_PRESETS: PosePresetSpec[] = [
  {
    id: "calm-three-quarter",
    labelAr: "وقفة 3/4 هادئة ومتزنة",
    category: "calm",
    recommendedFrames: ["medium", "full", "wide"],
    facing: "3/4-right",
    poseDirectiveEn: "Relaxed asymmetrical three-quarter stance with weight shifted onto rear leg, slight shoulder tilt, calm chin angle",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "pocket",
    keywords: /stand|wait|calm|quiet|وقوف|انتظار|هادئ|تأمل/,
    jointsOffset: {
      head: [6, 170], neck: [0, 255],
      lShoulder: [-72, 290], rShoulder: [66, 298],
      lElbow: [-100, 428], lWrist: [-92, 558],
      rElbow: [96, 434], rWrist: [62, 535],
      hip: [-4, 540], lKnee: [-48, 725], rKnee: [46, 722],
      lAnkle: [-56, 912], rAnkle: [44, 906],
    },
  },
  {
    id: "inspect-prop-chest",
    labelAr: "فحص مقتنى قرب الصدر",
    category: "investigate",
    recommendedFrames: ["close-up", "medium"],
    facing: "3/4-left",
    poseDirectiveEn: "Focused leaning torso angled three-quarter left, head tilted gently downward toward the single held prop at chest level",
    defaultLeftHand: "hold-chest",
    defaultRightHand: "relaxed-side",
    keywords: /hold|watch|clock|phone|ticket|paper|photo|key|inspect|يمسك|يفحص|ساعة|هاتف|تذكرة|ورقة|مفتاح|صورة|دليل/,
    jointsOffset: {
      head: [-10, 176], neck: [0, 260],
      lShoulder: [-74, 296], rShoulder: [70, 294],
      lElbow: [-108, 412], lWrist: [-34, 388],
      rElbow: [98, 432], rWrist: [86, 558],
      hip: [0, 545], lKnee: [-44, 728], rKnee: [48, 728],
      lAnkle: [-50, 912], rAnkle: [52, 910],
    },
  },
  {
    id: "inspect-eye-level",
    labelAr: "رفع دليل لمستوى العين",
    category: "investigate",
    recommendedFrames: ["close-up", "medium"],
    facing: "3/4-right",
    poseDirectiveEn: "Measured investigative posture, one arm lifted cleanly in front of eye line holding the single clue without blocking the eyes",
    defaultLeftHand: "hold-eye",
    defaultRightHand: "relaxed-side",
    keywords: /raise|lift|clue|evidence|lens|lamp|lantern|flashlight|يرفع|مصباح|فانوس|كشاف|يكشف/,
    jointsOffset: {
      head: [12, 172], neck: [0, 256],
      lShoulder: [-68, 292], rShoulder: [74, 296],
      lElbow: [-122, 376], lWrist: [-58, 262],
      rElbow: [96, 435], rWrist: [88, 560],
      hip: [0, 544], lKnee: [-46, 728], rKnee: [48, 728],
      lAnkle: [-54, 914], rAnkle: [50, 912],
    },
  },
  {
    id: "close-reaction",
    labelAr: "رد فعل قريب (رأس وكتفان)",
    category: "dialogue",
    recommendedFrames: ["close-up"],
    facing: "3/4-left",
    poseDirectiveEn: "Intimate head-and-shoulders close-up with slight neck turn, natural eye focus, clean collarbone and jacket collar framing",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "relaxed-side",
    keywords: /close|ecu|reaction|shock|surprise|stare|whisper|قريب|رد فعل|صدمة|دهشة|همس|عيون/,
    jointsOffset: {
      head: [-8, 175], neck: [0, 262],
      lShoulder: [-76, 300], rShoulder: [76, 300],
      lElbow: [-102, 438], lWrist: [-94, 565],
      rElbow: [102, 438], rWrist: [94, 565],
      hip: [0, 545], lKnee: [-46, 726], rKnee: [46, 726],
      lAnkle: [-50, 910], rAnkle: [50, 910],
    },
  },
  {
    id: "thoughtful-chin",
    labelAr: "وقفة تفكير (يد قرب الذقن)",
    category: "calm",
    recommendedFrames: ["close-up", "medium"],
    facing: "3/4-right",
    poseDirectiveEn: "Pensive three-quarter posture, head tilted slightly down with opposite shoulder relaxed and one hand lightly near chin",
    defaultLeftHand: "pocket",
    defaultRightHand: "chin-think",
    keywords: /think|wonder|doubt|puzzle|deduce|يفكر|يتأمل|شك|استنتاج|تحليل/,
    jointsOffset: {
      head: [10, 178], neck: [0, 262],
      lShoulder: [-72, 296], rShoulder: [68, 292],
      lElbow: [-96, 434], lWrist: [-64, 536],
      rElbow: [110, 404], rWrist: [32, 232],
      hip: [0, 544], lKnee: [-46, 726], rKnee: [48, 726],
      lAnkle: [-52, 910], rAnkle: [52, 912],
    },
  },
  {
    id: "walking-forward",
    labelAr: "مشي طبيعي للأمام",
    category: "action",
    recommendedFrames: ["medium", "full", "wide"],
    facing: "3/4-right",
    poseDirectiveEn: "Natural mid-stride walk forward with subtle coat sway, opposite arm and leg counter-balance, clear grounded front foot",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "relaxed-side",
    keywords: /walk|enter|exit|approach|corridor|street|يمشي|يدخل|يغادر|يقترب|ممر|شارع|رصيف/,
    jointsOffset: {
      head: [8, 168], neck: [4, 250],
      lShoulder: [-68, 286], rShoulder: [72, 292],
      lElbow: [-112, 412], lWrist: [-122, 532],
      rElbow: [108, 418], rWrist: [96, 542],
      hip: [0, 534], lKnee: [-76, 712], rKnee: [68, 724],
      lAnkle: [-104, 898], rAnkle: [88, 912],
    },
  },
  {
    id: "dynamic-run",
    labelAr: "جري واندفاع حركي",
    category: "action",
    recommendedFrames: ["full", "wide", "medium"],
    facing: "3/4-right",
    poseDirectiveEn: "Dynamic forward-leaning sprint with diagonal spine line, bent trailing knee, clean opposite-arm pump, dramatic coat trail",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "relaxed-side",
    keywords: /run|sprint|chase|dash|rush|escape|يجري|يركض|مطاردة|اندفاع|يهرب|مسرع/,
    jointsOffset: {
      head: [64, 186], neck: [36, 266],
      lShoulder: [-34, 298], rShoulder: [98, 296],
      lElbow: [-96, 392], lWrist: [-146, 344],
      rElbow: [148, 398], rWrist: [184, 336],
      hip: [-14, 526], lKnee: [-108, 696], rKnee: [96, 658],
      lAnkle: [-186, 868], rAnkle: [44, 842],
    },
  },
  {
    id: "look-back-shoulder",
    labelAr: "التفاتة حذرة فوق الكتف",
    category: "dramatic",
    recommendedFrames: ["medium", "over-shoulder", "full"],
    facing: "back",
    poseDirectiveEn: "Body angled away into background while head and eyes twist cleanly over shoulder toward camera, tense silent beat",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "grip-collar",
    keywords: /turn back|look back|over shoulder|behind|يلتفت|فوق الكتف|وراءه|خلفه|حذر|يراقب/,
    jointsOffset: {
      head: [-26, 174], neck: [0, 256],
      lShoulder: [-76, 294], rShoulder: [72, 290],
      lElbow: [-106, 428], lWrist: [-94, 558],
      rElbow: [108, 412], rWrist: [44, 294],
      hip: [8, 542], lKnee: [-42, 728], rKnee: [52, 724],
      lAnkle: [-48, 912], rAnkle: [58, 908],
    },
  },
  {
    id: "sitting-desk",
    labelAr: "جلوس هادئ على مقعد/طاولة",
    category: "dialogue",
    recommendedFrames: ["medium", "full"],
    facing: "3/4-left",
    poseDirectiveEn: "Seated upright-leaning posture with forearms cleanly clear of knees, natural bent knees resting firmly on floor shadows",
    defaultLeftHand: "braced-wall",
    defaultRightHand: "relaxed-side",
    keywords: /sit|seat|desk|table|cafe|train|bench|يجلس|جلوس|مقعد|طاولة|مكتب|مقهى|قطار/,
    jointsOffset: {
      head: [-6, 212], neck: [0, 292],
      lShoulder: [-74, 326], rShoulder: [72, 328],
      lElbow: [-110, 444], lWrist: [-44, 494],
      rElbow: [104, 448], rWrist: [62, 502],
      hip: [4, 560], lKnee: [-76, 616], rKnee: [44, 624],
      lAnkle: [-82, 842], rAnkle: [46, 848],
    },
  },
  {
    id: "crouch-inspect",
    labelAr: "انحناء/قرفصاء لفحص الأرض",
    category: "investigate",
    recommendedFrames: ["full", "medium"],
    facing: "3/4-right",
    poseDirectiveEn: "Low grounded crouch on one knee with straight back angle, one hand poised cleanly near floor clue, stable balanced boots",
    defaultLeftHand: "braced-wall",
    defaultRightHand: "point-forward",
    keywords: /crouch|kneel|floor|ground|footprint|trace|ينحني|قرفصاء|يركع|الأرض|أثر/,
    jointsOffset: {
      head: [28, 304], neck: [10, 382],
      lShoulder: [-64, 412], rShoulder: [74, 414],
      lElbow: [-96, 540], lWrist: [-58, 636],
      rElbow: [106, 546], rWrist: [112, 690],
      hip: [-20, 610], lKnee: [-72, 742], rKnee: [62, 738],
      lAnkle: [-94, 886], rAnkle: [48, 898],
    },
  },
  {
    id: "reach-door-handle",
    labelAr: "مدّ اليد نحو باب أو سطح",
    category: "investigate",
    recommendedFrames: ["medium", "full"],
    facing: "3/4-right",
    poseDirectiveEn: "Subtle forward reach with one clean extended arm toward door/gate handle while opposite shoulder counter-balances back",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "braced-wall",
    keywords: /open|push|pull|door|gate|touch|reach|يفتح|يدفع|يسحب|باب|بوابة|يلمس|يمد/,
    jointsOffset: {
      head: [18, 174], neck: [4, 256],
      lShoulder: [-72, 294], rShoulder: [72, 292],
      lElbow: [-102, 434], lWrist: [-92, 560],
      rElbow: [148, 344], rWrist: [216, 362],
      hip: [0, 540], lKnee: [-52, 728], rKnee: [54, 724],
      lAnkle: [-66, 912], rAnkle: [62, 908],
    },
  },
  {
    id: "dialogue-gesture",
    labelAr: "إيماءة حوار طبيعية",
    category: "dialogue",
    recommendedFrames: ["medium", "close-up"],
    facing: "3/4-right",
    poseDirectiveEn: "Engaged conversation posture, torso oriented toward listener with one open gesturing palm and relaxed lowered opposite arm",
    defaultLeftHand: "relaxed-side",
    defaultRightHand: "empty-open",
    keywords: /talk|speak|argue|ask|explain|conversation|يتحدث|يقول|يسأل|حوار|يشرح|يناقش/,
    jointsOffset: {
      head: [8, 172], neck: [0, 256],
      lShoulder: [-74, 292], rShoulder: [70, 294],
      lElbow: [-102, 432], lWrist: [-88, 558],
      rElbow: [122, 408], rWrist: [152, 344],
      hip: [0, 542], lKnee: [-48, 726], rKnee: [48, 726],
      lAnkle: [-54, 912], rAnkle: [52, 912],
    },
  },
  {
    id: "defensive-brace",
    labelAr: "استعداد دفاعي وتأهب",
    category: "action",
    recommendedFrames: ["medium", "full"],
    facing: "3/4-left",
    poseDirectiveEn: "Low coiled defensive stance, staggered boots, shoulders angled narrow, one forearm raised in guarded readiness",
    defaultLeftHand: "shield-face",
    defaultRightHand: "braced-wall",
    keywords: /fight|guard|dodge|block|brace|threat|danger|قتال|دفاع|تأهب|حذر|خطر|يتراجع/,
    jointsOffset: {
      head: [-14, 198], neck: [-4, 278],
      lShoulder: [-78, 314], rShoulder: [72, 318],
      lElbow: [-122, 408], lWrist: [-68, 304],
      rElbow: [116, 442], rWrist: [96, 514],
      hip: [8, 556], lKnee: [-82, 726], rKnee: [76, 718],
      lAnkle: [-112, 908], rAnkle: [108, 902],
    },
  },
  {
    id: "dramatic-low-angle",
    labelAr: "وقفة درامية بزاوية منخفضة",
    category: "dramatic",
    recommendedFrames: ["full", "wide", "medium"],
    facing: "front",
    poseDirectiveEn: "Commanding slightly low-angle heroic silhouette, shoulders square-shifted asymmetrically, crisp coat flare, steady chin",
    defaultLeftHand: "grip-collar",
    defaultRightHand: "pocket",
    keywords: /dramatic|hero|shadow|cliff|rooftop|reveal|مظلم|درامي|هيبة|كشف|ذروة|زاوية منخفضة/,
    jointsOffset: {
      head: [0, 160], neck: [0, 246],
      lShoulder: [-82, 286], rShoulder: [82, 288],
      lElbow: [-112, 396], lWrist: [-44, 294],
      rElbow: [108, 424], rWrist: [72, 536],
      hip: [0, 526], lKnee: [-62, 716], rKnee: [62, 718],
      lAnkle: [-76, 916], rAnkle: [76, 914],
    },
  },
];

export function getPosePresetById(id?: string): PosePresetSpec | undefined {
  if (!id) return undefined;
  return POSE_PRESETS.find((p) => p.id === id);
}

export function getHandTaskPresetById(id?: string): HandTaskPreset | undefined {
  if (!id) return undefined;
  return HAND_TASK_PRESETS.find((h) => h.id === id);
}

export function inferFrameFromShotType(shotType?: string): PoseBlueprint["frame"] {
  const shot = (shotType || "").toLowerCase();
  if (/extreme[-_\s]?close|ecu|close|قريب|ماكرو/.test(shot)) return "close-up";
  if (/wide|واسع|تأسيس|establishing|long/.test(shot)) return "wide";
  if (/full|كامل/.test(shot)) return "full";
  if (/shoulder|كتف/.test(shot)) return "over-shoulder";
  return "medium";
}

export function suggestPosePresetForPanel(params: {
  shotType?: string;
  action?: string;
  previousPresetId?: string;
}): PosePresetSpec {
  const frame = inferFrameFromShotType(params.shotType);
  const text = `${params.shotType || ""} ${params.action || ""}`.toLowerCase();

  // Score presets by number of keyword hits + frame fit + anti-repeat penalty
  let best = POSE_PRESETS[0];
  let bestScore = -1;
  for (const preset of POSE_PRESETS) {
    let score = 0;
    const flags = preset.keywords.flags.includes("g") ? preset.keywords.flags : `${preset.keywords.flags}g`;
    const matches = text.match(new RegExp(preset.keywords.source, flags));
    if (matches && matches.length > 0) {
      score += 6 * Math.min(3, matches.length);
      if (preset.id === "dynamic-run" && /run|sprint|chase|dash|rush|escape|يجري|يركض|مطاردة|اندفاع|يهرب/.test(text)) {
        score += 5;
      } else if (preset.id === "defensive-brace" && /fight|guard|dodge|block|brace|قتال|دفاع|تأهب/.test(text)) {
        score += 5;
      }
    }
    if (preset.recommendedFrames.includes(frame)) score += 2;
    if (params.previousPresetId && preset.id === params.previousPresetId) score -= 4;
    if (score > bestScore) {
      bestScore = score;
      best = preset;
    }
  }
  return best;
}

/**
 * Scales full-body normalized joints (0..1000) cleanly to match the panel's camera framing
 * so close-up and medium shots never place heads tiny at the top or clip awkward arms.
 */
export function adaptJointsForFrame(
  jointsOffset: PosePresetSpec["jointsOffset"],
  cx: number,
  frame: PoseBlueprint["frame"],
): PoseActorBlueprint["joints"] {
  // For close-up: zoom head/shoulders gently larger and lower; for wide: scale slightly smaller with headroom.
  const scale =
    frame === "close-up" ? 1.55 : frame === "medium" ? 1.15 : frame === "wide" ? 0.78 : 1.0;
  const anchorY = frame === "close-up" ? 210 : frame === "medium" ? 185 : frame === "wide" ? 280 : 170;
  const baseHeadY = jointsOffset.head[1];

  const tx = (pt: PoseJointPoint): PoseJointPoint => {
    const x = Math.round(Math.max(40, Math.min(960, cx + pt[0] * scale)));
    const y = Math.round(Math.max(40, Math.min(980, anchorY + (pt[1] - baseHeadY) * scale)));
    return [x, y];
  };

  return {
    head: tx(jointsOffset.head),
    neck: tx(jointsOffset.neck),
    lShoulder: tx(jointsOffset.lShoulder),
    rShoulder: tx(jointsOffset.rShoulder),
    lElbow: tx(jointsOffset.lElbow),
    lWrist: tx(jointsOffset.lWrist),
    rElbow: tx(jointsOffset.rElbow),
    rWrist: tx(jointsOffset.rWrist),
    hip: tx(jointsOffset.hip),
    lKnee: tx(jointsOffset.lKnee),
    rKnee: tx(jointsOffset.rKnee),
    lAnkle: tx(jointsOffset.lAnkle),
    rAnkle: tx(jointsOffset.rAnkle),
  };
}
