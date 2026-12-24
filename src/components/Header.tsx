import { SlidersHorizontal } from "lucide-react";
import type { StudioTab } from "../types/studio";

interface HeaderProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  onOpenExport: () => void;
  onOpenProviders: () => void;
  activeProviderLabel: string;
}

const NAV_ITEMS: { id: StudioTab; label: string }[] = [
  { id: "overview", label: "المشروع" },
  { id: "bible", label: "الموسوعة" },
  { id: "workspace", label: "الفصول واللوحات" },
  { id: "automation", label: "الأتمتة" },
  { id: "reader", label: "القارئ" },
  { id: "library", label: "المكتبة" },
];

export function Header({
  activeTab,
  onTabChange,
  onOpenExport,
  onOpenProviders,
  activeProviderLabel,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-15 bg-sheet/95 backdrop-blur-sm border-b border-line px-4 md:px-8 flex items-center justify-between gap-4 md:gap-8">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onTabChange("overview")}
        className="font-display text-2xl font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent rounded"
      >
        سِفر
      </button>

      {/* Zone 2: Clean single-line typography navigation links */}
      <nav
        aria-label="أقسام الاستوديو"
        className="flex items-center gap-4 md:gap-7 overflow-x-auto no-scrollbar py-1"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent rounded ${
                isActive ? "text-accent" : "text-muted hover:text-ink"
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-0 h-[2px] bg-accent rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Direct Provider/Model Switcher + Export */}
      <div className="shrink-0 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenProviders}
          title={`تحديد مزود الخدمة والنموذج: ${activeProviderLabel}`}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-line-strong text-ink bg-paper rounded-md hover:bg-subtle transition-colors duration-150 whitespace-nowrap cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-accent shrink-0" />
          <span dir="ltr" className="font-mono-tabular max-w-[150px] truncate">
            {activeProviderLabel.split("·").pop()?.trim() || activeProviderLabel}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          className="px-4 py-2 text-xs md:text-sm font-medium bg-accent text-white dark:text-slate-950 rounded-md hover:bg-accent-hover transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          حفظ وتصدير
        </button>
      </div>
    </header>
  );
}
