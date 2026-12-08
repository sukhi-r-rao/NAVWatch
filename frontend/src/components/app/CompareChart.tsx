"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import type { CompareFund } from "@/lib/api-types";

import type { Row } from "@/components/charts/CompareLineChart";

const CompareLineChart = dynamic(() => import("@/components/charts/CompareLineChart"), { ssr: false });

/**
 * Indexed 2D line chart for /app/compare (spec 7.3, same rules as landing 5.6). The raw `indexed`
 * string is parsed only to place points; tooltips show the backend's display strings.
 */
export function CompareChart({ funds, focus, asTable = false }: { funds: CompareFund[]; focus: number | null; asTable?: boolean }) {
  const { rows, display } = useMemo(() => {
    const byDate = new Map<string, Row>();
    const display = new Map<string, string>();
    for (const cf of funds) {
      const code = cf.identity.scheme_code;
      for (const p of cf.points) {
        const row = byDate.get(p.date) ?? ({ date: p.date, label: p.date_display.slice(0, 6) } as Row);
        row[String(code)] = Number(p.indexed);
        byDate.set(p.date, row);
        display.set(`${p.date}|${code}`, `${p.indexed_display} (${p.nav_display})`);
      }
    }
    return { rows: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), display };
  }, [funds]);

  const byCode = new Map(funds.map((f) => [f.identity.scheme_code, f.identity]));

  if (asTable)
    return (
      <div className="overflow-x-auto border-t-2 border-ink bg-sheet">
        <table className="w-full border-collapse text-small">
          <caption className="sr-only">Indexed values, each fund rescaled to 100 on its first date</caption>
          <thead>
            <tr className="border-b border-rule">
              <th scope="col" className="sticky left-0 h-10 bg-sheet px-3 text-left font-medium text-ink-soft">
                Date
              </th>
              {funds.map((cf) => (
                <th key={cf.identity.scheme_code} scope="col" className="px-3 text-right font-medium whitespace-nowrap text-ink-soft">
                  {cf.identity.short_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.date} className="h-10 border-b border-rule">
                <th scope="row" className="sticky left-0 bg-sheet px-3 text-left font-normal whitespace-nowrap">
                  {funds.flatMap((cf) => cf.points).find((p) => p.date === r.date)?.date_display ?? r.date}
                </th>
                {funds.map((cf) => (
                  <td key={cf.identity.scheme_code} className="px-3 text-right tabular-nums">
                    {cf.points.find((p) => p.date === r.date)?.indexed_display ?? "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div
      className="h-[320px] w-full lg:h-[420px]"
      role="img"
      aria-label={`Indexed NAVs. ${funds.map((cf) => `${cf.identity.short_name} ${cf.change_30_display ?? "no change data"}`).join(", ")}.`}
    >
      <CompareLineChart funds={funds} focus={focus} rows={rows} display={display} byCode={byCode} />
    </div>
  );
}
