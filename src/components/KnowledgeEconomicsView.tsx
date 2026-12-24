import {
  Ban,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  compressImageDataUrl,
  computeKnowledgeStats,
  getApprovalBlockers,
  isDirectSourceUrl,
  isValidRealSha256,
} from "../lib/knowledgeRag";
import { buildManhwaCraftRagPack } from "../lib/manhwaCraftRag";
import { buildMegaLegalCorpus, RAG_DOMAIN_META } from "../lib/megaLegalCorpus";
import { resolveWorkCollection } from "../lib/ragCollections";
import { notifyServerRevision, patchProjectEntity } from "../lib/storeSync";
import type {
  DependencyLicenseEntry,
  KnowledgeWork,
  ModelRun,
  ProviderDescriptor,
  RagCollection,
  RagDomain,
  RightsStatus,
  StudioProject,
  TakedownReport,
} from "../types/studio";
import { RagFusionLab } from "./RagFusionLab";
import { RagInspectorPanel } from "./RagInspectorPanel";

interface KnowledgeEconomicsViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onAddRun: (run: ModelRun) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type LibSubTab = "inspector" | "rights" | "fusion" | "models" | "licenses" | "economics";

const RIGHTS_LABEL: Record<RightsStatus, string> = {
  approved: "معتمد",
  pending: "معلّق (محجوب)",
  restricted: "مقيد",
  rejected: "مرفوض",
  revoked: "ملغى الترخيص",
};

interface OpenDiscoveryItem {
  title: string;
  creator: string;
  yearAndOrigin?: string;
  publicationYear?: string;
  licenseName: string;
  licenseUrl: string;
  sourceUrl: string;
  thumbnailUrl?: string | null;
  localMediaUrl?: string | null;
  attributionNotice: string;
  assetType: "text" | "image" | "metadata";
  domain?: RagDomain;
  sourceKind?: "gutendex" | "openverse" | "met" | "cleveland" | "archive" | "openlibrary" | "manual";
  tags?: string[];
  excerptOrNotes: string;
  autoDiscovered?: boolean;
}

export function KnowledgeEconomicsView({
  project,
  onUpdateProject,
  onAddRun,
  onNotify,
}: KnowledgeEconomicsViewProps) {
  const [subTab, setSubTab] = useState<LibSubTab>("inspector");
  const [inspectorCollection, setInspectorCollection] = useState<RagCollection>("drawing");
  const [searchQuery, setSearchQuery] = useState("");
  const [showQuarantined, setShowQuarantined] = useState(true);
  const [assetFilter, setAssetFilter] = useState<"all" | "text" | "reference" | "image" | "fusion">("all");
  const [domainFilter, setDomainFilter] = useState<RagDomain | "all">("all");

  // Manual source form
  const [kwTitle, setKwTitle] = useState("");
  const [kwCreator, setKwCreator] = useState("");
  const [kwSourceUrl, setKwSourceUrl] = useState("");
  const [kwLicense, setKwLicense] = useState("Public Domain");
  const [kwExcerpt, setKwExcerpt] = useState("");

  // Open metadata discovery (Cleveland CC0 / The Met CC0 / Internet Archive Public Domain / Open Library)
  const [openSource, setOpenSource] = useState<"cleveland" | "met" | "archive" | "openlibrary">("cleveland");
  const [openQuery, setOpenQuery] = useState("");
  const [openBusy, setOpenBusy] = useState(false);
  const [autoDiscoverBusy, setAutoDiscoverBusy] = useState(false);
  const [fillRagBusy, setFillRagBusy] = useState(false);
  const [importingAllBusy, setImportingAllBusy] = useState(false);
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [autoRunEnabled, setAutoRunEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sifr-rag-auto-discover") === "1";
    } catch {
      return false;
    }
  });
  const [autoThemesNote, setAutoThemesNote] = useState<string>("");
  const [openResults, setOpenResults] = useState<OpenDiscoveryItem[]>([]);

  // Takedown report form
  const [tdWorkId, setTdWorkId] = useState(project.knowledgeLibrary[0]?.id || "");
  const [tdReporter, setTdReporter] = useState("");
  const [tdReason, setTdReason] = useState("");

  // Live server providers
  const [providers, setProviders] = useState<ProviderDescriptor[]>([]);
  const [envTemplate, setEnvTemplate] = useState("");
  const [providersLoading, setProvidersLoading] = useState(false);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [primaryCompareId, setPrimaryCompareId] = useState("gemini-server");
  const [secondaryCompareId, setSecondaryCompareId] = useState("openai-compatible");

  // Live comparison state
  const [isComparing, setIsComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    mode: string;
    primary: {
      provider: string;
      model: string;
      durationMs: number;
      data: {
        verdict: string;
        strengths: string[];
        risks: string[];
        checklist: string[];
        sampleRewrite: string;
      };
    };
    secondary: {
      provider: string;
      model: string;
      durationMs: number;
      data: {
        verdict: string;
        strengths: string[];
        risks: string[];
        checklist: string[];
        sampleRewrite: string;
      };
    } | null;
  } | null>(null);

  // Live package.json license scan
  const [depLicenses, setDepLicenses] = useState<DependencyLicenseEntry[]>([]);
  const [licenseDate, setLicenseDate] = useState("");
  const [licensesLoading, setLicensesLoading] = useState(false);

  // Ad/Revenue calculator (from doc 11-business-and-ads)
  const [pageviews, setPageviews] = useState(300000);
  const [adsPerPage, setAdsPerPage] = useState(1.5);
  const [fillRatePct, setFillRatePct] = useState(60);
  const [netEcpm, setNetEcpm] = useState(1.0);
  const [monthlyInfraCost, setMonthlyInfraCost] = useState(45);

  const loadProviders = async () => {
    setProvidersLoading(true);
    try {
      const res = await fetch("/api/providers");
      if (res.ok) {
        const json = await res.json();
        setProviders(Array.isArray(json.providers) ? json.providers : []);
        if (typeof json.envTemplate === "string") {
          setEnvTemplate(json.envTemplate);
        }
      }
    } catch {
      // ignore fetch error
    } finally {
      setProvidersLoading(false);
    }
  };

  const loadLicenses = async () => {
    setLicensesLoading(true);
    try {
      const res = await fetch("/api/system/licenses");
      if (res.ok) {
        const json = await res.json();
        setDepLicenses(Array.isArray(json.entries) ? json.entries : []);
        setLicenseDate(json.checkedAt || "");
      }
    } catch {
      // ignore
    } finally {
      setLicensesLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "models" || subTab === "licenses") {
      void loadProviders();
    }
    if (subTab === "licenses") {
      void loadLicenses();
    }
  }, [subTab]);

  const filteredKnowledge = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return project.knowledgeLibrary.filter((k) => {
      if (!showQuarantined && k.rightsStatus !== "approved") return false;
      if (assetFilter !== "all" && k.assetType !== assetFilter) return false;
      if (domainFilter !== "all" && k.domain !== domainFilter) return false;
      if (!q) return true;
      return (
        k.title.toLowerCase().includes(q) ||
        k.creator.toLowerCase().includes(q) ||
        k.licenseName.toLowerCase().includes(q) ||
        (k.domain || "").toLowerCase().includes(q) ||
        (k.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        (k.rightsStatus === "approved" && k.excerptOrNotes.toLowerCase().includes(q))
      );
    });
  }, [project.knowledgeLibrary, searchQuery, showQuarantined, assetFilter, domainFilter]);

  const [verifyingWorkId, setVerifyingWorkId] = useState<string | null>(null);

  const handleAddKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kwTitle.trim()) return;
    const item: KnowledgeWork = {
      id: `kw-${Date.now()}`,
      title: kwTitle.trim(),
      creator: kwCreator.trim() || "غير محدد",
      yearAndOrigin: new Date().getFullYear().toString(),
      language: "ar",
      sourceUrl: kwSourceUrl.trim(),
      licenseName: kwLicense.trim() || "غير معروفة",
      licenseUrl: "",
      assetType: "reference",
      rightsStatus: "pending",
      permissions: {
        storeFull: false,
        analyze: false,
        retrieveInGeneration: false,
        derivatives: false,
        republish: false,
      },
      attributionNotice: "محجوب تلقائيًا عن البحث والاسترجاع حتى موافقة مراجع الحقوق وتوفر الملف وبصمته.",
      sha256: "",
      hasFullText: false,
      usPublicDomainStatus: "uncertain",
      jordanPublicDomainStatus: "uncertain",
      verificationStatus: "unverified",
      verificationIssues: [
        "إدخال يدوي — لم يُتحقق من الرابط أو الرخصة بعد",
        "لا يوجد ملف مخزّن أو بصمة SHA-256 حقيقية",
      ],
      excerptOrNotes: kwExcerpt.trim(),
      reviewedAt: "-",
      reviewerName: "-",
      revokedAt: null,
    };
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: [item, ...prev.knowledgeLibrary],
    }));
    setKwTitle("");
    setKwCreator("");
    setKwSourceUrl("");
    setKwExcerpt("");
    onNotify("أُضيف المصدر بحالة «معلّق» بدون بصمة SHA-256 حتى تنزيل الملف الفعلي والتحقق منه.");
  };

  const handleDownloadAndHash = async (work: KnowledgeWork) => {
    if (!work.sourceUrl || !isDirectSourceUrl(work.sourceUrl)) {
      onNotify("لا يمكن التنزيل: رابط المصدر مفقود أو رابط بحث/رخصة غير مباشر.", true);
      return;
    }
    setVerifyingWorkId(work.id);
    try {
      const resp = await fetch("/api/knowledge/download-and-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId: work.id, sourceUrl: work.sourceUrl }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        onNotify(json.error || "فشل تنزيل الملف وحساب البصمة.", true);
        return;
      }
      const detectedCopyright = Boolean(json.detectedCopyrightFlag);
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: prev.knowledgeLibrary.map((k) => {
          if (k.id !== work.id) return k;
          const remainingIssues = (k.verificationIssues || []).filter(
            (i) => !i.includes("لا يوجد ملف نصي كامل") && !i.includes("SHA-256"),
          );
          if (detectedCopyright) {
            remainingIssues.unshift("اكتشفت ترويسة الملف أن العمل محمي بحقوق نشر (COPYRIGHTED Project Gutenberg eBook)");
          }
          return {
            ...k,
            sha256: String(json.sha256 || ""),
            hasFullText: true,
            filePath: String(json.filePath || ""),
            byteSize: Number(json.byteSize || 0),
            verifiedAt: new Date().toISOString().slice(0, 10),
            rightsStatus: detectedCopyright ? "rejected" : k.rightsStatus === "rejected" ? "rejected" : "pending",
            verificationStatus: detectedCopyright ? "copyrighted" : k.verificationStatus,
            usPublicDomainStatus: detectedCopyright ? "copyrighted" : k.usPublicDomainStatus,
            jordanPublicDomainStatus: detectedCopyright ? "copyrighted" : k.jordanPublicDomainStatus,
            verificationIssues: remainingIssues,
          };
        }),
      }));
      if (detectedCopyright) {
        onNotify("تحذير: اكتُشفت ترويسة حقوق نشر محمية داخل الملف — تم رفض المادة وحجبها تلقائيًا.", true);
      } else {
        onNotify(
          `نُزّل الملف (${Math.max(1, Math.round(Number(json.byteSize || 0) / 1024))}KB) وحُسبت بصمة SHA-256 حقيقية. تبقى المادة معلّقة حتى اكتمال مراجعة الحقوق.`,
        );
      }
    } catch {
      onNotify("تعذّر الاتصال بالخادم لتنزيل الملف.", true);
    } finally {
      setVerifyingWorkId(null);
    }
  };

  const handleSearchOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (openQuery.trim().length < 2) return;
    setOpenBusy(true);
    setOpenResults([]);
    try {
      const res = await fetch(
        `/api/knowledge/search-open?source=${encodeURIComponent(openSource)}&q=${encodeURIComponent(openQuery.trim())}`,
      );
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذّر البحث في الدليل المفتوح.", true);
        return;
      }
      setOpenResults(Array.isArray(json.items) ? json.items : []);
      if (!json.items || json.items.length === 0) {
        onNotify("لم تُعثر على نتائج مطابقة.");
      }
    } catch {
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setOpenBusy(false);
    }
  };

  const fetchAndCompressThumbnail = async (
    thumbnailUrl?: string | null,
  ): Promise<{
    dataUrl: string | null;
    compressedBytes?: number;
    originalBytes?: number;
  }> => {
    if (!thumbnailUrl) return { dataUrl: null };
    try {
      const resp = await fetch("/api/knowledge/fetch-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: thumbnailUrl }),
      });
      if (!resp.ok) return { dataUrl: null };
      const json = (await resp.json()) as { dataUrl?: string; originalBytes?: number };
      if (!json.dataUrl) return { dataUrl: null };
      const compressed = await compressImageDataUrl(json.dataUrl, 512, 0.72);
      return {
        dataUrl: compressed.compressedDataUrl,
        compressedBytes: compressed.compressedBytes,
        originalBytes: json.originalBytes || compressed.originalBytes,
      };
    } catch {
      return { dataUrl: null };
    }
  };

  const handleAutoDiscover = async (silent = false) => {
    setAutoDiscoverBusy(true);
    setAutoThemesNote("");
    try {
      const existingUrls = project.knowledgeLibrary.map((k) => k.sourceUrl).filter(Boolean);
      const res = await fetch("/api/knowledge/auto-discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          genreHint: "",
          existingUrls,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (!silent) onNotify(json.error || "تعذّر الاكتشاف التلقائي الآن.", true);
        return;
      }
      const items = Array.isArray(json.items) ? (json.items as OpenDiscoveryItem[]) : [];
      setOpenResults(items);
      if (json.policyNote) setAutoThemesNote(String(json.policyNote));
      if (!silent) {
        onNotify(
          items.length > 0
            ? `تم اكتشاف ${items.length} مرجعًا كلاسيكيًا وبصريًا قانونيًا تلقائيًا (جاهزة للضغط والفحص).`
            : "لم تظهر نتائج جديدة مختلفة عمّا لديك حاليًا — جرّب الضغط مجددًا لتغيير التصنيف.",
        );
      }
    } catch {
      if (!silent) onNotify("تعذّر الاتصال بالخادم للاكتشاف التلقائي.", true);
    } finally {
      setAutoDiscoverBusy(false);
    }
  };

  useEffect(() => {
    if (subTab === "rights" && autoRunEnabled && openResults.length === 0 && !autoDiscoverBusy) {
      void handleAutoDiscover(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, autoRunEnabled]);

  const handleFillRagFull = async () => {
    setFillRagBusy(true);
    try {
      const existingUrls = project.knowledgeLibrary.map((k) => k.sourceUrl).filter(Boolean);
      const res = await fetch("/api/knowledge/fill-rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: domainFilter === "all" ? "" : domainFilter,
          existingUrls,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذّر تنفيذ التعبئة الشاملة حاليًا.", true);
        return;
      }
      const fetched = Array.isArray(json.items) ? (json.items as OpenDiscoveryItem[]) : [];
      const existingSet = new Set(project.knowledgeLibrary.map((k) => k.sourceUrl).filter(Boolean));
      const today = new Date().toISOString().slice(0, 10);
      const newEntries: KnowledgeWork[] = [];
      for (const item of fetched) {
        if (item.sourceUrl && existingSet.has(item.sourceUrl)) continue;
        existingSet.add(item.sourceUrl);
        newEntries.push({
          id: `kw-live-${Date.now()}-${Math.floor(Math.random() * 99999)}`,
          title: item.title,
          creator: item.creator,
          yearAndOrigin: item.yearAndOrigin || "مصدر مفتوح — قيد التحقق",
          publicationYear: item.publicationYear,
          language: "en",
          sourceUrl: item.sourceUrl,
          licenseName: item.licenseName,
          licenseUrl: item.licenseUrl,
          assetType: item.assetType,
          domain: item.domain,
          sourceKind: item.sourceKind || "cleveland",
          tags: item.tags || [],
          autoDiscovered: true,
          imageDataUrl: item.localMediaUrl || item.thumbnailUrl || null,
          rightsStatus: "pending",
          permissions: {
            storeFull: false,
            analyze: false,
            retrieveInGeneration: false,
            derivatives: false,
            republish: false,
          },
          attributionNotice: item.attributionNotice,
          sha256: "",
          hasFullText: false,
          usPublicDomainStatus: "uncertain",
          jordanPublicDomainStatus: "uncertain",
          verificationStatus: "unverified",
          verificationIssues: [
            "جُلب آليًا من الواجهة الخارجية — بانتظار التحقق من الرابط والرخصة",
            "لا توجد بصمة SHA-256 محسوبة من ملف كامل منزّل",
          ],
          excerptOrNotes: item.excerptOrNotes,
          reviewedAt: "-",
          reviewerName: "-",
          revokedAt: null,
        });
      }
      if (newEntries.length === 0) {
        onNotify("لم توجد مصادر جديدة غير مكررة في هذه الجولة — جرّب مجالًا آخر.");
        return;
      }
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [...newEntries, ...prev.knowledgeLibrary],
      }));
      onNotify(
        `أُضيف ${newEntries.length} مرجعًا بحالة «معلّق» ومحجوبًا عن RAG حتى اكتمال التحقق القانوني وحساب بصمة الملف.`,
      );
    } catch {
      onNotify("تعذّر الاتصال بالخادم أثناء التعبئة الشاملة.", true);
    } finally {
      setFillRagBusy(false);
    }
  };

  const handleApproveAllPending = () => {
    const pendingItems = project.knowledgeLibrary.filter((k) => k.rightsStatus === "pending");
    if (pendingItems.length === 0) {
      onNotify("لا توجد مصادر معلّقة.");
      return;
    }
    const eligibleIds = new Set(
      pendingItems.filter((k) => getApprovalBlockers(k).length === 0).map((k) => k.id),
    );
    const blockedCount = pendingItems.length - eligibleIds.size;
    if (eligibleIds.size === 0) {
      onNotify(
        `تعذّر اعتماد أي مادة: جميع المواد المعلّقة (${blockedCount}) ينقصها تحقق رابط المصدر أو حالة الحقوق أو ملف نصي كامل ببصمة SHA-256 حقيقية.`,
        true,
      );
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.map((k) =>
        eligibleIds.has(k.id)
          ? {
              ...k,
              rightsStatus: "approved" as const,
              reviewedAt: today,
              reviewerName: "اعتماد المالك بعد اكتمال التحقق",
              permissions: {
                storeFull: true,
                analyze: true,
                retrieveInGeneration: true,
                derivatives: false,
                republish: false,
              },
            }
          : k,
      ),
    }));
    onNotify(
      `اعُتمد ${eligibleIds.size} مصدرًا مكتمل التحقق وبقي ${blockedCount} محجوبًا لعدم استيفاء شروط التوثيق أو البصمة.`,
    );
  };

  const buildKnowledgeEntry = async (
    item: OpenDiscoveryItem,
    compressImage: boolean,
  ): Promise<KnowledgeWork> => {
    const directLocal = item.localMediaUrl || null;
    const imgData = directLocal
      ? { dataUrl: directLocal }
      : compressImage && item.thumbnailUrl
        ? await fetchAndCompressThumbnail(item.thumbnailUrl)
        : { dataUrl: null };
    return {
      id: `kw-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      title: item.title,
      creator: item.creator,
      yearAndOrigin:
        item.yearAndOrigin ||
        (item.sourceKind === "cleveland"
          ? "Cleveland Museum CC0"
          : item.sourceKind === "met"
            ? "The Met Open Access CC0"
            : item.sourceKind === "archive"
              ? "Internet Archive Public Domain"
              : "Open Library"),
      publicationYear: item.publicationYear,
      language: "en",
      sourceUrl: item.sourceUrl,
      licenseName: item.licenseName,
      licenseUrl: item.licenseUrl,
      assetType: item.assetType,
      domain: item.domain,
      sourceKind: item.sourceKind || openSource,
      tags: item.tags || [],
      autoDiscovered: Boolean(item.autoDiscovered),
      imageDataUrl: imgData.dataUrl,
      imageBytes: imgData.compressedBytes,
      originalImageBytes: imgData.originalBytes,
      rightsStatus: "pending", // Quarantined strictly until verification!
      permissions: {
        storeFull: false,
        analyze: false,
        retrieveInGeneration: false,
        derivatives: false,
        republish: false,
      },
      attributionNotice: item.attributionNotice,
      sha256: "",
      hasFullText: false,
      usPublicDomainStatus: "uncertain",
      jordanPublicDomainStatus: "uncertain",
      verificationStatus: "unverified",
      verificationIssues: [
        "جُلب من الدليل الخارجي — بانتظار التحقق من الرابط والرخصة",
        "لا توجد بصمة SHA-256 محسوبة من ملف كامل منزّل",
      ],
      excerptOrNotes: item.excerptOrNotes,
      reviewedAt: "-",
      reviewerName: "-",
      revokedAt: null,
    };
  };

  const handleImportOpenItem = async (item: OpenDiscoveryItem) => {
    const key = item.sourceUrl || item.title;
    setImportingKey(key);
    try {
      const entry = await buildKnowledgeEntry(item, true);
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [entry, ...prev.knowledgeLibrary],
      }));
      const savedSizeNote =
        entry.imageBytes && entry.originalImageBytes
          ? ` (ضُغطت الصورة من ${Math.round(entry.originalImageBytes / 1024)}KB إلى ${Math.round(entry.imageBytes / 1024)}KB)`
          : "";
      onNotify(
        `أُضيف «${entry.title}» بحالة معلّق ومحجوب${savedSizeNote}. يتطلب اعتماد المادة رابط مصدر مباشر ورخصة مؤكدة وبصمة SHA-256 حقيقية للملف.`,
      );
    } finally {
      setImportingKey(null);
    }
  };

  const handleImportAllDiscovered = async () => {
    if (openResults.length === 0) return;
    setImportingAllBusy(true);
    try {
      const existing = new Set(project.knowledgeLibrary.map((k) => k.sourceUrl).filter(Boolean));
      const freshItems = openResults.filter((it) => !it.sourceUrl || !existing.has(it.sourceUrl));
      if (freshItems.length === 0) {
        onNotify("كل هذه العناصر مضافة في مكتبتك بالفعل.");
        return;
      }
      const entries: KnowledgeWork[] = [];
      let compressedCount = 0;
      for (const item of freshItems) {
        const entry = await buildKnowledgeEntry(item, true);
        if (entry.imageDataUrl) compressedCount += 1;
        entries.push(entry);
      }
      onUpdateProject((prev) => ({
        ...prev,
        knowledgeLibrary: [...entries, ...prev.knowledgeLibrary],
      }));
      onNotify(
        `تم استيراد ${entries.length} سجلًا بحالة معلّق للفحص${compressedCount > 0 ? ` مع ضغط ${compressedCount} صورة WebP` : ""} — بدون بصمة ملف حتى التنزيل الكامل.`,
      );
    } finally {
      setImportingAllBusy(false);
    }
  };

  const handleUpdateRights = async (id: string, status: RightsStatus) => {
    if (status === "approved") {
      const target = project.knowledgeLibrary.find((k) => k.id === id);
      if (target) {
        const blockers = getApprovalBlockers(target);
        if (blockers.length > 0) {
          onNotify(`لا يمكن اعتماد المادة قبل معالجة النواقص: ${blockers.join(" • ")}`, true);
          return;
        }
        if (target.filePath) {
          try {
            const resp = await fetch("/api/rag/approve", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                work: target,
                projectId: project.id,
                library: project.knowledgeLibrary,
                reviewerName: "مراجعة المالك",
              }),
            });
            const json = await resp.json();
            if (!resp.ok || !json.work) {
              onNotify(json.error || "تعذّر اعتماد المادة وفهرسة مقاطعها.", true);
              return;
            }
            notifyServerRevision(json.storeRevision);
            const approvedWork = json.work as KnowledgeWork;
            onUpdateProject((prev) => ({
              ...prev,
              knowledgeLibrary: prev.knowledgeLibrary.map((k) =>
                k.id === id ? approvedWork : k,
              ),
            }));
            onNotify(
              `حُدّثت حالة المصدر إلى «${RIGHTS_LABEL.approved}» (${approvedWork.chunksCount ?? 0} مقطعًا مفهرسًا).`,
            );
            return;
          } catch {
            onNotify("تعذّر الاتصال بالخادم لاعتماد المادة وفهرسة مقاطعها.", true);
            return;
          }
        }
      }
    }
    const today = new Date().toISOString().slice(0, 10);
    const updatedPermissions =
      status === "approved"
        ? {
            storeFull: true,
            analyze: true,
            retrieveInGeneration: true,
            derivatives: false,
            republish: false,
          }
        : {
            storeFull: false,
            analyze: false,
            retrieveInGeneration: false,
            derivatives: false,
            republish: false,
          };
    const targetWork = project.knowledgeLibrary.find((k) => k.id === id);
    if (targetWork) {
      void patchProjectEntity({
        projectId: project.id,
        kind: "knowledge-work",
        entityId: id,
        action: "upsert",
        upsert: true,
        patch: {
          ...targetWork,
          rightsStatus: status,
          reviewedAt: today,
          reviewerName: "مراجعة المالك",
          revokedAt: status === "revoked" ? today : null,
          excerptOrNotes: status === "revoked" ? "" : targetWork.excerptOrNotes,
          permissions: updatedPermissions,
        },
        keepalive: true,
      });
    }
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.map((k) =>
        k.id === id
          ? {
              ...k,
              rightsStatus: status,
              reviewedAt: today,
              reviewerName: "مراجعة المالك",
              revokedAt: status === "revoked" ? today : null,
              excerptOrNotes: status === "revoked" ? "" : k.excerptOrNotes,
              permissions: updatedPermissions,
            }
          : k,
      ),
    }));
    onNotify(
      status === "revoked"
        ? "أُلغي الترخيص وحُذفت المقتطفات القابلة للاسترجاع مع إبقاء أثر التدقيق الأدنى."
        : `حُدّثت حالة المصدر إلى «${RIGHTS_LABEL[status]}».`,
    );
  };

  const handleAddTakedown = (e: React.FormEvent) => {
    e.preventDefault();
    const target = project.knowledgeLibrary.find((k) => k.id === tdWorkId);
    if (!target || !tdReason.trim()) return;
    const report: TakedownReport = {
      id: `td-${Date.now()}`,
      workId: target.id,
      workTitle: target.title,
      reporter: tdReporter.trim() || "صاحب حق / مراجعة داخلية",
      reason: tdReason.trim(),
      status: "suspended_and_purged",
      createdAt: new Date().toISOString().slice(0, 10),
    };
    onUpdateProject((prev) => ({
      ...prev,
      knowledgeLibrary: prev.knowledgeLibrary.map((k) =>
        k.id === target.id
          ? {
              ...k,
              rightsStatus: "revoked",
              revokedAt: new Date().toISOString().slice(0, 10),
              excerptOrNotes: "",
              permissions: {
                storeFull: false,
                analyze: false,
                retrieveInGeneration: false,
                derivatives: false,
                republish: false,
              },
            }
          : k,
      ),
      takedownReports: [report, ...(prev.takedownReports || [])],
    }));
    setTdReporter("");
    setTdReason("");
    onNotify("تم تسجيل البلاغ، وتعليق المادة فورًا، وحذف مقتطفاتها القابلة للاسترجاع.");
  };

  const handleTestProvider = async (providerId: string, model?: string) => {
    setTestingProviderId(providerId);
    try {
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, model }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "فشل اختبار الاتصال.", true);
        return;
      }
      onNotify(`نجح الاتصال بالمزود (${json.model}) خلال ${json.durationMs} مللي ثانية.`);
    } catch {
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleCompareModels = async () => {
    setIsComparing(true);
    setCompareResult(null);
    const ch1 = project.chapters[0];
    const sample =
      ch1?.revisions.find((r) => r.id === ch1.activeRevisionId)?.text?.slice(0, 450) ||
      project.synopsis.premise;
    try {
      const res = await fetch("/api/studio/compare-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectTitle: project.title,
          primaryProviderId: primaryCompareId,
          secondaryProviderId: secondaryCompareId,
          canonSample: sample,
          characters: project.characters.map((c) => c.canonicalName),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onNotify(json.error || "تعذّر تشغيل فحص الانتقال.", true);
        return;
      }
      setCompareResult(json);
      onAddRun({
        id: `run-${Date.now()}`,
        stage: "فحص انتقال مزود",
        chapterLabel: "عينة مرجعية",
        provider: json.primary.provider,
        model: json.primary.model,
        promptVersion: "compare-v2.0",
        snapshotId: ch1?.latestSnapshot?.id || null,
        branchLabel: "sandbox",
        status: "completed",
        durationMs: json.primary.durationMs,
        costDisplay: "غير متاحة من المزود",
        createdAt: new Date().toLocaleString("ar-EG"),
        note: json.mode === "dual-provider" ? "مقارنة فعلية بين مزودين مختلفين." : "اختبار على مزود واحد مهيأ.",
      });
      onNotify(
        json.mode === "dual-provider"
          ? "اكتملت المقارنة الفعلية بين المزودين."
          : "اكتمل الفحص على المزود النشط (أضف مزودًا ثانيًا في الخادم للمقارنة الثنائية).",
      );
    } catch {
      onNotify("تعذّر الاتصال بالخادم.", true);
    } finally {
      setIsComparing(false);
    }
  };

  const realizedImpressions = Math.round(pageviews * adsPerPage * (fillRatePct / 100));
  const estimatedRevenue = (realizedImpressions / 1000) * netEcpm;
  const estimatedNet = estimatedRevenue - monthlyInfraCost;

  const textProviders = providers.filter((p) => p.kind === "text");
  const takedowns = project.takedownReports || [];
  const libStats = useMemo(() => computeKnowledgeStats(project.knowledgeLibrary), [project.knowledgeLibrary]);

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">
            المكتبة والمزودون والتراخيص والجدوى
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            إدارة وتدقيق مصادر المعرفة بحجب صارم في كود الاسترجاع، وبلاغات الإزالة، وفحص المزودين وجرد تبعيات المشروع، وحاسبة الجدوى.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-subtle rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab("inspector")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "inspector" ? "bg-accent text-white dark:text-slate-950 shadow-sm" : "text-accent hover:bg-sheet/70"
            }`}
          >
            المجموعات الـ6 وفحص RAG
          </button>
          <button
            type="button"
            onClick={() => setSubTab("rights")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "rights" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            الأرشيف القديم والتراخيص
          </button>
          <button
            type="button"
            onClick={() => setSubTab("fusion")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "fusion" ? "bg-accent text-white dark:text-slate-950 shadow-sm" : "text-accent hover:bg-sheet/70"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>مختبر الدمج (أقسام جديدة)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("models")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "models" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            المزودون والسجل
          </button>
          <button
            type="button"
            onClick={() => setSubTab("licenses")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "licenses" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            التدقيق القانوني
          </button>
          <button
            type="button"
            onClick={() => setSubTab("economics")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === "economics" ? "bg-sheet text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            الجدوى والمراحل
          </button>
        </div>
      </div>

      {/* -1. 6-COLLECTION RAG ENGINE & INSPECTOR */}
      {subTab === "inspector" && (
        <RagInspectorPanel
          project={project}
          onUpdateProject={onUpdateProject}
          onNotify={onNotify}
          initialCollection={inspectorCollection}
        />
      )}

      {/* 0. CROSS-DOMAIN RAG FUSION LAB (INNOVATION TAB) */}
      {subTab === "fusion" && (
        <RagFusionLab
          project={project}
          onUpdateProject={onUpdateProject}
          onNotify={onNotify}
          onOpenInInspector={(work) => {
            setInspectorCollection(resolveWorkCollection(work));
            setSubTab("inspector");
          }}
        />
      )}

      {/* 1. KNOWLEDGE LIBRARY, OPEN DISCOVERY & TAKEDOWNS */}
      {subTab === "rights" && (
        <div className="space-y-6">
          {/* Active RAG Pipeline Summary (computed dynamically from strict eligibility) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-sheet border border-line rounded-xl p-4">
              <p className="text-xs text-muted">معتمدة ومسموحة في RAG</p>
              <p className="text-xl font-bold text-ink mt-1 tabular-nums">{libStats.approvedEligible}</p>
              <p className="text-[11px] text-muted mt-0.5">
                نص: {libStats.activeRagText} · بصري: {libStats.activeRagVisual} · بصمة حقيقية: {libStats.withRealHash}
              </p>
            </div>
            <div className="bg-sheet border border-line rounded-xl p-4">
              <p className="text-xs text-muted">معلّقة ومحجوبة عن البحث</p>
              <p className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">{libStats.pending}</p>
              <p className="text-[11px] text-muted mt-0.5">
                غير متحقّقة: {libStats.unverified} · نص كامل مخزّن: {libStats.withFullText}
              </p>
            </div>
            <div className="bg-sheet border border-line rounded-xl p-4">
              <p className="text-xs text-muted">مرفوضة أو ملغاة الترخيص</p>
              <p className="text-xl font-bold text-red-700 dark:text-red-400 mt-1 tabular-nums">
                {libStats.rejected + libStats.revoked + libStats.restricted}
              </p>
              <p className="text-[11px] text-muted mt-0.5">
                مرفوض: {libStats.rejected} · ملغى: {libStats.revoked} · متعارض/محمي: {libStats.mismatchOrCopyrighted}
              </p>
            </div>
            <div className="bg-sheet border border-accent/40 rounded-xl p-4">
              <p className="text-xs text-accent font-medium">إجمالي السجلات / الهجين المعتمد</p>
              <p className="text-xl font-bold text-ink mt-1 tabular-nums">
                {libStats.total} <span className="text-xs font-normal text-muted">({libStats.activeFusion} هجين)</span>
              </p>
              <button
                type="button"
                onClick={() => setSubTab("fusion")}
                className="text-[11px] text-accent underline underline-offset-2 mt-0.5 cursor-pointer"
              >
                افتح مختبر الدمج الإبداعي ←
              </button>
            </div>
          </div>

          {/* Built-in Audited Corpus Card */}
          <div className="bg-sheet border border-accent/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h2 className="text-sm font-semibold text-ink">
                حالة تدقيق مكتبة المصادر — لا اعتماد بدون دليل وبصمة ملف حقيقية
              </h2>
              <p className="text-xs text-muted leading-relaxed">
                يُحجب أي سجل تلقائيًا داخل محرك الاسترجاع نفسه إذا كان <strong className="text-ink">معلّقًا</strong> أو <strong className="text-ink">مرفوضًا</strong> أو <strong className="text-ink">ملغى</strong> أو بلا رابط مصدر مباشر أو بلا حالة ملك عام مؤكدة في الأردن والولايات المتحدة أو بلا <strong className="text-ink">ملف مخزّن وبصمة SHA-256 محسوبة من بايتات الملف</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const pack = [...buildManhwaCraftRagPack(), ...buildMegaLegalCorpus()];
                  const byId = new Map(project.knowledgeLibrary.map((k) => [k.id, k]));
                  let added = 0;
                  let refreshed = 0;
                  const nextList = project.knowledgeLibrary.filter((k) => k.sourceKind !== ("nasa" as string));
                  const purgedCount = project.knowledgeLibrary.length - nextList.length;
                  for (const item of pack) {
                    if (!byId.has(item.id)) {
                      nextList.unshift(item);
                      added += 1;
                    } else {
                      const idx = nextList.findIndex((k) => k.id === item.id);
                      if (idx !== -1 && (nextList[idx].excerptOrNotes !== item.excerptOrNotes || !nextList[idx].domain)) {
                        nextList[idx] = { ...item, rightsStatus: nextList[idx].rightsStatus };
                        refreshed += 1;
                      }
                    }
                  }
                  if (added === 0 && refreshed === 0 && purgedCount === 0) {
                    onNotify(`السجلات المدمجة محدّثة (${pack.length}/${pack.length} — جميع غير المكتملة التحقق محجوبة تلقائيًا).`);
                    return;
                  }
                  onUpdateProject((prev) => ({
                    ...prev,
                    knowledgeLibrary: nextList,
                  }));
                  onNotify(
                    `تم تحديث سجل المصادر: +${added} جديد${refreshed > 0 ? ` وتحديث ${refreshed}` : ""} (${pack.length} إجمالي — تبقى معلّقة حتى التحقق وتوفير الملف).`,
                  );
                }}
                className="px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover whitespace-nowrap cursor-pointer"
              >
                تحديث سجل المصادر ({buildManhwaCraftRagPack().length + buildMegaLegalCorpus().length} سجلًا)
              </button>
              <button
                type="button"
                disabled={fillRagBusy}
                onClick={() => void handleFillRagFull()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-ink text-paper rounded-md hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {fillRagBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>تعبئة حية (كتب رسم + لوحات CC0 حقيقية)</span>
              </button>
            </div>
          </div>

          {/* Automatic Live Legal Discovery + Manual Search */}
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-accent" />
                  <h2 className="text-sm font-semibold text-ink">
                    الجلب الحي من المتاحف وكتب الفن والقصة المفتوحة (Cleveland CC0 + The Met CC0 + Internet Archive + Open Library)
                  </h2>
                </div>
                <p className="text-xs text-muted leading-relaxed max-w-2xl">
                  الجلب الحي من <strong className="text-ink">متحف كليفلاند</strong> و<strong className="text-ink">متحف المتروبوليتان</strong> و<strong className="text-ink">Internet Archive</strong> و<strong className="text-ink">Open Library</strong> — تُضاف جميع النتائج بحالة <strong className="text-ink">معلّق (محجوب)</strong> حتى التحقق الفعلي من رابط المصدر والرخصة وحساب بصمة الملف.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-muted cursor-pointer px-2.5 py-1.5 border border-line rounded-md bg-paper">
                  <input
                    type="checkbox"
                    checked={autoRunEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoRunEnabled(next);
                      try {
                        localStorage.setItem("sifr-rag-auto-discover", next ? "1" : "0");
                      } catch {
                        // ignore
                      }
                      onNotify(
                        next
                          ? "تم تفعيل الاكتشاف التلقائي عند فتح المكتبة."
                          : "تم إيقاف الاكتشاف التلقائي عند الفتح.",
                      );
                    }}
                    className="accent-accent"
                  />
                  <span>تشغيل تلقائي عند الفتح</span>
                </label>
                <button
                  type="button"
                  disabled={autoDiscoverBusy}
                  onClick={() => void handleAutoDiscover(false)}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {autoDiscoverBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>اكتشاف جولة جديدة</span>
                </button>
              </div>
            </div>

            {autoThemesNote && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-paper border border-line rounded-lg px-3 py-2">
                {autoThemesNote}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-1 border-t border-line">
              <span className="text-muted">اقتراحات سريعة:</span>
              {[
                { label: "قصص نجاح وصعود (Archive)", source: "archive" as const, q: "biography self help invention survival" },
                { label: "روايات رعب وغموض (Archive)", source: "archive" as const, q: "gothic horror ghost supernatural" },
                { label: "روايات ذكاء وجريمة (Archive)", source: "archive" as const, q: "detective mystery lupin conspiracy" },
                { label: "ملاحم حروب وفانتازيا (Archive)", source: "archive" as const, q: "mythology medieval knight war siege" },
                { label: "مطبوعات الحبر والحركة (The Met CC0)", source: "met" as const, q: "Hokusai" },
                { label: "تنانين ومخلوقات (Cleveland CC0)", source: "cleveland" as const, q: "dragon" },
                { label: "كتب التكوين والمنظور والتشريح", source: "archive" as const, q: "composition perspective drawing anatomy" },
              ].map((preset) => (
                <button
                  key={`${preset.source}-${preset.q}`}
                  type="button"
                  onClick={() => {
                    setOpenSource(preset.source);
                    setOpenQuery(preset.q);
                  }}
                  className="px-2.5 py-1 rounded border border-line-strong bg-paper text-ink hover:bg-subtle cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSearchOpen} className="flex flex-wrap gap-2">
              <select
                value={openSource}
                onChange={(e) => setOpenSource(e.target.value as "cleveland" | "met" | "archive" | "openlibrary")}
                className="px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              >
                <option value="cleveland">Cleveland Art (لوحات ونقوش CC0 تجارية)</option>
                <option value="met">The Met Museum (طباعة يابانية وإضاءة CC0)</option>
                <option value="archive">Internet Archive (كتب الرسم والتكوين والأدب)</option>
                <option value="openlibrary">Open Library (كتب كلاسيكية)</option>
              </select>
              <input
                type="text"
                value={openQuery}
                onChange={(e) => setOpenQuery(e.target.value)}
                placeholder="مثال: Hokusai, chiaroscuro, perspective, dragon, samurai, anatomy..."
                className="flex-1 min-w-[200px] px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
              <button
                type="submit"
                disabled={openBusy}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle disabled:opacity-60 cursor-pointer"
              >
                {openBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                <span>بحث حي</span>
              </button>
            </form>

            {openResults.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    النتائج المكتشفة ({openResults.length}) — تُستورد بحالة معلّق حتى التحقق الفعلي من المصدر والرخصة والملف
                  </span>
                  <button
                    type="button"
                    disabled={importingAllBusy}
                    onClick={() => void handleImportAllDiscovered()}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-ink text-paper rounded-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {importingAllBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>استيراد وضغط الكل للفحص</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {openResults.map((item, idx) => {
                    const key = item.sourceUrl || item.title;
                    const busyThis = importingKey === key;
                    return (
                      <div key={`${key}-${idx}`} className="bg-paper border border-line rounded-lg overflow-hidden flex flex-col justify-between">
                        {item.thumbnailUrl && (
                          <div className="h-32 bg-subtle overflow-hidden">
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
                              <span>{item.assetType === "image" ? "مرجع بصري" : "نص كلاسيكي"}</span>
                              <span>{item.publicationYear || item.yearAndOrigin || ""}</span>
                            </div>
                            <p className="text-sm font-semibold text-ink line-clamp-2">{item.title}</p>
                            <p className="text-xs text-muted line-clamp-1">{item.creator}</p>
                            <p className="text-[11px] font-medium text-accent">{item.licenseName}</p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                            {item.sourceUrl && (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ink"
                              >
                                <span>المصدر</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={busyThis || importingAllBusy}
                              onClick={() => void handleImportOpenItem(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-line-strong text-ink rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                            >
                              {busyThis && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>{item.thumbnailUrl ? "إضافة + ضغط" : "إضافة للفحص"}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Manual Add */}
          <form
            onSubmit={handleAddKnowledge}
            className="bg-sheet border border-line rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">عنوان المصدر يدويًا</label>
              <input
                type="text"
                value={kwTitle}
                onChange={(e) => setKwTitle(e.target.value)}
                placeholder="اسم المادة أو المرجع"
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">المؤلف / الجهة</label>
              <input
                type="text"
                value={kwCreator}
                onChange={(e) => setKwCreator(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-muted mb-1">الرخصة</label>
              <input
                type="text"
                value={kwLicense}
                onChange={(e) => setKwLicense(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-muted mb-1">رابط المصدر</label>
              <input
                type="text"
                value={kwSourceUrl}
                onChange={(e) => setKwSourceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm bg-paper border border-line rounded-md text-ink"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إدخال للفحص</span>
              </button>
            </div>
            <div className="md:col-span-12">
              <input
                type="text"
                value={kwExcerpt}
                onChange={(e) => setKwExcerpt(e.target.value)}
                placeholder="ملاحظات تحليلية أو مقتطف مرخّص (يُحقن تلقائيًا كـ بيانات فقط في RAG بعد الاعتماد)..."
                className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
              />
            </div>
          </form>

          {/* Search, Domain Filters & Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث في مكتبة المعرفة..."
                    className="w-full pr-9 pl-3 py-2 text-sm bg-sheet border border-line rounded-md text-ink"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-subtle rounded-md text-[11px] overflow-x-auto">
                  {(
                    [
                      ["all", "الكل"],
                      ["text", "سرد وكتب"],
                      ["reference", "إخراج وقواعد"],
                      ["image", "صور CC0"],
                      ["fusion", "أقسام هجينة"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAssetFilter(val)}
                      className={`px-2.5 py-1 rounded cursor-pointer whitespace-nowrap ${
                        assetFilter === val
                          ? "bg-sheet text-ink font-medium shadow-sm"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {libStats.pending > 0 && (
                  <button
                    type="button"
                    onClick={handleApproveAllPending}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 rounded-md hover:bg-emerald-500/10 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>اعتماد المكتمل التحقق فقط ({libStats.pending} معلّق)</span>
                  </button>
                )}
                <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showQuarantined}
                    onChange={(e) => setShowQuarantined(e.target.checked)}
                    className="accent-accent"
                  />
                  <span>إظهار المعلّقة والمرفوضة</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDomainFilter("all")}
                className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                  domainFilter === "all"
                    ? "bg-ink text-paper border-ink font-medium"
                    : "bg-sheet text-muted border-line hover:text-ink"
                }`}
              >
                كل المجالات ({project.knowledgeLibrary.length})
              </button>
              {(Object.keys(RAG_DOMAIN_META) as RagDomain[]).map((dom) => {
                const cnt = project.knowledgeLibrary.filter((k) => k.domain === dom).length;
                if (cnt === 0 && dom !== "fusion") return null;
                return (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => setDomainFilter(dom)}
                    className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer whitespace-nowrap ${
                      domainFilter === dom
                        ? "bg-ink text-paper border-ink font-medium"
                        : "bg-sheet text-muted border-line hover:text-ink"
                    }`}
                  >
                    {RAG_DOMAIN_META[dom].shortLabel} ({cnt})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-sheet border border-line rounded-xl overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-3 px-4 font-medium">المادة والمطابقة</th>
                  <th className="py-3 px-4 font-medium">الترخيص وحالة الأردن / أمريكا</th>
                  <th className="py-3 px-4 font-medium">الملف وبصمة SHA-256</th>
                  <th className="py-3 px-4 font-medium">الحالة</th>
                  <th className="py-3 px-4 font-medium text-left">إجراءات التحقق والحقوق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredKnowledge.map((k) => {
                  const hasRealHash = isValidRealSha256(k.sha256);
                  const pdLabel = (val?: KnowledgeWork["usPublicDomainStatus"]) =>
                    val === "likely_pd"
                      ? "مرجّح ملك عام"
                      : val === "copyrighted"
                        ? "محمي"
                        : val === "n_a"
                          ? "داخلي"
                          : "غير مؤكد";
                  return (
                    <tr key={k.id} className="hover:bg-subtle/40 align-top">
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="flex items-start gap-3">
                          {k.imageDataUrl && (
                            <img
                              src={k.imageDataUrl}
                              alt={k.title}
                              className="w-12 h-12 rounded object-cover border border-line shrink-0"
                            />
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold text-ink">{k.title}</p>
                            <p className="text-xs text-muted">
                              {k.creator}
                              {k.authorDeathYear ? ` (وفاة: ${k.authorDeathYear})` : ""}
                              {k.editionYear ? ` · الطبعة: ${k.editionYear}` : ""}
                            </p>
                            {(k.translator || k.illustrator) && (
                              <p className="text-[11px] text-muted">
                                {k.translator ? `المترجم: ${k.translator}${k.translatorDeathYear ? ` (${k.translatorDeathYear})` : ""}` : ""}
                                {k.translator && k.illustrator ? " · " : ""}
                                {k.illustrator ? `الرسام: ${k.illustrator}${k.illustratorDeathYear ? ` (${k.illustratorDeathYear})` : ""}` : ""}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              {k.sourceUrl ? (
                                <a
                                  href={k.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-accent hover:underline"
                                >
                                  <span>رابط المصدر</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span className="text-muted">بلا رابط خارجي</span>
                              )}
                              {k.licenseUrl && (
                                <a
                                  href={k.licenseUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-muted hover:text-ink underline"
                                >
                                  <span>نص الرخصة</span>
                                </a>
                              )}
                              <span className="text-muted">
                                {k.hasFullText ? "نص كامل مخزّن" : "وصف فقط"}
                              </span>
                            </div>
                            {k.verificationIssues && k.verificationIssues.length > 0 && (
                              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug pt-0.5">
                                {k.verificationIssues[0]}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink whitespace-nowrap space-y-1">
                        <p>{k.licenseName}</p>
                        <p className="text-[11px] text-muted">
                          الأردن: {pdLabel(k.jordanPublicDomainStatus)} · أمريكا: {pdLabel(k.usPublicDomainStatus)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono-tabular text-[11px] text-muted whitespace-nowrap">
                        {hasRealHash ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {k.sha256.slice(0, 14)}…
                            {k.byteSize ? ` (${Math.max(1, Math.round(k.byteSize / 1024))}KB)` : ""}
                          </span>
                        ) : (
                          <span>لا ملف — لا بصمة</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            k.rightsStatus === "approved"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : k.rightsStatus === "pending"
                                ? "text-amber-700 dark:text-amber-400"
                                : "text-red-700 dark:text-red-400"
                          }`}
                        >
                          {RIGHTS_LABEL[k.rightsStatus]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-left">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {isDirectSourceUrl(k.sourceUrl) && !k.hasFullText && k.rightsStatus !== "rejected" && k.rightsStatus !== "revoked" && (
                            <button
                              type="button"
                              disabled={verifyingWorkId === k.id}
                              onClick={() => void handleDownloadAndHash(k)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-line-strong text-ink rounded hover:bg-subtle disabled:opacity-50 cursor-pointer"
                            >
                              {verifyingWorkId === k.id && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>تنزيل وبصمة</span>
                            </button>
                          )}
                          {k.rightsStatus !== "approved" && k.rightsStatus !== "revoked" && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRights(k.id, "approved")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-emerald-700/30 text-emerald-700 dark:text-emerald-400 rounded hover:bg-emerald-500/10 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>اعتماد</span>
                            </button>
                          )}
                          {k.rightsStatus !== "revoked" && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRights(k.id, "revoked")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-red-700/30 text-red-700 dark:text-red-400 rounded hover:bg-red-500/10 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>سحب / إزالة</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Takedown & Removal Report Queue */}
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-ink">تسجيل بلاغ حقوق / طلب إزالة فوري</h3>
            <form onSubmit={handleAddTakedown} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-xs text-muted mb-1">المادة المعنية</label>
                <select
                  value={tdWorkId}
                  onChange={(e) => setTdWorkId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                >
                  {project.knowledgeLibrary.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs text-muted mb-1">المبلّغ</label>
                <input
                  type="text"
                  value={tdReporter}
                  onChange={(e) => setTdReporter(e.target.value)}
                  placeholder="صاحب الحق أو المراجع"
                  className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs text-muted mb-1">السبب</label>
                <input
                  type="text"
                  value={tdReason}
                  onChange={(e) => setTdReason(e.target.value)}
                  placeholder="سبب التعليق أو الإزالة..."
                  className="w-full px-3 py-2 text-xs bg-paper border border-line rounded-md text-ink"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full px-3 py-2 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
                >
                  تعليق وحذف
                </button>
              </div>
            </form>

            {takedowns.length > 0 && (
              <div className="divide-y divide-line text-xs pt-2 border-t border-line">
                {takedowns.map((t) => (
                  <div key={t.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-ink font-medium">{t.workTitle}</span>
                    <span className="text-muted">
                      {t.reporter} · {t.reason} · {t.createdAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. SERVER PROVIDERS & RUN LEDGER */}
      {subTab === "models" && (
        <div className="space-y-6">
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  بيئة ربط المزودات الجاهزة للمفاتيح لاحقًا (دون كشفها للمتصفح)
                </h2>
                <p className="text-xs text-muted leading-relaxed mt-1">
                  يمكنك تشغيل الاستوديو الآن بالكامل يدويًا أو بالمزود الافتراضي. وعندما تجهز مفاتيحك لاحقًا أضفها في{" "}
                  <strong>Settings &gt; Secrets</strong> أو ملف <code>.env</code> على الخادم ثم اضغط «تحديث الفحص».
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadProviders()}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded-md hover:bg-subtle cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${providersLoading ? "animate-spin" : ""}`} />
                  <span>تحديث الفحص</span>
                </button>
                {envTemplate && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(envTemplate);
                        onNotify("نُسخ قالب متغيرات .env الفارغ إلى الحافظة.");
                      } catch {
                        onNotify("تعذّر النسخ التلقائي — انسخ القالب يدويًا.", true);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ قالب .env</span>
                  </button>
                )}
              </div>
            </div>
            {envTemplate && (
              <pre
                dir="ltr"
                className="p-3 text-[11px] leading-relaxed font-mono-tabular bg-paper border border-line rounded-lg text-muted overflow-x-auto max-h-48"
              >
                {envTemplate}
              </pre>
            )}
          </div>

          {providersLoading ? (
            <div className="p-8 text-center text-sm text-muted">جارٍ فحص حالة المزودات...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {providers.map((p) => {
                const isSelectedText =
                  p.kind === "text" &&
                  (project.selectedTextProviderId || "gemini-server") === p.id;
                const isSelectedImage =
                  p.kind === "image" &&
                  (project.selectedImageProviderId || "gemini-image") === p.id;
                const isSelected = isSelectedText || isSelectedImage;
                const currentChosenModel =
                  p.kind === "text"
                    ? (isSelectedText && project.selectedTextModel) || p.model
                    : (isSelectedImage && project.selectedImageModel) || p.model;

                return (
                  <article
                    key={p.id}
                    className={`bg-sheet border rounded-xl p-5 space-y-3 ${
                      isSelected ? "border-accent ring-1 ring-accent/40" : "border-line"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">{p.label}</h3>
                        <p className="text-xs font-mono-tabular text-muted mt-0.5">
                          {p.kind === "text" ? "مزود نص وسيناريو" : "مزود رسم ولوحات"} · {currentChosenModel}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          p.configured
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {p.configured ? "مهيأ وجاهز" : "غير مهيأ بالخادم"}
                      </span>
                    </div>

                    <p className="text-xs text-ink leading-relaxed">{p.commercialUseSummary}</p>

                    {p.availableModels && p.availableModels.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-medium text-muted">اختر النموذج المفضل:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {Array.from(new Set(p.availableModels)).map((m) => {
                            const activeModel = isSelected && currentChosenModel === m;
                            return (
                              <button
                                key={`${p.id}-${m}`}
                                type="button"
                                onClick={() => {
                                  if (p.kind === "text") {
                                    onUpdateProject((prev) => ({
                                      ...prev,
                                      selectedTextProviderId: p.id,
                                      selectedTextModel: m,
                                    }));
                                  } else {
                                    onUpdateProject((prev) => ({
                                      ...prev,
                                      selectedImageProviderId: p.id,
                                      selectedImageModel: m,
                                    }));
                                  }
                                  onNotify(`حُدّد «${p.label}» بنموذج ${m}.`);
                                }}
                                className={`px-2 py-1 text-[11px] font-mono-tabular rounded border cursor-pointer ${
                                  activeModel
                                    ? "bg-accent text-white dark:text-slate-950 border-accent"
                                    : "bg-paper border-line-strong text-ink hover:bg-subtle"
                                }`}
                              >
                                {m}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-xs text-muted leading-relaxed">
                      <span className="font-medium text-ink">متغيرات البيئة:</span>{" "}
                      <span className="font-mono-tabular">{p.envVarsRequired.join("، ")}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
                      {p.kind === "text" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateProject((prev) => ({
                                ...prev,
                                selectedTextProviderId: p.id,
                                selectedTextModel: p.availableModels?.[0] || p.model,
                              }));
                              onNotify(
                                `حُدّد «${p.label}» للتشغيلات القادمة فقط (الفصول المعتمدة محفوظة كما هي).`,
                              );
                            }}
                            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                              isSelected
                                ? "bg-accent text-white dark:text-slate-950"
                                : "border border-line-strong text-ink hover:bg-subtle"
                            }`}
                          >
                            {isSelected ? "مختار للنص" : "اختيار للنص"}
                          </button>
                          <button
                            type="button"
                            disabled={!p.configured || testingProviderId === p.id}
                            onClick={() => handleTestProvider(p.id, isSelected ? project.selectedTextModel : undefined)}
                            className="px-3 py-1.5 text-xs font-medium border border-line-strong text-ink rounded hover:bg-subtle disabled:opacity-40 cursor-pointer"
                          >
                            {testingProviderId === p.id ? "جارٍ الاختبار..." : "اختبار الاتصال"}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateProject((prev) => ({
                              ...prev,
                              selectedImageProviderId: p.id,
                              selectedImageModel: p.availableModels?.[0] || p.model,
                            }));
                            onNotify(`حُدّد «${p.label}» كمحرك رسم اللوحات.`);
                          }}
                          className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                            isSelected
                              ? "bg-accent text-white dark:text-slate-950"
                              : "border border-line-strong text-ink hover:bg-subtle"
                          }`}
                        >
                          {isSelected ? "مختار للرسم" : "اختيار للرسم"}
                        </button>
                      )}
                      <a
                        href={p.termsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-accent hover:underline mr-auto"
                      >
                        <span>الشروط الرسمية</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Side-by-side Provider Comparison */}
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  مقارنة حية بين مزودين على عينة مرجعية
                </h2>
                <p className="text-xs text-muted mt-1">
                  إذا كان مزود واحد فقط مهيأ، ينفذ فحص الجاهزية عليه؛ وعند تفعيل مزود ثانٍ يقارنهما جنبًا إلى جنب دون المساس بالـ Canon.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={primaryCompareId}
                  onChange={(e) => setPrimaryCompareId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink"
                >
                  {textProviders.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-muted">مقابل</span>
                <select
                  value={secondaryCompareId}
                  onChange={(e) => setSecondaryCompareId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-paper border border-line rounded text-ink"
                >
                  {textProviders.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isComparing}
                  onClick={handleCompareModels}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {isComparing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  )}
                  <span>تشغيل المقارنة</span>
                </button>
              </div>
            </div>

            {compareResult && (
              <div className={`grid gap-4 ${compareResult.secondary ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
                {[compareResult.primary, ...(compareResult.secondary ? [compareResult.secondary] : [])].map(
                  (col, idx) => (
                    <div key={idx} className="p-4 bg-paper border border-line rounded-lg space-y-2.5 text-xs">
                      <div className="flex items-center justify-between font-mono-tabular text-muted">
                        <span className="font-semibold text-ink">
                          {col.provider} / {col.model}
                        </span>
                        <span>{col.durationMs} ms</span>
                      </div>
                      <p className="text-sm font-medium text-ink">{col.data.verdict}</p>
                      <ul className="list-disc list-inside text-emerald-800 dark:text-emerald-300 space-y-0.5">
                        {col.data.strengths.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                      <ul className="list-disc list-inside text-amber-800 dark:text-amber-300 space-y-0.5">
                        {col.data.risks.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                      <p className="font-display text-sm leading-loose text-ink pt-2 border-t border-line">
                        {col.data.sampleRewrite}
                      </p>
                    </div>
                  ),
                )}
              </div>
            )}
          </div>

          {/* Model Run Ledger */}
          <div className="bg-sheet border border-line rounded-xl overflow-x-auto">
            <div className="p-4 border-b border-line">
              <h2 className="text-sm font-semibold text-ink">سجل التشغيلات (Model Run Ledger)</h2>
            </div>
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2.5 px-4 font-medium">المرحلة</th>
                  <th className="py-2.5 px-4 font-medium">الهدف</th>
                  <th className="py-2.5 px-4 font-medium">المزود / النموذج</th>
                  <th className="py-2.5 px-4 font-medium">المصادر المعتمدة</th>
                  <th className="py-2.5 px-4 font-medium">الحالة</th>
                  <th className="py-2.5 px-4 font-medium">التكلفة</th>
                  <th className="py-2.5 px-4 font-medium">التوقيت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {project.modelRuns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted">
                      لا توجد تشغيلات مسجلة بعد.
                    </td>
                  </tr>
                ) : (
                  project.modelRuns.map((run) => (
                    <tr key={run.id} className="hover:bg-subtle/40">
                      <td className="py-3 px-4 font-medium text-ink whitespace-nowrap">{run.stage}</td>
                      <td className="py-3 px-4 text-ink whitespace-nowrap">{run.chapterLabel}</td>
                      <td className="py-3 px-4 font-mono-tabular text-muted whitespace-nowrap">
                        {run.provider} / {run.model} ({run.promptVersion})
                      </td>
                      <td
                        className="py-3 px-4 text-muted whitespace-nowrap"
                        title={run.ragCitations?.join(" · ") || ""}
                      >
                        {run.ragCitations?.length ? `${run.ragCitations.length} مرجع` : "—"}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={
                            run.status === "completed"
                              ? "text-emerald-700 dark:text-emerald-400 font-medium"
                              : run.status === "cancelled"
                                ? "text-amber-700 dark:text-amber-400 font-medium"
                                : "text-red-700 dark:text-red-400 font-medium"
                          }
                        >
                          {run.status === "completed"
                            ? "مكتمل"
                            : run.status === "cancelled"
                              ? "أُلغي"
                              : "فشل"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted tabular-nums whitespace-nowrap">{run.costDisplay}</td>
                      <td className="py-3 px-4 text-muted tabular-nums whitespace-nowrap">{run.createdAt}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. LEGAL AUDIT & LIVE DEPENDENCY LICENSES */}
      {subTab === "licenses" && (
        <div className="space-y-6">
          <div className="bg-sheet border border-line rounded-xl p-5 space-y-3">
            <h2 className="font-display text-2xl font-bold text-ink">
              تدقيق الاستخدام التجاري للمزودات (ملخص موثّق — ليس استشارة قانونية)
            </h2>
            <p className="text-sm text-muted leading-relaxed">
              لا يوجد مزود سحابي أو محلي «بلا شروط إطلاقًا». الفرق الجوهري هو بين <strong>رخصة الكود</strong>، و<strong>شروط API التجارية وملكية المخرجات</strong>، و<strong>رخصة أوزان النموذج (Model Weights)</strong>.
            </p>
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2.5 px-3 font-medium">المزود</th>
                    <th className="py-2.5 px-3 font-medium">الاستخدام التجاري</th>
                    <th className="py-2.5 px-3 font-medium">التدريب على بياناتك</th>
                    <th className="py-2.5 px-3 font-medium">التحذير الأساسي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {providers.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-3 font-semibold text-ink whitespace-nowrap">
                        <a
                          href={p.termsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-accent hover:underline"
                        >
                          {p.label}
                        </a>
                      </td>
                      <td className="py-3 px-3 text-ink leading-relaxed">{p.commercialUseSummary}</td>
                      <td className="py-3 px-3 text-muted leading-relaxed">{p.trainingPolicy}</td>
                      <td className="py-3 px-3 text-amber-800 dark:text-amber-300 leading-relaxed">
                        {p.termsWarning}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-sheet border border-line rounded-xl overflow-x-auto">
            <div className="p-4 border-b border-line flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">
                جرد تراخيص التبعيات الفعلي (من package.json و node_modules)
              </h2>
              <span className="text-xs text-muted tabular-nums">
                {licenseDate ? `فُحص في ${licenseDate}` : ""}
              </span>
            </div>
            {licensesLoading ? (
              <p className="p-8 text-center text-sm text-muted">جارٍ قراءة التبعيات...</p>
            ) : (
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2.5 px-4 font-medium">الحزمة</th>
                    <th className="py-2.5 px-4 font-medium">النطاق</th>
                    <th className="py-2.5 px-4 font-medium">الإصدار المثبّت</th>
                    <th className="py-2.5 px-4 font-medium">الرخصة المعلنة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {depLicenses.map((d) => (
                    <tr key={`${d.scope}-${d.name}`} className="hover:bg-subtle/40">
                      <td className="py-2.5 px-4 font-mono-tabular font-medium text-ink">{d.name}</td>
                      <td className="py-2.5 px-4 text-muted">
                        {d.scope === "runtime" ? "تشغيل" : "تطوير"}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-muted">{d.version}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-ink">{d.license}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 4. ECONOMICS & ROADMAP */}
      {subTab === "economics" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-ink">حاسبة اقتصاديات القراءة والإعلانات</h2>
              <p className="text-xs text-muted mt-1">
                تقدير نظري غير مضمون: مرات الظهور المحققة ÷ 1000 × eCPM الصافي.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-muted">مشاهدات الصفحة شهريًا</span>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={pageviews}
                  onChange={(e) => setPageviews(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-paper border border-line rounded-md text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted">متوسط الإعلانات القابلة للعرض</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={adsPerPage}
                  onChange={(e) => setAdsPerPage(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-paper border border-line rounded-md text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted">نسبة الامتلاء Fill Rate (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={fillRatePct}
                  onChange={(e) => setFillRatePct(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-paper border border-line rounded-md text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted">eCPM الصافي ($)</span>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={netEcpm}
                  onChange={(e) => setNetEcpm(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-paper border border-line rounded-md text-ink tabular-nums"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-muted">تكلفة الاستضافة والتخزين شهريًا ($)</span>
                <input
                  type="number"
                  min={0}
                  value={monthlyInfraCost}
                  onChange={(e) => setMonthlyInfraCost(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-paper border border-line rounded-md text-ink tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 border-t border-line pt-4 divide-x divide-x-reverse divide-line text-center">
              <div className="px-2">
                <p className="text-[11px] text-muted">الظهور المحقق</p>
                <p className="text-lg font-semibold text-ink tabular-nums mt-1">
                  {realizedImpressions.toLocaleString("en-US")}
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-muted">إيراد نظري</p>
                <p className="text-lg font-semibold text-ink tabular-nums mt-1">
                  ${estimatedRevenue.toFixed(0)}
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] text-muted">الصافي التقديري</p>
                <p
                  className={`text-lg font-semibold tabular-nums mt-1 ${
                    estimatedNet >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-red-700 dark:text-red-400"
                  }`}
                >
                  ${estimatedNet.toFixed(0)}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-sheet border border-line rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-display text-2xl font-bold text-ink">خارطة التنفيذ المرحلية</h2>
              <span className="text-xs text-muted tabular-nums">
                {project.roadmap.filter((r) => r.done).length} / {project.roadmap.length} مكتملة
              </span>
            </div>

            <div className="divide-y divide-line">
              {project.roadmap.map((item) => (
                <label
                  key={item.id}
                  className="py-3 flex items-start gap-3 cursor-pointer hover:bg-subtle/40 px-2 rounded"
                >
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        roadmap: prev.roadmap.map((r) =>
                          r.id === item.id ? { ...r, done: !r.done } : r,
                        ),
                      }))
                    }
                    className="mt-1 accent-accent"
                  />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-accent">{item.phase}</p>
                    <p className={`text-sm ${item.done ? "line-through text-muted" : "text-ink"}`}>
                      {item.title}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
