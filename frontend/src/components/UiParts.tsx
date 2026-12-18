import type { ReactNode } from "react";

export function Card({
  title,
  subtitle,
  rightSlot,
  children,
}: {
  title?: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
      {(title || subtitle || rightSlot) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p>}
          </div>
          {rightSlot}
        </div>
      )}
      {children}
    </div>
  );
}

export function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex min-h-[104px] flex-col justify-between rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-xs">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="my-1 text-2xl font-bold tracking-tight text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}

export function TakeawayBar({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 border-l-4 border-l-blue-600 bg-white px-4 py-3 text-[13.5px] leading-relaxed text-slate-700 shadow-xs">
      {children}
    </div>
  );
}

export function SimpleTable({
  columns,
  rows,
  maxHeight = 380,
  onRowClick,
}: {
  columns: { key: string; label: string; align?: "left" | "right"; format?: (val: unknown, row: Record<string, unknown>) => string }[];
  rows: Record<string, unknown>[];
  maxHeight?: number;
  onRowClick?: (row: Record<string, unknown>, idx: number) => void;
}) {
  return (
    <div className="overflow-auto rounded-xl border border-slate-200" style={{ maxHeight: `${maxHeight}px` }}>
      <table className="min-w-full divide-y divide-slate-200 text-left text-[13px]">
        <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap px-3.5 py-2.5 ${c.align === "right" ? "text-right" : ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row, idx) => (
            <tr
              key={idx}
              onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
              className={onRowClick ? "cursor-pointer transition-colors hover:bg-blue-50/60" : "hover:bg-slate-50/70"}
            >
              {columns.map((c) => {
                const raw = row[c.key];
                const txt = c.format ? c.format(raw, row) : raw === null || raw === undefined ? "" : String(raw);
                return (
                  <td key={c.key} className={`whitespace-nowrap px-3.5 py-2 text-slate-700 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                    {txt}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
