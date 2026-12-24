import { AlertTriangle, Image as ImageIcon, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { MediaHealthStatus } from "../types/studio";

interface SafeImageProps {
  src: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
  mediaStatus?: MediaHealthStatus;
  onRepair?: () => void;
  repairLabel?: string;
}

export function SafeImage({
  src,
  alt,
  className = "",
  fallbackTitle = "لوحة بدون صورة بعد",
  fallbackSubtitle = "ارفع صورة أو استخدم المواصفة المجمّعة لتوليدها",
  mediaStatus,
  onRepair,
  repairLabel = "إعادة توليد",
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (mediaStatus === "pending") {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-subtle text-muted p-6 text-center select-none ${className}`}
      >
        <Loader2 className="w-6 h-6 animate-spin text-accent" strokeWidth={1.6} />
        <p className="text-sm font-medium text-ink">قيد التوليد والمزامنة...</p>
      </div>
    );
  }

  const isMissingOnServer = mediaStatus === "missing" || (Boolean(src) && failed);

  if (isMissingOnServer) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-amber-950/20 border border-amber-500/30 text-amber-200 p-5 text-center select-none ${className}`}
      >
        <AlertTriangle className="w-6 h-6 text-amber-400" strokeWidth={1.6} />
        <p className="text-sm font-medium text-amber-100">ملف الصورة مفقود على الخادم</p>
        <p className="text-xs max-w-xs leading-relaxed text-amber-200/80">
          المرجع محفوظ في المشروع لكن الملف لم يُعثر عليه على القرص. يمكنك إعادة توليده بأمان.
        </p>
        {onRepair && (
          <button
            type="button"
            onClick={onRepair}
            className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/25 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {repairLabel}
          </button>
        )}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-subtle text-muted p-6 text-center select-none ${className}`}
      >
        <ImageIcon className="w-7 h-7 opacity-60" strokeWidth={1.5} />
        <p className="text-sm font-medium text-ink">{fallbackTitle}</p>
        <p className="text-xs max-w-xs leading-relaxed">{fallbackSubtitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
