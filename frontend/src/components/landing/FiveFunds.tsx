"use client";

import { useMemo, useState } from "react";
import type { CompareFund } from "@/lib/api-types";
import type { Snapshot } from "@/lib/snapshot";
import { CompareChart } from "@/components/app/CompareChart";
import { FundChip } from "@/components/ui/FundChip";

/**
 * "Five funds, one scale" (spec 5.6): indexed values (start = 100) from the snapshot.
 * Values are already calculated by the backend; numbers are parsed only to place points.
 */
export function FiveFunds({ snapshot }: { snapshot: Snapshot }) {
  const { funds, compare } = snapshot;
  const [focus, setFocus] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const days = funds[0]?.threshold_lookup["1.0"]?.total_days;

  // The snapshot's compare data in the API's shape, so the landing chart is the app's chart.
  const chartFunds: CompareFund[] = useMemo(
    () =>
      compare.funds.map((cf) => {
        const f = funds.find((x) => x.scheme_code === cf.scheme_code)!;
        return {
          identity: { scheme_code: f.scheme_code, short_name: f.short_name, official_name: f.official_name, category: f.category, colour: f.colour, groww_url: f.groww_url },
          included: true,
          points: cf.points,
          change_30_display: cf.change_30_display,
        };
      }),
    [compare, funds],
  );

  const fundOf = (code: number) => funds.find((f) => f.scheme_code === code)!;

  return (
    <section aria-labelledby="five-title" className="page-grid flex flex-col gap-6 py-16 lg:py-32">
      <div className="flex max-w-[62ch] flex-col gap-3">
        <h2 id="five-title" className="text-section">
          Five funds, one scale
        </h2>
        <p className="text-lead text-ink-soft">
          A debt fund and a defence fund don&apos;t move alike. Here is how differently they moved over the same {days ?? "recent"} trading days.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="list" aria-label="Funds">
          {compare.funds.map((cf) => {
            const f = fundOf(cf.scheme_code);
            return (
              <span role="listitem" key={cf.scheme_code}>
                <FundChip
                  as="button"
                  name={`${f.short_name} ${cf.change_30_display ?? ""}`.trim()}
                  colour={f.colour}
                  selected={focus === cf.scheme_code}
                  onMouseEnter={() => setFocus(cf.scheme_code)}
                  onMouseLeave={() => setFocus(null)}
                  onFocus={() => setFocus(cf.scheme_code)}
                  onBlur={() => setFocus(null)}
                />
              </span>
            );
          })}
        </div>
        <button type="button" onClick={() => setAsTable((v) => !v)} className="text-small font-medium underline underline-offset-[3px]" aria-pressed={asTable}>
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>

      <CompareChart funds={chartFunds} focus={focus} asTable={asTable} />
      <p className="text-caption text-ink-soft">{compare.caption}</p>
    </section>
  );
}
