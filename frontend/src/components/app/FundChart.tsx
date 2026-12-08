"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { Day } from "@/lib/api-types";
import { DateRangeCaption } from "@/components/ui/Text";

import type { Point } from "@/components/charts/FundLineChart";

const FundLineChart = dynamic(() => import("@/components/charts/FundLineChart"), { ssr: false });

/**
 * Fund NAV chart (spec 7.2): fund colour, 2 px, ₹ axis with 4 ticks, dates every 5 trading days,
 * crossing days as 6 px violet dots, hover crosshair with "02 Dec 2026, ₹231.5950, +2.15%".
 * NAVs are parsed only to place points; every label shown is a backend display string.
 */
export function FundChart({ series, colour, dateRange, name }: { series: Day[]; colour: string; dateRange: string | null; name: string }) {
  const [asTable, setAsTable] = useState(false);
  const data: Point[] = series.map((d) => ({ ...d, y: Number(d.nav), label: d.date_display.slice(0, 6) }));
  const first = series[0], last = series[series.length - 1];
  const ticks = data.filter((_, i) => i % 5 === 0).map((d) => d.label);

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex justify-end">
        <button type="button" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable} className="text-small font-medium underline underline-offset-[3px]">
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>
      {asTable ? (
        <div className="max-h-[360px] overflow-auto border-t border-rule">
          <table className="w-full border-collapse text-small">
            <caption className="sr-only">NAV by date for {name}</caption>
            <thead className="sticky top-0 bg-sheet">
              <tr className="border-b border-rule">
                <th scope="col" className="h-9 px-2 text-left font-medium text-ink-soft">Date</th>
                <th scope="col" className="px-2 text-right font-medium text-ink-soft">NAV</th>
                <th scope="col" className="px-2 text-right font-medium text-ink-soft">Change</th>
              </tr>
            </thead>
            <tbody>
              {series.map((d) => (
                <tr key={d.date} className="h-9 border-b border-rule">
                  <td className="px-2">{d.date_display}</td>
                  <td className="px-2 text-right tabular-nums">{d.nav_display}</td>
                  <td className="px-2 text-right tabular-nums">{d.pct_display ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="h-[300px] w-full lg:h-[340px]"
          role="img"
          aria-label={first && last ? `${name} NAV from ${first.nav_display} on ${first.date_display} to ${last.nav_display} on ${last.date_display}.` : `${name} NAV chart`}
        >
          <FundLineChart data={data} ticks={ticks} colour={colour} />
        </div>
      )}
      <figcaption>
        <DateRangeCaption range={dateRange} />
      </figcaption>
    </figure>
  );
}
