import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, HelpCircle, X } from "lucide-react";

export interface GuideSpec {
  summary: string;
  colors?: string;
  action?: string;
  label?: string;
}

export interface LegendItem {
  label: string;
  color: string;
  sub?: string;
}

export function InfoGuide({
  guide,
  compact = false,
}: {
  guide: GuideSpec;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={compact ? "mt-2" : "mb-3"}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2D2B4] bg-[#FFFDF8] px-2.5 py-1 text-[11.5px] font-semibold text-[#6D3B18] transition hover:border-[#821912]/40 hover:bg-[#FBF3E4]"
      >
        <HelpCircle className="h-3.5 w-3.5 text-[#821912]" />
        <span>{guide.label || "What does this show?"}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] px-3.5 py-2.5 text-[12px] leading-relaxed text-[#3D2E25] shadow-2xs">
          <p>{guide.summary}</p>
          {guide.colors && (
            <p className="mt-1.5 text-[11.5px] text-[#5B483B]">
              <strong className="font-bold text-[#1F1815]">Colors:</strong> {guide.colors}
            </p>
          )}
          {guide.action && (
            <p className="mt-1 text-[11.5px] text-[#5B483B]">
              <strong className="font-bold text-[#1F1815]">Try clicking:</strong> {guide.action}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function ColorLegend({
  title,
  items,
}: {
  title?: string;
  items: LegendItem[];
}) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[#EADEC7] bg-[#FFFDF9] px-3 py-2">
      {title && (
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#7A6657]">{title}:</span>
      )}
      {items.map((item) => (
        <span
          key={`${item.label}-${item.color}`}
          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#2A201B]"
        >
          <span
            className="inline-block h-3 w-3 shrink-0 rounded-full border border-black/15"
            style={{ backgroundColor: item.color }}
          />
          <span>{item.label}</span>
          {item.sub && <span className="text-[10.5px] text-[#7A6657]">({item.sub})</span>}
        </span>
      ))}
    </div>
  );
}

export function PrayaganchalCrest({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-2xs"
    >
      <rect width="48" height="48" rx="12" fill="url(#prayagGrad)" />
      <rect x="1" y="1" width="46" height="46" rx="11" stroke="#F4C97A" strokeOpacity="0.65" strokeWidth="1.2" />
      <path
        d="M24 9C24 9 20.5 14 20.5 18.5C20.5 20.9 22 22.8 24 23.6C26 22.8 27.5 20.9 27.5 18.5C27.5 14 24 9 24 9Z"
        fill="#FDF4DF"
      />
      <path
        d="M14.5 15.5C14.5 15.5 15.5 21 19 23.5C21.2 25 23.5 24.5 24 24.2C21.2 21.8 18.8 17.8 14.5 15.5Z"
        fill="#F6C873"
      />
      <path
        d="M33.5 15.5C33.5 15.5 32.5 21 29 23.5C26.8 25 24.5 24.5 24 24.2C26.8 21.8 29.2 17.8 33.5 15.5Z"
        fill="#F6C873"
      />
      <path
        d="M11 26.5C15.5 24.5 20 26.2 24 27.8C28 26.2 32.5 24.5 37 26.5C33.5 29 28.8 30.2 24 30.2C19.2 30.2 14.5 29 11 26.5Z"
        fill="#FDF4DF"
        fillOpacity="0.92"
      />
      <path
        d="M9.5 33.5C14.5 30.8 19.5 34.5 24 34.5C28.5 34.5 33.5 30.8 38.5 33.5"
        stroke="#F6C873"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M13 38C16.8 36.2 20.5 38.5 24 38.5C27.5 38.5 31.2 36.2 35 38"
        stroke="#FDF4DF"
        strokeOpacity="0.7"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="prayagGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9E2118" />
          <stop offset="1" stopColor="#6D120C" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Card({
  title,
  subtitle,
  rightSlot,
  guide,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  guide?: GuideSpec;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-[#E8DBC2] bg-white p-3.5 shadow-xs sm:p-5 ${className}`}>
      {(title || subtitle || rightSlot || guide) && (
        <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2.5 sm:mb-4 sm:gap-3">
          <div className="min-w-0 flex-1">
            {title && <h3 className="text-[14.5px] font-bold tracking-tight text-[#1F1815] sm:text-[15.5px]">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs leading-snug text-[#6E5C4F] sm:text-[13px]">{subtitle}</p>}
            {guide && <InfoGuide guide={guide} compact />}
          </div>
          {rightSlot && <div className="w-full sm:w-auto">{rightSlot}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex min-h-[84px] flex-col justify-between rounded-2xl border border-[#E8DBC2] bg-white px-3.5 py-3 shadow-xs sm:min-h-[104px] sm:px-5 sm:py-4">
      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#7A6657] sm:text-[11px]">{label}</div>
      <div className="my-1 text-lg font-extrabold tracking-tight text-[#1F1815] tabular-nums sm:text-2xl">{value}</div>
      <div className="line-clamp-2 text-[11px] leading-snug text-[#6E5C4F] sm:text-xs">{sub}</div>
    </div>
  );
}

export function TakeawayBar({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#E8DBC2] border-l-4 border-l-[#821912] bg-[#FFFDF8] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#3D2E25] shadow-xs sm:px-4 sm:py-3 sm:text-[13.5px]">
      {children}
    </div>
  );
}

export function MobileSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[1px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[#E8DBC2] bg-[#FAF5EB] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex flex-col items-center pt-2 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[#D6C5A7]" />
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-[#E8DBC2] bg-white px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-bold text-[#1F1815]">{title}</h3>
            {subtitle && <p className="mt-0.5 truncate text-xs text-[#6E5C4F]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8DBC2] bg-[#FAF5EB] text-[#5C4E45] hover:bg-[#F3E9D6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
        {footer && (
          <div className="border-t border-[#E8DBC2] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function SimpleTable({
  columns,
  rows,
  maxHeight = 380,
  onRowClick,
  mobileCard,
}: {
  columns: { key: string; label: string; align?: "left" | "right"; format?: (val: unknown, row: Record<string, unknown>) => string }[];
  rows: Record<string, unknown>[];
  maxHeight?: number;
  onRowClick?: (row: Record<string, unknown>, idx: number) => void;
  mobileCard?: (row: Record<string, unknown>, idx: number) => ReactNode;
}) {
  return (
    <>
      {mobileCard && (
        <div className="space-y-2.5 md:hidden">
          {rows.length === 0 ? (
            <div className="rounded-xl border border-[#E8DBC2] bg-[#FFFDF8] px-4 py-6 text-center text-xs text-[#6E5C4F]">
              No matching records found.
            </div>
          ) : (
            rows.map((row, idx) => (
              <div
                key={idx}
                onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                className={`rounded-xl border border-[#E8DBC2] bg-[#FFFDF9] p-3 transition ${
                  onRowClick ? "cursor-pointer active:scale-[0.99] active:bg-[#FDF3E3]" : ""
                }`}
              >
                {mobileCard(row, idx)}
              </div>
            ))
          )}
        </div>
      )}

      <div
        className={`${mobileCard ? "hidden md:block" : "block"} overflow-auto overscroll-x-contain rounded-xl border border-[#E8DBC2]`}
        style={{ maxHeight: `${maxHeight}px` }}
      >
        <table className="min-w-full divide-y divide-[#EFE5D1] text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-[#FAF4E8] text-[11px] font-bold uppercase tracking-wider text-[#6E5C4F]">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-3.5 py-2.5 ${c.align === "right" ? "text-right" : ""}`}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F4ECDC] bg-white">
            {rows.map((row, idx) => (
              <tr
                key={idx}
                onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                className={onRowClick ? "cursor-pointer transition-colors hover:bg-[#FDF6E9]" : "hover:bg-[#FFFDF8]"}
              >
                {columns.map((c) => {
                  const raw = row[c.key];
                  const txt = c.format ? c.format(raw, row) : raw === null || raw === undefined ? "" : String(raw);
                  return (
                    <td key={c.key} className={`whitespace-nowrap px-3.5 py-2 text-[#2D201B] ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                      {txt}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
