"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";

export interface Column<R> {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: R) => ReactNode;
  /** Optional sort key; the backend supplies raw values for this, the table only orders rows. */
  sortValue?: (row: R) => number | string | null;
  className?: string;
}

/**
 * Ledger table (spec 9.5): ruled rows, no zebra, no card, sticky header, numbers right-aligned.
 * Sortable headers show a caret; the default order is always the order given (fund order).
 */
export function LedgerTable<R>({
  columns,
  rows,
  rowKey,
  caption,
  onRowClick,
  rowHref,
  stickyFirst = true,
}: {
  columns: Column<R>[];
  rows: R[];
  rowKey: (r: R) => string | number;
  caption?: string;
  onRowClick?: (r: R) => void;
  rowHref?: (r: R) => string;
  stickyFirst?: boolean;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [rows, sort, columns]);

  const cycle = (key: string) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: -1 } : s.dir === -1 ? { key, dir: 1 } : null));

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-small">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="sticky top-0 z-[1] bg-sheet">
          <tr className="border-b border-rule">
            {columns.map((c, i) => {
              const active = sort?.key === c.key;
              const align = c.align === "right" ? "text-right" : "text-left";
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}
                  className={`h-10 px-3 font-medium text-ink-soft ${align} ${i === 0 && stickyFirst ? "sticky left-0 bg-sheet" : ""}`}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => cycle(c.key)}
                      className={`inline-flex items-center gap-1 hover:text-ink ${c.align === "right" ? "flex-row-reverse" : ""}`}
                    >
                      {c.header}
                      {active ? (
                        sort!.dir === 1 ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden /> : <ChevronDown size={14} strokeWidth={1.5} aria-hidden />
                      ) : (
                        <ChevronDown size={14} strokeWidth={1.5} aria-hidden className="opacity-30" />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const href = rowHref?.(r);
            return (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : href ? () => router.push(href) : undefined}
                className={`h-14 border-b border-rule transition-colors duration-[120ms] hover:bg-paper ${onRowClick || href ? "cursor-pointer" : ""}`}
              >
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={`px-3 ${c.align === "right" ? "text-right tabular-nums" : "text-left"} ${
                      i === 0 && stickyFirst ? "sticky left-0 bg-inherit" : ""
                    } ${c.className ?? ""}`}
                  >
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
