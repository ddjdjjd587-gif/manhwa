export type ImageAdapterKind =
  | "comfyui"
  | "gemini-image"
  | "cloudflare-ai"
  | "pollinations-free"
  | "openai-compatible";

export interface ImageProviderCapability {
  adapter: ImageAdapterKind;
  labelAr: string;
  maxRefs: number;
  supportsNegativePrompt: boolean;
  supportsControlNetOpenPose: boolean;
  supportsControlNetDepth: boolean;
  supportsInpaintMask: boolean;
  supportsImageGuide: boolean;
  /** True for small 4-slot edit models like flux-2-klein-4b where face + standing body cause 4-hands blending */
  riskOfDualSelfRefBlend: boolean;
  maxSafeChars: number;
  tierBadgeAr: string;
  warningAr?: string;
}

export function getImageProviderCapability(
  providerId?: string | null,
  model?: string | null,
): ImageProviderCapability {
  const id = (providerId || "").trim().toLowerCase();
  const mdl = (model || "").trim().toLowerCase();

  if (id === "comfyui") {
    return {
      adapter: "comfyui",
      labelAr: "ComfyUI (تحكم هندسي كامل)",
      maxRefs: 8,
      supportsNegativePrompt: true,
      supportsControlNetOpenPose: true,
      supportsControlNetDepth: true,
      supportsInpaintMask: true,
      supportsImageGuide: true,
      riskOfDualSelfRefBlend: false,
      maxSafeChars: 4000,
      tierBadgeAr: "احترافي + ControlNet",
    };
  }

  if (id === "gemini-image") {
    return {
      adapter: "gemini-image",
      labelAr: "Gemini Image (متعدد المراجع)",
      maxRefs: 6,
      supportsNegativePrompt: false,
      supportsControlNetOpenPose: false,
      supportsControlNetDepth: false,
      supportsInpaintMask: false,
      supportsImageGuide: true,
      riskOfDualSelfRefBlend: false,
      maxSafeChars: 3500,
      tierBadgeAr: "مراجع متعددة (حتى 6)",
    };
  }

  if (id === "cloudflare-ai") {
    const isKlein = mdl.includes("klein") || mdl.includes("flux-2");
    const isSchnell = mdl.includes("schnell");
    const isSdxl = mdl.includes("sdxl") || mdl.includes("stable-diffusion");

    if (isKlein) {
      return {
        adapter: "cloudflare-ai",
        labelAr: "Cloudflare Flux 2 Klein (4 خانات)",
        maxRefs: 4,
        supportsNegativePrompt: false,
        supportsControlNetOpenPose: false,
        supportsControlNetDepth: false,
        supportsInpaintMask: false,
        supportsImageGuide: true,
        riskOfDualSelfRefBlend: true,
        maxSafeChars: 1950,
        tierBadgeAr: "مجاني / 4 خانات",
        warningAr: "حارس تعارض المراجع مفعّل: يُحذف جسم الوقوف في اللقطات الحركية لمنع 4 أيادي.",
      };
    }

    if (isSdxl) {
      return {
        adapter: "cloudflare-ai",
        labelAr: "Cloudflare SDXL (نصي + Negative)",
        maxRefs: 0,
        supportsNegativePrompt: true,
        supportsControlNetOpenPose: false,
        supportsControlNetDepth: false,
        supportsInpaintMask: false,
        supportsImageGuide: false,
        riskOfDualSelfRefBlend: false,
        maxSafeChars: 1400,
        tierBadgeAr: "نصي فقط",
        warningAr: "لا يقبل صور مراجع للوجه أو المكان — سيعتمد على الوصف والـ Seed.",
      };
    }

    return {
      adapter: "cloudflare-ai",
      labelAr: isSchnell ? "Cloudflare Flux 1 Schnell (نصي)" : "Cloudflare AI Image",
      maxRefs: 0,
      supportsNegativePrompt: false,
      supportsControlNetOpenPose: false,
      supportsControlNetDepth: false,
      supportsInpaintMask: false,
      supportsImageGuide: false,
      riskOfDualSelfRefBlend: false,
      maxSafeChars: 1600,
      tierBadgeAr: "نصي فقط (بلا مراجع)",
      warningAr: "بلا صور مراجع وبلا Negative Prompt — تم تفعيل تنقية البرومبت الإيجابي تلقائيًا.",
    };
  }

  if (id === "pollinations-free") {
    return {
      adapter: "pollinations-free",
      labelAr: "Pollinations (مجاني نصي فقط)",
      maxRefs: 0,
      supportsNegativePrompt: false,
      supportsControlNetOpenPose: false,
      supportsControlNetDepth: false,
      supportsInpaintMask: false,
      supportsImageGuide: false,
      riskOfDualSelfRefBlend: false,
      maxSafeChars: 1200,
      tierBadgeAr: "نصي مجاني",
      warningAr: "مناسب للمسودات الأولية فقط — لا يدعم صور المراجع أو Negative Prompt.",
    };
  }

  return {
    adapter: "openai-compatible",
    labelAr: "مزود متوافق مع OpenAI",
    maxRefs: 2,
    supportsNegativePrompt: false,
    supportsControlNetOpenPose: false,
    supportsControlNetDepth: false,
    supportsInpaintMask: false,
    supportsImageGuide: true,
    riskOfDualSelfRefBlend: true,
    maxSafeChars: 2400,
    tierBadgeAr: "خارجي / مخصص",
  };
}

/**
 * Prevents defect words ("extra hands, six fingers, extra limbs, mutated") from leaking
 * into positive prompts on models that do NOT support negative_prompt (Flux Schnell, Flux 2 Klein, Pollinations).
 * Diffusion models tokenize those nouns literally and paradoxically draw deformed hands more often.
 */
export function sanitizePromptForNoNegativeProvider(prompt: string): string {
  if (!prompt) return "";
  let cleaned = prompt
    // Remove inline "Avoid: ..." / "Negative: ..." trailing clauses injected by legacy compilers
    .replace(/\b(?:Avoid|Strictly avoid|Do NOT include|Negative prompt|No):\s*[^.\n]+\.?/gi, "")
    // Strip explicit defect phrases that prime bad anatomy
    .replace(
      /\b(?:extra hands?|extra fingers?|extra arms?|extra legs?|extra limbs?|six fingers?|seven fingers?|mutated hands?|deformed hands?|fused fingers?|bad anatomy|third arm|double body|four hands?|malformed limbs?)\b,?/gi,
      "",
    )
    .replace(/\s{2,}/g, " ")
    .replace(/,\s*,+/g, ", ")
    .replace(/\.\s*\.+/g, ".")
    .trim();

  if (cleaned && !/exactly two arms/i.test(cleaned)) {
    cleaned += " Anatomically clean proportions, natural pose, exactly two arms and two hands.";
  }
  return cleaned.trim();
}

/**
 * Guard against 3-4 hands caused by sending BOTH a face crop AND a full standing turnaround crop
 * of the same protagonist into an edit/4-slot model while the panel asks for action, sitting, or reaching.
 */
export function shouldDropStandingBodyRef(params: {
  capability: ImageProviderCapability;
  shotType?: string;
  action?: string;
  poseDirective?: string;
  handAndPropAction?: string;
}): boolean {
  if (!params.capability.riskOfDualSelfRefBlend) return false;
  if (params.capability.supportsControlNetOpenPose) return false;
  const text = `${params.shotType || ""} ${params.action || ""} ${params.poseDirective || ""} ${params.handAndPropAction || ""}`.toLowerCase();
  const isActionOrNonNeutral =
    /action|fight|punch|kick|run|sprint|jump|fall|grab|hold|reach|raise|point|shoot|slash|climb|kneel|sit|sitting|crouch|lean|phone|watch|drink|open|push|pull|type|write|close[-_\s]?up|medium[-_\s]?close|قتال|ضرب|ركض|قفز|سقوط|إمساك|يمسك|يرفع|يشير|يجلس|جلوس|ينحني|هاتف|ساعة|يفتح|يدفع|يسحب|قريب|ماكرو|حرك/.test(
      text,
    );
  return isActionOrNonNeutral;
}

export interface ChapterCostEstimate {
  panelCount: number;
  estimatedImageCallsMin: number;
  estimatedImageCallsMax: number;
  estimatedLlmCalls: number;
  estimatedCloudflareNeurons: number;
  savingsNoteAr: string;
}

export function estimateChapterCostSummary(params: {
  panelCount: number;
  newEnvironmentsCount: number;
  missingPortraitsCount: number;
  screenOverlayPanelsCount: number;
  providerId?: string | null;
  model?: string | null;
}): ChapterCostEstimate {
  const panels = Math.max(0, params.panelCount);
  const baseImages = panels + params.newEnvironmentsCount + params.missingPortraitsCount;
  const maxRetries = Math.ceil(panels * 0.35);
  const isCf = (params.providerId || "").includes("cloudflare");
  const neuronsPerImg = (params.model || "").includes("schnell") ? 20 : 65;

  return {
    panelCount: panels,
    estimatedImageCallsMin: baseImages,
    estimatedImageCallsMax: baseImages + maxRetries,
    estimatedLlmCalls: 3 + Math.ceil(panels / 2), // plan/draft/storyboard + auto-QC calls
    estimatedCloudflareNeurons: isCf ? (baseImages + Math.ceil(maxRetries * 0.5)) * neuronsPerImg : 0,
    savingsNoteAr:
      params.screenOverlayPanelsCount > 0
        ? `تم توفير ~${params.screenOverlayPanelsCount} إعادة توليد لأن الشاشات تُركّب بالكود مجانًا.`
        : "النسخة الإنجليزية لا تستهلك أي توليد صور إضافي.",
  };
}
