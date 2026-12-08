"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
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
          <Link href={`/app/fund/${f.identity.scheme_code}`} className="inline-flex items-center gap-2 self-start rounded-md font-medium hover:underline">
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
    <div className="page-grid flex flex-col gap-6 pt-6 lg:pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-page-title">Your five funds</h1>
          {data && <p className="max-w-[72ch] text-body text-ink-soft">{data.summary_sentence}</p>}
          <SnapshotLabel source={source} />
        </div>
        <ThresholdStepper value={threshold} onChange={setThreshold} />
      </div>

      {error && !data ? (
        <LoadError message={error.message} />
      ) : isLoading || !data ? (
        <Skeleton rows={5} label="Loading the passbook" />
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {data.funds.map((f, i) => (
              <li key={f.identity.scheme_code} className="rise min-w-0" style={{ "--d": `${i * 70}ms` } as CSSProperties}>
                <Link href={`/app/fund/${f.identity.scheme_code}`} className="card card-hover flex h-full flex-col gap-3 p-4">
                  <span className="flex items-center gap-2 text-small font-medium">
                    <FundDot colour={f.identity.colour} />
                    <span className="truncate">{f.identity.short_name}</span>
                  </span>
                  <span className="text-[22px] leading-7 font-semibold tabular-nums">{f.latest?.nav_display ?? "–"}</span>
                  <span className="flex items-center gap-2 text-caption text-ink-soft">
                    <Change f={f} n="1" /> 1 day
                  </span>
                  <span className="mt-auto [&_svg]:h-auto [&_svg]:w-full">
                    <Sparkline points={f.sparkline} colour={f.identity.colour} width={200} height={52} label={`${f.identity.short_name}: ${f.sparkline_label}`} />
                  </span>
                  <span className="flex items-center justify-between border-t border-rule pt-2 text-caption text-ink-soft">
                    30 days <Change f={f} n="30" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <section aria-labelledby="table-title" className="card hidden overflow-hidden md:block">
            <h2 id="table-title" className="px-4 pt-4 pb-3 text-[17px] font-semibold">
              Compare at a glance
            </h2>
            <LedgerTable
              caption="Your five funds"
              columns={columns}
              rows={data.funds}
              rowKey={(f) => f.identity.scheme_code}
              rowHref={(f) => `/app/fund/${f.identity.scheme_code}`}
            />
          </section>
          <DateRangeCaption range={data.funds[0]?.changes["30"]?.date_range} prefix="30-day date range: " />

          <section aria-labelledby="moves-title" className="card flex flex-col overflow-hidden">
            <h2 id="moves-title" className="px-4 pt-4 pb-3 text-[17px] font-semibold">
              Recent big moves
            </h2>
            {data.recent_moves.length === 0 ? (
              <p className="px-4 pb-4 text-body text-ink-soft">{data.recent_moves_empty}</p>
            ) : (
              <ul>
                {data.recent_moves.map((m: MoveDay) => (
                  <li key={`${m.scheme_code}-${m.date}`} className="border-t border-rule">
                    <Link href={`/app/fund/${m.scheme_code}`} className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-2 transition-colors hover:bg-surface sm:grid-cols-[9rem_1fr_8rem_6rem]">
                      <span className="text-small text-ink-soft">{m.date_display}</span>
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
