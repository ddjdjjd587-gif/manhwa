import {
  ArrowRightLeft,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Droplets,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  ImageOff,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Watch,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  buildDefaultPropVisualSpec,
  compilePropVisualSpecToEnglish,
  findDuplicatePropMatch,
  hasRichVisualSpec,
  isExternalStockPropImage,
  reconcileProjectPropsAndLandmarks,
} from "../lib/propAutoSync";
import { patchProjectEntity } from "../lib/storeSync";
import type {
  ChapterEntry,
  EnvironmentEntry,
  PropCategory,
  PropEntry,
  PropImportance,
  PropOriginKind,
  PropVisualSpec,
  ScreenOverlayTemplate,
  StudioProject,
} from "../types/studio";
import { SafeImage } from "./SafeImage";

interface PropsBiblePanelProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface StockPropResult {
  id: string;
  title: string;
  thumbnailUrl: string;
  sourceUrl: string;
  licenseName: string;
  attribution: string;
  sourceKind: "openverse" | "wikimedia";
}

const CATEGORY_LABELS: Record<PropCategory, string> = {
  device: "جهاز / هاتف",
  timepiece: "ساعة",
  document: "وثيقة / تذكرة",
  evidence: "دليل مادي",
  bag: "حقيبة",
  weapon: "أداة / سلاح",
  vehicle: "مركبة",
  other: "أخرى",
};

const ORIGIN_LABELS: Record<PropOriginKind, string> = {
  personal: "مقتنى شخصي",
  "scene-found": "موجود بالمكان / الأرض",
};

const TEMPLATE_LABELS: Record<ScreenOverlayTemplate, string> = {
  chat: "رسالة / محادثة",
  call: "مكالمة واردة",
  notification: "إشعار هاتف",
  document: "وثيقة / تقرير",
  map: "خريطة / مسار",
  clock: "ساعة (عقارب بالكود)",
  cctv: "كاميرا مراقبة",
};

const TEMPLATE_MINI_PREVIEW: Record<ScreenOverlayTemplate, string> = {
  chat: "رسالة جديدة · الآن",
  call: "مكالمة واردة...",
  notification: "تنبيه النظام · 23:54",
  document: "تقرير سري · #04",
  map: "المسار السري ب",
  clock: "23:49",
  cctv: "CAM-04 · REC",
};

function renderCategoryPropIcon(cat: PropCategory) {
  const cls = "w-6 h-6 text-accent/80";
  switch (cat) {
    case "device":
      return <Smartphone className={cls} />;
    case "timepiece":
      return <Watch className={cls} />;
    case "document":
      return <FileText className={cls} />;
    case "evidence":
      return <ShieldAlert className={cls} />;
    case "bag":
      return <Briefcase className={cls} />;
    default:
      return <Package className={cls} />;
  }
}

export function PropsBiblePanel({ project, onUpdateProject, onNotify }: PropsBiblePanelProps) {
  const propsList = project.props || [];
  const reconcilePreview = reconcileProjectPropsAndLandmarks(project);
  const staleLandmarksCount = reconcilePreview.routedLandmarks.length + reconcilePreview.removedPropsCount;
  const duplicatePairsCount = reconcilePreview.mergedDuplicatesCount;
  const cleanupNoticeCount = staleLandmarksCount + duplicatePairsCount;

  const heroPropsList = propsList.filter((p) => p.importance !== "shared-generic");
  const genericCount = propsList.filter((p) => p.importance === "shared-generic").length;
  const personalCount = propsList.filter((p) => p.importance !== "shared-generic" && (p.propOrigin || "personal") === "personal").length;
  const sceneFoundCount = propsList.filter((p) => p.importance !== "shared-generic" && p.propOrigin === "scene-found").length;
  const externalStockCount = propsList.filter((p) => isExternalStockPropImage(p)).length;

  const [originFilter, setOriginFilter] = useState<"all" | PropOriginKind | "shared-generic">("all");
  const [autoExtracting, setAutoExtracting] = useState(false);
  const [enrichingAll, setEnrichingAll] = useState(false);
  const [enrichingPropId, setEnrichingPropId] = useState<string | null>(null);
  const [cleaningUp, setCleaningUp] = useState(false);
  const [clearingStock, setClearingStock] = useState(false);
  const [clearingPropId, setClearingPropId] = useState<string | null>(null);
  const [generatingSheet, setGeneratingSheet] = useState(false);
  const [splittingUpload, setSplittingUpload] = useState(false);
  const [stylizingPropId, setStylizingPropId] = useState<string | null>(null);
  const [attachingPropId, setAttachingPropId] = useState<string | null>(null);
  const [showManualTools, setShowManualTools] = useState(false);
  const [editingPropId, setEditingPropId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    description: string;
    englishDesc: string;
    category: PropCategory;
    propOrigin: PropOriginKind;
    importance: PropImportance;
    foundContextNote: string;
    defaultScreenTemplate: ScreenOverlayTemplate | "";
    visualSpec: PropVisualSpec;
  } | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<PropCategory>("device");
  const [propOrigin, setPropOrigin] = useState<PropOriginKind>("personal");
  const [foundContextNote, setFoundContextNote] = useState("");
  const [description, setDescription] = useState("");
  const [englishDesc, setEnglishDesc] = useState("");
  const [defaultTemplate, setDefaultTemplate] = useState<ScreenOverlayTemplate | "">("chat");

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [stockResults, setStockResults] = useState<StockPropResult[]>([]);
  const sheetUploadInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProps =
    originFilter === "all"
      ? propsList
      : originFilter === "shared-generic"
        ? propsList.filter((p) => p.importance === "shared-generic")
        : propsList.filter((p) => p.importance !== "shared-generic" && (p.propOrigin || "personal") === originFilter);

  const applyServerProjectSync = (json: {
    props?: PropEntry[];
    environments?: EnvironmentEntry[];
    chapters?: ChapterEntry[];
  }) => {
    onUpdateProject((prev) => ({
      ...prev,
      ...(Array.isArray(json.props) ? { props: json.props } : {}),
      ...(Array.isArray(json.environments) ? { environments: json.environments } : {}),
      ...(Array.isArray(json.chapters) ? { chapters: json.chapters } : {}),
    }));
  };

  const handleAutoExtractTextOnly = async (): Promise<PropEntry[] | null> => {
    setAutoExtracting(true);
    try {
      const resp = await fetch("/api/props/auto-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          autoAttachImages: false,
          providerId: project.selectedTextProviderId,
          modelOverride: project.selectedTextModel,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        addedCount?: number;
        routedLandmarksCount?: number;
        sourceMode?: "llm" | "local";
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر استخراج المقتنيات تلقائيًا.", true);
        return null;
      }
      applyServerProjectSync(json);
      const routedNote =
        (json.routedLandmarksCount || 0) > 0
          ? ` وترحيل ${json.routedLandmarksCount} معلم مكاني للبيئة`
          : "";
      onNotify(`تم استخراج ${json.addedCount || 0} مقتنى وتصنيفها (شخصي / بالمكان)${routedNote}.`);
      return json.props;
    } catch {
      onNotify("تعذّر الاتصال بالخادم لاستخراج المقتنيات.", true);
      return null;
    } finally {
      setAutoExtracting(false);
    }
  };

  const handlePrimaryExtractAndGenerateSheet = async () => {
    let pool = propsList;
    if (pool.length === 0) {
      const extracted = await handleAutoExtractTextOnly();
      if (!extracted || extracted.length === 0) return;
      pool = extracted;
    }

    const heroOnly = pool.filter((p) => p.importance !== "shared-generic");
    const missingOrAll = heroOnly.filter((p) => !p.referenceUrl || isExternalStockPropImage(p));
    const targetIds = (missingOrAll.length > 0 ? missingOrAll : heroOnly).slice(0, 12).map((p) => p.id);
    if (targetIds.length === 0) {
      onNotify("لا توجد مقتنيات محورية لتوليد الورقة المجمّعة (تم استبعاد العناصر العامة).", true);
      return;
    }

    setGeneratingSheet(true);
    try {
      const resp = await fetch("/api/props/generate-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          propIds: targetIds,
          adapter: project.selectedImageProviderId || "gemini-image",
          modelOverride: project.selectedImageModel,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        gridLabel?: string;
        batchCount?: number;
        updatedCount?: number;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر توليد ورقة المقتنيات المجمّعة.", true);
        return;
      }
      applyServerProjectSync(json);
      onNotify(
        `تم توليد ورقة مجمّعة (${json.gridLabel}) وتقسيمها محليًا على ${json.updatedCount} مقتنيات بنفس أسلوب المشروع.`,
      );
    } catch {
      onNotify("تعذّر الاتصال بخدمة توليد ورقة المقتنيات.", true);
    } finally {
      setGeneratingSheet(false);
    }
  };

  const handleUploadAndSplitSheet = async (file: File) => {
    if (propsList.length === 0) {
      onNotify("استخرج المقتنيات أو أضفها أولًا لربط القطع المقسّمة بها.", true);
      return;
    }
    setSplittingUpload(true);
    try {
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة."));
        reader.readAsDataURL(file);
      });
      const heroOnly = propsList.filter((p) => p.importance !== "shared-generic");
      const missingOrAll = heroOnly.filter((p) => !p.referenceUrl);
      const targetIds = (missingOrAll.length > 0 ? missingOrAll : heroOnly).slice(0, 6).map((p) => p.id);

      const resp = await fetch("/api/props/split-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          propIds: targetIds,
          imageDataUrl,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        gridLabel?: string;
        updatedCount?: number;
        props?: PropEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر تقسيم صورة ورقة المقتنيات.", true);
        return;
      }
      applyServerProjectSync(json);
      onNotify(`تم تقسيم الورقة المرفوعة (${json.gridLabel}) وتوزيعها على ${json.updatedCount} مقتنيات محليًا.`);
    } catch {
      onNotify("تعذّر معالجة صورة الورقة المرفوعة.", true);
    } finally {
      setSplittingUpload(false);
    }
  };

  const handleEnrichVisualSpecs = async (propId?: string) => {
    if (propId) setEnrichingPropId(propId);
    else setEnrichingAll(true);
    try {
      const resp = await fetch("/api/props/enrich-specs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          ...(propId ? { propIds: [propId] } : {}),
          force: true,
          providerId: project.selectedTextProviderId,
          modelOverride: project.selectedTextModel,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        enrichedCount?: number;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذر إثراء بطاقات الوصف البصري.", true);
        return;
      }
      applyServerProjectSync(json);
      onNotify(
        propId
          ? "تم تحديث بطاقة الوصف البصري الدقيق للمقتنى."
          : `تم توليد/تحديث بطاقات الوصف البصري الدقيق لـ ${json.enrichedCount || 0} مقتنيات محورية.`,
      );
    } catch {
      onNotify("تعذر الاتصال بالخادم لتوليد بطاقات الوصف البصري.", true);
    } finally {
      setEnrichingPropId(null);
      setEnrichingAll(false);
    }
  };

  const handleToggleImportance = (prop: PropEntry) => {
    const nextImportance: PropImportance = prop.importance === "shared-generic" ? "hero" : "shared-generic";
    const updated: PropEntry = { ...prop, importance: nextImportance };
    onUpdateProject((prev) => ({
      ...prev,
      props: (prev.props || []).map((p) => (p.id === prop.id ? updated : p)),
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "prop",
      entityId: prop.id,
      upsert: true,
      patch: updated as unknown as Record<string, unknown>,
    });
    onNotify(
      nextImportance === "shared-generic"
        ? `تم تعيين «${prop.name}» كمقتنى عام غير مميز (مستبعد من الورقة المجمّعة).`
        : `تمت ترقية «${prop.name}» كمقتنى محوري ضمن الورقة المجمّعة.`,
    );
  };

  const handleCleanupAndRouteLandmarks = async () => {
    setCleaningUp(true);
    try {
      const resp = await fetch("/api/props/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        removedCount?: number;
        mergedDuplicatesCount?: number;
        routedLandmarksCount?: number;
        props?: PropEntry[];
        environments?: EnvironmentEntry[];
        chapters?: ChapterEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر تنقية قائمة المقتنيات وترحيل المعالم.", true);
        return;
      }
      applyServerProjectSync(json);
      const parts: string[] = [];
      if ((json.mergedDuplicatesCount || 0) > 0) parts.push(`دمج ${json.mergedDuplicatesCount} مكرر`);
      if ((json.routedLandmarksCount || 0) > 0) parts.push(`ترحيل ${json.routedLandmarksCount} معلم للبيئات`);
      if ((json.removedCount || 0) > 0) parts.push(`تنقية ${json.removedCount} عنصر غير محمول`);
      onNotify(parts.length > 0 ? `تم: ${parts.join(" · ")}.` : "قائمة المقتنيات نظيفة وخالية من التكرار.");
    } catch {
      onNotify("تعذّر الاتصال بالخادم لتنقية المقتنيات.", true);
    } finally {
      setCleaningUp(false);
    }
  };

  const handleClearPropImage = async (propId?: string, stockOnly = false) => {
    if (propId) setClearingPropId(propId);
    else setClearingStock(true);
    try {
      const resp = await fetch("/api/props/clear-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          ...(propId ? { propId } : { stockOnly }),
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        clearedCount?: number;
        props?: PropEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر إزالة الصورة.", true);
        return;
      }
      applyServerProjectSync(json);
      onNotify(
        propId
          ? "تمت إزالة صورة المقتنى — جاهز لتوليد الورقة المجمّعة."
          : `تمت إزالة ${json.clearedCount || 0} صورة من مصادر الإنترنت.`,
      );
    } catch {
      onNotify("تعذّر الاتصال بالخادم لإزالة الصورة.", true);
    } finally {
      setClearingPropId(null);
      setClearingStock(false);
    }
  };

  const handleToggleInkFilter = async (prop: PropEntry) => {
    setStylizingPropId(prop.id);
    try {
      const revertToRaw = Boolean(prop.isStylizedInk && prop.rawReferenceUrl);
      const resp = await fetch("/api/props/stylize-local", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          propId: prop.id,
          revertToRaw,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        props?: PropEntry[];
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.props) {
        onNotify(json.error || "تعذّر تطبيق فلتر الحبر المحلي.", true);
        return;
      }
      onUpdateProject((prev) => ({ ...prev, props: json.props }));
      onNotify(revertToRaw ? "تمت استعادة الصورة الأصلية." : "تم تطبيق فلتر الحبر المانهوا المحلي مجانًا.");
    } catch {
      onNotify("تعذّر الاتصال بخدمة الفلتر المحلي.", true);
    } finally {
      setStylizingPropId(null);
    }
  };

  const handleAddProp = () => {
    if (!name.trim()) {
      onNotify("اكتب اسم المقتنى أولًا.", true);
      return;
    }
    const existingDup = findDuplicatePropMatch(name.trim(), project.props || []);
    if (existingDup) {
      onNotify(
        `تنبيه: يوجد مقتنى مطابق أو شديد الشبه بالفعل باسم «${existingDup.name}». حرّر البطاقة الموجودة بدلاً من التكرار.`,
        true,
      );
      return;
    }
    const newProp: PropEntry = {
      id: `prop-${Date.now()}`,
      name: name.trim(),
      category,
      propOrigin,
      ...(propOrigin === "scene-found" && foundContextNote.trim()
        ? { foundContextNote: foundContextNote.trim() }
        : {}),
      description: description.trim(),
      englishDesc: englishDesc.trim() || name.trim(),
      referenceUrl: null,
      sourceKind: "manual",
      defaultScreenTemplate: defaultTemplate || null,
    };
    onUpdateProject((prev) => ({
      ...prev,
      props: [...(prev.props || []), newProp],
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "prop",
      entityId: newProp.id,
      upsert: true,
      patch: newProp as unknown as Record<string, unknown>,
    });
    setName("");
    setDescription("");
    setEnglishDesc("");
    setFoundContextNote("");
    onNotify(`تمت إضافة «${newProp.name}» وحفظه.`);
  };

  const handleStartEdit = (prop: PropEntry) => {
    setEditingPropId(prop.id);
    setEditDraft({
      name: prop.name,
      description: prop.description,
      englishDesc: prop.englishDesc,
      category: prop.category,
      propOrigin: prop.propOrigin || "personal",
      importance: prop.importance || "hero",
      foundContextNote: prop.foundContextNote || "",
      defaultScreenTemplate: prop.defaultScreenTemplate || "",
      visualSpec: prop.visualSpec || buildDefaultPropVisualSpec(prop),
    });
  };

  const handleSaveEdit = (prop: PropEntry) => {
    if (!editDraft || !editDraft.name.trim()) return;
    const baseUpdated: PropEntry = {
      ...prop,
      name: editDraft.name.trim(),
      description: editDraft.description.trim(),
      englishDesc: editDraft.englishDesc.trim() || editDraft.name.trim(),
      category: editDraft.category,
      propOrigin: editDraft.propOrigin,
      importance: editDraft.importance,
      foundContextNote:
        editDraft.propOrigin === "scene-found" ? editDraft.foundContextNote.trim() || undefined : undefined,
      defaultScreenTemplate: editDraft.defaultScreenTemplate || null,
    };
    const updatedSpec: PropVisualSpec = {
      ...editDraft.visualSpec,
      compiledEnglishPrompt: compilePropVisualSpecToEnglish(baseUpdated, editDraft.visualSpec),
    };
    const updated: PropEntry = {
      ...baseUpdated,
      visualSpec: updatedSpec,
    };
    onUpdateProject((prev) => ({
      ...prev,
      props: (prev.props || []).map((p) => (p.id === prop.id ? updated : p)),
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "prop",
      entityId: prop.id,
      upsert: true,
      patch: updated as unknown as Record<string, unknown>,
    });
    setEditingPropId(null);
    setEditDraft(null);
    onNotify(`تم تحديث «${updated.name}» وبطاقة وصفه البصري.`);
  };

  const handleDeleteProp = (propId: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      props: (prev.props || []).filter((p) => p.id !== propId),
    }));
    void patchProjectEntity({
      projectId: project.id,
      kind: "prop",
      entityId: propId,
      action: "delete",
      patch: {},
    });
    onNotify("تم حذف المقتنى.");
  };

  const handleSearchStock = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      onNotify("اكتب كلمة بحث بالإنجليزية (مثل: pocket watch أو smartphone).", true);
      return;
    }
    setSearching(true);
    try {
      const resp = await fetch(`/api/props/search?q=${encodeURIComponent(q)}`);
      const json = (await resp.json()) as {
        ok?: boolean;
        results?: StockPropResult[];
        emptyReason?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        onNotify(json.error || "تعذّر البحث عن صور مرخصة.", true);
        return;
      }
      setStockResults(json.results || []);
      if ((json.results || []).length === 0) {
        onNotify(
          json.emptyReason ||
            "لا توجد نتائج مطابقة بدقة — يُنصح بتوليد ورقة المقتنيات المجمّعة وتقسيمها تلقائيًا.",
        );
      }
    } catch {
      onNotify("تعذّر الاتصال بخدمة البحث عن الصور المرخصة.", true);
    } finally {
      setSearching(false);
    }
  };

  const handleAttachStockImage = async (prop: PropEntry, result: StockPropResult) => {
    setAttachingPropId(prop.id);
    try {
      const resp = await fetch("/api/knowledge/fetch-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: result.thumbnailUrl }),
      });
      const json = (await resp.json()) as { ok?: boolean; url?: string; dataUrl?: string; error?: string };
      const finalUrl = json?.ok ? json.url || json.dataUrl || result.thumbnailUrl : result.thumbnailUrl;
      const updated: PropEntry = {
        ...prop,
        referenceUrl: finalUrl,
        referenceUpdatedAt: new Date().toISOString(),
        sourceKind: result.sourceKind,
        sourceUrl: result.sourceUrl,
        licenseName: result.licenseName,
        attribution: result.attribution,
      };
      onUpdateProject((prev) => ({
        ...prev,
        props: (prev.props || []).map((p) => (p.id === prop.id ? updated : p)),
      }));
      void patchProjectEntity({
        projectId: project.id,
        kind: "prop",
        entityId: prop.id,
        upsert: true,
        patch: updated as unknown as Record<string, unknown>,
      });
      onNotify(`تم ربط المرجع (${result.licenseName}) بالمقتنى «${prop.name}».`);
    } catch {
      onNotify("تعذر حفظ صورة المرجع المختارة.", true);
    } finally {
      setAttachingPropId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* PRIMARY AUTOMATED BAR */}
      <div className="p-4 rounded-xl border border-line bg-sheet flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-accent shrink-0" />
            <h3 className="text-sm font-bold text-ink">سجل المقتنيات وورقة الأدوات المجمّعة</h3>
          </div>
          <p className="text-xs text-muted leading-relaxed max-w-2xl">
            يميّز النظام تلقائيًا بين المقتنيات الشخصية والأغراض الموجودة بالمكان/الأرض ويرحّل معالم الأبنية الثابتة إلى المواقع، ثم يرسم جميع المقتنيات في ورقة واحدة ويقسّمها محليًا بنفس أسلوب العمل.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={generatingSheet || autoExtracting}
            onClick={() => void handlePrimaryExtractAndGenerateSheet()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-accent text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {generatingSheet || autoExtracting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Layers className="w-3.5 h-3.5" />
            )}
            <span>
              {generatingSheet
                ? "جارٍ توليد الورقة وتقسيمها..."
                : propsList.length === 0
                  ? "استخراج + ورقة مقتنيات مقسّمة"
                  : "توليد ورقة مقتنيات مقسّمة"}
            </span>
          </button>

          <button
            type="button"
            disabled={autoExtracting || generatingSheet}
            onClick={() => void handleAutoExtractTextOnly()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {autoExtracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-accent" />}
            <span>استخراج نصي ذكي</span>
          </button>

          {heroPropsList.length > 0 && (
            <button
              type="button"
              disabled={enrichingAll || generatingSheet || autoExtracting}
              onClick={() => void handleEnrichVisualSpecs()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {enrichingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-accent" />}
              <span>إثراء الوصف الدقيق</span>
            </button>
          )}

          {propsList.length > 0 && (
            <>
              <input
                ref={sheetUploadInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void handleUploadAndSplitSheet(file);
                }}
              />
              <button
                type="button"
                disabled={splittingUpload || generatingSheet}
                onClick={() => sheetUploadInputRef.current?.click()}
                title="ارفع صورة واحدة تحتوي المقتنيات في شبكة ليتم قصها وتوزيعها محليًا"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
              >
                {splittingUpload ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-accent" />}
                <span>رفع ورقة وتقسيمها</span>
              </button>
            </>
          )}

          {externalStockCount > 0 && (
            <button
              type="button"
              disabled={clearingStock || generatingSheet}
              onClick={() => void handleClearPropImage(undefined, true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/40 bg-rose-500/10 text-ink hover:bg-rose-500/20 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {clearingStock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageOff className="w-3.5 h-3.5 text-rose-400" />}
              <span className="tabular-nums">إزالة صور الإنترنت ({externalStockCount})</span>
            </button>
          )}

          {cleanupNoticeCount > 0 && (
            <button
              type="button"
              disabled={cleaningUp || autoExtracting}
              onClick={() => void handleCleanupAndRouteLandmarks()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-line-strong bg-paper text-ink hover:bg-subtle disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {cleaningUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRightLeft className="w-3.5 h-3.5 text-accent" />}
              <span className="tabular-nums">دمج المكرر وتنظيف العام ({cleanupNoticeCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* SEGMENTED ORIGIN FILTER BAR */}
      {propsList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-line bg-sheet">
            <button
              type="button"
              onClick={() => setOriginFilter("all")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                originFilter === "all" ? "bg-paper text-ink border border-line" : "text-muted hover:text-ink"
              }`}
            >
              الكل ({propsList.length})
            </button>
            <button
              type="button"
              onClick={() => setOriginFilter("personal")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                originFilter === "personal" ? "bg-paper text-ink border border-line" : "text-muted hover:text-ink"
              }`}
            >
              مقتنيات شخصية ({personalCount})
            </button>
            <button
              type="button"
              onClick={() => setOriginFilter("scene-found")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                originFilter === "scene-found" ? "bg-paper text-ink border border-line" : "text-muted hover:text-ink"
              }`}
            >
              بالمكان / على الأرض ({sceneFoundCount})
            </button>
            {genericCount > 0 && (
              <button
                type="button"
                onClick={() => setOriginFilter("shared-generic")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                  originFilter === "shared-generic" ? "bg-paper text-ink border border-line" : "text-muted hover:text-ink"
                }`}
              >
                عام غير مميز ({genericCount})
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted tabular-nums">
            محورية في الورقة: {heroPropsList.length}
            {genericCount > 0 ? ` · مستبعد عام: ${genericCount}` : ""} · وجوه الساعات فارغة والعقارب بالكود.
          </p>
        </div>
      )}

      {/* PROPS GRID */}
      {propsList.length === 0 ? (
        <div className="p-10 rounded-xl border border-dashed border-line text-center text-muted space-y-3">
          <ImageIcon className="w-7 h-7 mx-auto opacity-50" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">لا توجد مقتنيات مسجّلة بعد</p>
            <p className="text-xs max-w-md mx-auto leading-relaxed">
              اضغط الزر أعلاه لتحليل مشروع «{project.title}» وتمييز المقتنيات الشخصية وأغراض المكان ثم توليدها في ورقة واحدة مقسّمة تلقائيًا.
            </p>
          </div>
          <button
            type="button"
            disabled={autoExtracting || generatingSheet}
            onClick={() => void handlePrimaryExtractAndGenerateSheet()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-accent text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {autoExtracting || generatingSheet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
            <span>استخراج وتوليد ورقة مجمّعة الآن</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProps.map((prop) => {
            const isEditing = editingPropId === prop.id && editDraft !== null;
            const originKind: PropOriginKind = prop.propOrigin || "personal";
            const ownerNames = (prop.linkedCharacterIds || [])
              .map((cid) => (project.characters || []).find((c) => c.id === cid)?.canonicalName)
              .filter(Boolean);
            return (
              <div key={prop.id} className="rounded-xl border border-line bg-sheet overflow-hidden flex flex-col">
                <div className="relative aspect-[4/3] bg-subtle border-b border-line">
                  {prop.referenceUrl ? (
                    <SafeImage
                      src={prop.referenceUrl}
                      alt={prop.name}
                      className="w-full h-full object-cover"
                      fallbackTitle={prop.name}
                      fallbackSubtitle="لا توجد صورة مرجعية"
                    />
                  ) : (
                    <div className="w-full h-full p-4 flex flex-col items-center justify-center text-center gap-2 bg-paper/75">
                      <div className="w-11 h-11 rounded-xl border border-line bg-sheet flex items-center justify-center">
                        {renderCategoryPropIcon(prop.category)}
                      </div>
                      <p className="text-xs font-semibold text-ink line-clamp-1">{prop.name}</p>
                      <p className="text-[10px] text-muted leading-snug max-w-[210px]">
                        جاهز ضمن الورقة المجمّعة — اضغط «توليد ورقة مقتنيات مقسّمة» لرسمه وتقطيعه بأسلوب المشروع
                      </p>
                    </div>
                  )}
                  {prop.defaultScreenTemplate && (
                    <div
                      dir={prop.defaultScreenTemplate === "clock" || prop.defaultScreenTemplate === "cctv" ? "ltr" : "rtl"}
                      className="absolute bottom-2 left-2 right-2 px-2.5 py-1.5 rounded-lg bg-slate-950/85 border border-sky-400/40 text-[10px] text-sky-100 font-mono flex items-center justify-between gap-2 backdrop-blur-sm"
                    >
                      <span className="truncate">{TEMPLATE_MINI_PREVIEW[prop.defaultScreenTemplate]}</span>
                      <span className="text-[9px] text-sky-300 shrink-0">طبقة كود</span>
                    </div>
                  )}
                </div>

                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editDraft.name}
                        onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={editDraft.propOrigin}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, propOrigin: e.target.value as PropOriginKind })
                          }
                          className="w-full px-2 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                        >
                          <option value="personal">مقتنى شخصي</option>
                          <option value="scene-found">بالمكان / على الأرض</option>
                        </select>
                        <select
                          value={editDraft.category}
                          onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value as PropCategory })}
                          className="w-full px-2 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                        >
                          {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {editDraft.propOrigin === "scene-found" && (
                        <input
                          type="text"
                          value={editDraft.foundContextNote}
                          onChange={(e) => setEditDraft({ ...editDraft, foundContextNote: e.target.value })}
                          placeholder="موضع العثور (مثلاً: ساقطة على البلاط المتشقق)"
                          className="w-full px-2.5 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                        />
                      )}
                      <select
                        value={editDraft.importance}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, importance: e.target.value as PropImportance })
                        }
                        className="w-full px-2 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                      >
                        <option value="hero">محوري — يُدرج في ورقة المقتنيات</option>
                        <option value="shared-generic">مشترك عام غير مميز — يُستبعد من الورقة</option>
                      </select>
                      <select
                        value={editDraft.defaultScreenTemplate}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            defaultScreenTemplate: e.target.value as ScreenOverlayTemplate | "",
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                      >
                        <option value="">بدون قالب شاشة برمجي</option>
                        {Object.entries(TEMPLATE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={editDraft.description}
                        onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                        placeholder="وصف عربي"
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                      />
                      <div className="space-y-1.5 pt-2 border-t border-line/70">
                        <p className="text-[10px] font-semibold text-muted">بطاقة الوصف البصري الدقيق</p>
                        <input
                          type="text"
                          value={editDraft.visualSpec.materialAndFinish}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              visualSpec: { ...editDraft.visualSpec, materialAndFinish: e.target.value },
                            })
                          }
                          placeholder="الخامة والتشطيب"
                          className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                        />
                        <input
                          type="text"
                          value={editDraft.visualSpec.colorPalette}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              visualSpec: { ...editDraft.visualSpec, colorPalette: e.target.value },
                            })
                          }
                          placeholder="لوحة الألوان"
                          className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={editDraft.visualSpec.scaleAndSize}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                visualSpec: { ...editDraft.visualSpec, scaleAndSize: e.target.value },
                              })
                            }
                            placeholder="الحجم والمقياس"
                            className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                          />
                          <input
                            type="text"
                            value={editDraft.visualSpec.sheetViewAngle || ""}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                visualSpec: { ...editDraft.visualSpec, sheetViewAngle: e.target.value },
                              })
                            }
                            placeholder="زاوية العرض"
                            className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                          />
                        </div>
                        <input
                          type="text"
                          value={editDraft.visualSpec.shapeAndParts}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              visualSpec: { ...editDraft.visualSpec, shapeAndParts: e.target.value },
                            })
                          }
                          placeholder="الشكل والأجزاء"
                          className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                        />
                        <input
                          type="text"
                          value={editDraft.visualSpec.distinctiveMarks}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              visualSpec: { ...editDraft.visualSpec, distinctiveMarks: e.target.value },
                            })
                          }
                          placeholder="العلامات المميزة"
                          className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                        />
                        <input
                          type="text"
                          value={editDraft.visualSpec.conditionAndWear}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              visualSpec: { ...editDraft.visualSpec, conditionAndWear: e.target.value },
                            })
                          }
                          placeholder="الحالة والاهتراء"
                          className="w-full px-2 py-1 text-[11px] rounded border border-line bg-paper text-ink"
                        />
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        value={editDraft.englishDesc}
                        onChange={(e) => setEditDraft({ ...editDraft, englishDesc: e.target.value })}
                        placeholder="English visual description"
                        className="w-full px-2.5 py-1.5 text-xs rounded border border-line-strong bg-paper text-ink"
                      />
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPropId(null);
                            setEditDraft(null);
                          }}
                          className="px-2.5 py-1 text-[10px] rounded border border-line-strong text-muted hover:text-ink cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(prop)}
                          className="px-2.5 py-1 text-[10px] font-semibold rounded bg-accent text-white dark:text-slate-950 cursor-pointer"
                        >
                          حفظ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-bold text-ink">{prop.name}</h4>
                          <button
                            type="button"
                            onClick={() => handleToggleImportance(prop)}
                            className="text-[10px] text-muted hover:text-ink whitespace-nowrap shrink-0 cursor-pointer underline decoration-line underline-offset-2"
                            title="تبديل حالة المقتنى بين محوري وعام غير مميز"
                          >
                            {prop.importance === "shared-generic" ? "مشترك عام" : "محوري"}
                          </button>
                        </div>
                        <p className="text-[10px] text-muted">
                          {ORIGIN_LABELS[originKind]} · {CATEGORY_LABELS[prop.category]}
                          {ownerNames.length > 0 ? ` · ${ownerNames.join("، ")}` : ""}
                        </p>
                        {prop.foundContextNote && originKind === "scene-found" && (
                          <p className="text-[10px] text-accent/90 leading-snug">
                            موضع العثور: {prop.foundContextNote}
                          </p>
                        )}
                        {prop.description && <p className="text-[11px] text-muted leading-snug">{prop.description}</p>}
                        {hasRichVisualSpec(prop) && prop.visualSpec && (
                          <div className="pt-1.5 mt-1 border-t border-line/70 space-y-0.5 text-[10px] text-muted leading-relaxed">
                            <p className="line-clamp-2">
                              <span className="text-ink/80 font-medium">الخامة واللون: </span>
                              {prop.visualSpec.materialAndFinish} · {prop.visualSpec.colorPalette}
                            </p>
                            <p className="line-clamp-2">
                              <span className="text-ink/80 font-medium">الحجم والشكل: </span>
                              {prop.visualSpec.scaleAndSize} · {prop.visualSpec.shapeAndParts}
                            </p>
                            {(prop.visualSpec.distinctiveMarks || prop.visualSpec.conditionAndWear) && (
                              <p className="line-clamp-2">
                                <span className="text-ink/80 font-medium">العلامات والحالة: </span>
                                {prop.visualSpec.distinctiveMarks}
                                {prop.visualSpec.distinctiveMarks && prop.visualSpec.conditionAndWear ? " · " : ""}
                                {prop.visualSpec.conditionAndWear}
                              </p>
                            )}
                          </div>
                        )}
                        {prop.defaultScreenTemplate && (
                          <p className="text-[10px] text-accent">
                            {prop.defaultScreenTemplate === "clock"
                              ? "وجه فارغ · العقارب تُركّب بدقة بالكود"
                              : `شاشة برمجية: ${TEMPLATE_LABELS[prop.defaultScreenTemplate]}`}
                          </p>
                        )}
                        {prop.referenceUrl && (
                          <p className="text-[10px] text-muted">
                            {prop.sourceKind === "prop-sheet"
                              ? "المصدر: ورقة مقتنيات مقسّمة بأسلوب المشروع"
                              : prop.isStylizedInk
                                ? "المصدر: مرجع + فلتر حبر محلي"
                                : "المصدر: مرجع محفوظ"}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                        <div className="flex items-center gap-2.5">
                          {prop.referenceUrl ? (
                            <>
                              {prop.referenceUrl.startsWith("/api/media/") && (
                                <button
                                  type="button"
                                  disabled={stylizingPropId === prop.id}
                                  onClick={() => void handleToggleInkFilter(prop)}
                                  className="inline-flex items-center gap-1 text-[10px] text-muted hover:text-ink disabled:opacity-50 cursor-pointer"
                                  title="تحويل مجاني محلي لطابع حبر المانهوا"
                                >
                                  {stylizingPropId === prop.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Droplets className="w-3 h-3" />
                                  )}
                                  {prop.isStylizedInk ? "الأصل" : "فلتر حبر"}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={clearingPropId === prop.id}
                                onClick={() => void handleClearPropImage(prop.id)}
                                className="inline-flex items-center gap-1 text-[10px] text-muted hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                                title="مسح هذه الصورة فقط مع بقاء المقتنى"
                              >
                                {clearingPropId === prop.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <ImageOff className="w-3 h-3" />
                                )}
                                إزالة الصورة
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] text-muted">
                              {prop.importance === "shared-generic" ? "مستبعد من الورقة" : "جاهز للورقة المجمّعة"}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5">
                          {prop.importance !== "shared-generic" && (
                            <button
                              type="button"
                              disabled={enrichingPropId === prop.id}
                              onClick={() => void handleEnrichVisualSpecs(prop.id)}
                              className="inline-flex items-center gap-1 text-[10px] text-muted hover:text-accent disabled:opacity-50 cursor-pointer"
                              title="توليد أو تحديث بطاقة الوصف الدقيق لهذا المقتنى"
                            >
                              {enrichingPropId === prop.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              وصف دقيق
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStartEdit(prop)}
                            className="inline-flex items-center gap-1 text-[10px] text-muted hover:text-ink cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProp(prop.id)}
                            className="inline-flex items-center gap-1 text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            حذف
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* COLLAPSIBLE OPTIONAL MANUAL ADD / EXTERNAL STOCK FALLBACK */}
      <div className="rounded-xl border border-line bg-sheet overflow-hidden">
        <button
          type="button"
          onClick={() => setShowManualTools((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-muted hover:text-ink hover:bg-subtle/40 cursor-pointer"
        >
          <span>أدوات يدوية إضافية أو بحث صور خارجي (اختياري)</span>
          {showManualTools ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showManualTools && (
          <div className="p-4 pt-2 border-t border-line space-y-5">
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="اسم المقتنى (مثلاً: ساعة جيب 23:49)"
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink focus:outline-none focus:border-accent"
                />
                <select
                  value={propOrigin}
                  onChange={(e) => setPropOrigin(e.target.value as PropOriginKind)}
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink"
                >
                  <option value="personal">مقتنى شخصي</option>
                  <option value="scene-found">بالمكان / على الأرض</option>
                </select>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PropCategory)}
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={defaultTemplate}
                  onChange={(e) => setDefaultTemplate(e.target.value as ScreenOverlayTemplate | "")}
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink"
                >
                  <option value="">بدون قالب شاشة برمجي</option>
                  {Object.entries(TEMPLATE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddProp}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-accent/50 bg-accent/10 text-ink hover:bg-accent/20 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة يدوية
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="وصف عربي مختصر..."
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  value={foundContextNote}
                  onChange={(e) => setFoundContextNote(e.target.value)}
                  placeholder="موضع العثور في المكان (اختياري)..."
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={englishDesc}
                  onChange={(e) => setEnglishDesc(e.target.value)}
                  placeholder="English visual spec (blank screen, no text)"
                  className="px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-line">
              <div className="flex items-center gap-2 text-xs font-medium text-ink">
                <Search className="w-3.5 h-3.5 text-accent" />
                <span>بحث يدوي ثانوي في Openverse و Wikimedia Commons</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void handleSearchStock()}
                  placeholder="pocket watch / vintage ticket / smartphone"
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-line-strong bg-paper text-ink focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  disabled={searching}
                  onClick={() => void handleSearchStock()}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-line-strong bg-paper text-ink hover:bg-subtle cursor-pointer disabled:opacity-50"
                >
                  {searching ? "جارٍ البحث..." : "بحث"}
                </button>
              </div>
              {stockResults.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {stockResults.map((res) => (
                    <div key={res.id} className="rounded-lg border border-line bg-paper overflow-hidden flex flex-col">
                      <div className="aspect-square bg-subtle overflow-hidden">
                        <img
                          src={res.thumbnailUrl}
                          alt={res.title}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div className="p-2 space-y-1 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-[10px] font-medium text-ink truncate" title={res.title}>
                            {res.title}
                          </p>
                          <p dir="ltr" className="text-[9px] text-emerald-500 font-mono">
                            {res.licenseName}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-1">
                          {propsList.length > 0 ? (
                            <select
                              defaultValue=""
                              disabled={attachingPropId !== null}
                              onChange={(e) => {
                                const target = propsList.find((p) => p.id === e.target.value);
                                if (target) void handleAttachStockImage(target, res);
                                e.target.value = "";
                              }}
                              className="text-[9px] px-1.5 py-1 rounded border border-line-strong bg-sheet text-ink flex-1 min-w-0 cursor-pointer"
                            >
                              <option value="">اربط بمقتنى...</option>
                              {propsList.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[9px] text-muted">أضف مقتنى أولًا</span>
                          )}
                          <a
                            href={res.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-muted hover:text-ink p-1"
                            title="المصدر والترخيص"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
