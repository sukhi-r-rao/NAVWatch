"use client";

import Link from "next/link";
import type { MoveDay, OverviewFund } from "@/lib/api-types";
import { thresholdParam } from "@/lib/api";
import { useOverview } from "@/lib/server";
import { useSettings } from "@/lib/settings";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundChip, FundDot } from "@/components/ui/FundChip";
import { LedgerTable, type Column } from "@/components/ui/LedgerTable";
import { Skeleton } from "@/components/ui/Skeleton";
import { Sparkline } from "@/components/ui/Sparkline";
import { ThresholdStepper } from "@/components/ui/ThresholdControl";
import { DateRangeCaption } from "@/components/ui/Text";
import { LoadError, SnapshotLabel } from "@/components/app/bits";

/** Sorting only orders rows by the backend's raw values; nothing is calculated here. */
const pctOf = (f: OverviewFund, n: string) => {
  const c = f.changes[n];
  return c ? Number(c.pct) : null;
};

function Change({ f, n }: { f: OverviewFund; n: string }) {
  const c = f.changes[n];
  return c ? <ChangeValue display={c.pct_display} direction={c.direction} /> : <span className="text-ink-soft">–</span>;
}

/** Overview (spec 7.1): the passbook table of the five funds and the recent big moves. */
export default function OverviewPage() {
  const { threshold, setThreshold } = useSettings();
  const t = thresholdParam(threshold);
  const { data, source, isLoading, error } = useOverview(t);
  const tDisplay = data?.threshold_display ?? `±${t}%`;

  const columns: Column<OverviewFund>[] = [
    {
      key: "fund",
      header: "Fund",
      render: (f) => (
        <span className="flex flex-col">
          <Link href={`/app/fund/${f.identity.scheme_code}`} className="inline-flex items-center gap-2 self-start rounded-[2px] font-medium hover:underline">
            <FundDot colour={f.identity.colour} />
            {f.identity.short_name}
          </Link>
          <span className="pl-4 text-caption text-ink-soft">{f.identity.category}</span>
        </span>
      ),
    },
    { key: "nav", header: "Latest NAV", align: "right", render: (f) => <span className="font-medium">{f.latest?.nav_display ?? "–"}</span> },
    { key: "date", header: "NAV date", render: (f) => <span className="whitespace-nowrap text-ink-soft">{f.latest?.date_display ?? "–"}</span> },
    { key: "c1", header: "1 day", align: "right", sortValue: (f) => pctOf(f, "1"), render: (f) => <Change f={f} n="1" /> },
    { key: "c7", header: "7 days", align: "right", sortValue: (f) => pctOf(f, "7"), render: (f) => <Change f={f} n="7" /> },
    { key: "c30", header: "30 days", align: "right", sortValue: (f) => pctOf(f, "30"), render: (f) => <Change f={f} n="30" /> },
    {
      key: "spark",
      header: "Trend",
      render: (f) => <Sparkline points={f.sparkline} colour={f.identity.colour} label={`${f.identity.short_name}: ${f.sparkline_label}`} />,
    },
    {
      key: "over",
      header: `Days over ${tDisplay}`,
      align: "right",
      sortValue: (f) => f.days_over_threshold,
      render: (f) => (
        <span>
          {f.days_over_threshold}
          <span className="text-ink-soft"> of {f.total_days}</span>
        </span>
      ),
    },
  ];

  return (
    <div className="page-grid flex flex-col gap-8 pt-6 lg:pt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-page-title">Your five funds</h1>
        <ThresholdStepper value={threshold} onChange={setThreshold} />
      </div>

      {error && !data ? (
        <LoadError message={error.message} />
      ) : isLoading || !data ? (
        <Skeleton rows={5} label="Loading the passbook" />
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-lead max-w-[64ch]">{data.summary_sentence}</p>
            <SnapshotLabel source={source} />
          </div>

          {/* Desktop: the passbook table */}
          <div className="hidden border-t-2 border-ink bg-sheet md:block">
            <LedgerTable
              caption="Your five funds"
              columns={columns}
              rows={data.funds}
              rowKey={(f) => f.identity.scheme_code}
              rowHref={(f) => `/app/fund/${f.identity.scheme_code}`}
            />
          </div>

          {/* Phones: 2-line ledger entries */}
          <ul className="border-t-2 border-ink bg-sheet md:hidden">
            {data.funds.map((f) => (
              <li key={f.identity.scheme_code} className="border-b border-rule last:border-b-0">
                <Link href={`/app/fund/${f.identity.scheme_code}`} className="flex min-h-16 flex-col justify-center gap-1 px-4 py-3">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <FundDot colour={f.identity.colour} />
                      {f.identity.short_name}
                    </span>
                    <span className="font-bold tabular-nums">{f.latest?.nav_display ?? "–"}</span>
                  </span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-small text-ink-soft">
                    <span className="inline-flex gap-1">
                      1D <Change f={f} n="1" />
                    </span>
                    <span className="inline-flex gap-1">
                      7D <Change f={f} n="7" />
                    </span>
                    <span className="inline-flex gap-1">
                      30D <Change f={f} n="30" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <DateRangeCaption range={data.funds[0]?.changes["30"]?.date_range} prefix="30-day date range: " />

          <section aria-labelledby="moves-title" className="flex flex-col gap-3 pt-4">
            <h2 id="moves-title" className="text-section">
              Recent big moves
            </h2>
            {data.recent_moves.length === 0 ? (
              <p className="text-body text-ink-soft">{data.recent_moves_empty}</p>
            ) : (
              <ul className="border-t border-rule">
                {data.recent_moves.map((m: MoveDay) => (
                  <li key={`${m.scheme_code}-${m.date}`} className="border-b border-rule">
                    <Link href={`/app/fund/${m.scheme_code}`} className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-1 py-2 hover:bg-sheet sm:grid-cols-[9rem_1fr_8rem_6rem]">
                      <span className="text-small text-ink-soft sm:order-none">{m.date_display}</span>
                      <span className="col-start-1 row-start-2 sm:col-auto sm:row-auto">
                        <FundChip name={m.short_name} colour={m.colour} />
                      </span>
                      <span className="text-right font-medium tabular-nums">{m.nav_display}</span>
                      <span className="text-right">
                        <ChangeValue display={m.pct_display} direction={m.direction} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
