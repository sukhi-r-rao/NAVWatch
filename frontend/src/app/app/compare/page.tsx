"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CompareRow } from "@/lib/api-types";
import { thresholdParam } from "@/lib/api";
import { useCompare } from "@/lib/server";
import { useSettings } from "@/lib/settings";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundChip, FundDot } from "@/components/ui/FundChip";
import { LedgerTable } from "@/components/ui/LedgerTable";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import { DateRangeCaption, Disclaimer } from "@/components/ui/Text";
import { LoadError, SnapshotLabel } from "@/components/app/bits";
import { CompareChart } from "@/components/app/CompareChart";

const CompareRibbons = dynamic(() => import("@/components/three/CompareRibbons"), { ssr: false });

const VIEW_KEY = "navwatch-compare-view";
type View = "chart" | "3d";

/** Compare (spec 7.3): "Five funds, one scale", fund toggles, Chart | 3D view, comparison table. */
export default function ComparePage() {
  const { threshold, reduce3d } = useSettings();
  const { data, source, isLoading, error } = useCompare(thresholdParam(threshold));
  const [off, setOff] = useState<Set<number>>(new Set());
  const [focus, setFocus] = useState<number | null>(null);
  const [view, setView] = useState<View>("chart");
  const [webgl, setWebgl] = useState(true);
  const [asTable, setAsTable] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === "3d") setView("3d");
    } catch {}
    try {
      setWebgl(!!document.createElement("canvas").getContext("webgl2"));
    } catch {
      setWebgl(false);
    }
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  const funds = useMemo(() => (data?.funds ?? []).filter((f) => f.included && !off.has(f.identity.scheme_code)), [data, off]);
  const onCount = (data?.funds ?? []).filter((f) => f.included).length - off.size;

  const toggle = (code: number) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else if (onCount > 2) next.add(code); // at least 2 funds stay on (spec 7.3)
      return next;
    });

  if (error && !data) return <div className="page-grid pt-10"><LoadError message={error.message} /></div>;
  if (isLoading || !data)
    return (
      <div className="page-grid flex flex-col gap-6 pt-10">
        <Skeleton rows={8} label="Loading the comparison" />
      </div>
    );

  const use3d = view === "3d" && webgl && !reduce3d;
  const tDisplay = data.threshold_display;

  return (
    <div className="page-grid flex flex-col gap-10 pt-6 lg:pt-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-page-title">Five funds, one scale</h1>
        <p className="max-w-[62ch] text-body text-ink-soft">{data.caption}</p>
        <SnapshotLabel source={source} />
      </header>

      <section aria-label="Indexed chart" className="card flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Funds shown (at least 2)">
            {data.funds.map((cf) => {
              const code = cf.identity.scheme_code;
              const on = cf.included && !off.has(code);
              return (
                <FundChip
                  key={code}
                  as="button"
                  name={`${cf.identity.short_name}${cf.change_30_display ? ` ${cf.change_30_display}` : ""}`}
                  colour={cf.identity.colour}
                  selected={on}
                  aria-pressed={on}
                  disabled={!cf.included || (on && onCount <= 2)}
                  title={!cf.included ? "Not enough entries yet" : on && onCount <= 2 ? "At least 2 funds stay on" : undefined}
                  onClick={() => toggle(code)}
                  onMouseEnter={() => on && setFocus(code)}
                  onMouseLeave={() => setFocus(null)}
                  onFocus={() => on && setFocus(code)}
                  onBlur={() => setFocus(null)}
                  className={`${on ? "" : "opacity-50"} disabled:cursor-not-allowed`}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-4">
          {view === "chart" && (
            <button type="button" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable} className="text-small font-medium underline underline-offset-[3px]">
              {asTable ? "View as chart" : "View as table"}
            </button>
          )}
          <SegmentedControl
            label="View"
            options={[
              { value: "chart", label: "Chart" },
              { value: "3d", label: "3D view" },
            ]}
            value={view}
            onChange={changeView}
          />
          </div>
        </div>

        {use3d ? (
          <div className="h-[360px] rounded-2xl border border-rule bg-sheet lg:h-[460px]">
            <CompareRibbons funds={funds} focus={focus} />
          </div>
        ) : (
          <>
            {view === "3d" && (
              <p className="text-small text-ink-soft">
                {reduce3d ? "Reduce 3D is on in settings, so the 2D chart is shown." : "3D isn't available in this browser, so the 2D chart is shown."}
              </p>
            )}
            <CompareChart funds={funds} focus={focus} asTable={asTable} />
          </>
        )}
        <DateRangeCaption range={data.date_range} />
        {data.notes.map((n) => (
          <p key={n} className="text-small text-ink-soft">
            {n}
          </p>
        ))}
      </section>

      <section aria-labelledby="table-title" className="flex flex-col gap-3">
        <h2 id="table-title" className="text-section">
          Side by side
        </h2>
        <div className="card overflow-hidden">
          <LedgerTable<CompareRow>
            caption="Comparison of the five funds over the past 30 days, in fund order"
            rows={data.table}
            rowKey={(r) => r.identity.scheme_code}
            rowHref={(r) => `/app/fund/${r.identity.scheme_code}`}
            columns={[
              {
                key: "fund",
                header: "Fund",
                render: (r) => (
                  <Link href={`/app/fund/${r.identity.scheme_code}`} className="inline-flex items-center gap-2 font-medium hover:underline">
                    <FundDot colour={r.identity.colour} />
                    {r.identity.short_name}
                  </Link>
                ),
              },
              { key: "nav", header: "Latest NAV", align: "right", render: (r) => <span className="font-medium">{r.latest_nav_display}</span> },
              { key: "date", header: "NAV date", render: (r) => <span className="whitespace-nowrap text-ink-soft">{r.latest_date_display ?? "–"}</span> },
              {
                key: "c7",
                header: "7 days",
                align: "right",
                sortValue: (r) => (r.change_7 ? Number(r.change_7.pct) : null),
                render: (r) => (r.change_7 ? <ChangeValue display={r.change_7.pct_display} direction={r.change_7.direction} /> : <span className="text-ink-soft">–</span>),
              },
              {
                key: "c30",
                header: "30 days",
                align: "right",
                sortValue: (r) => (r.change_30 ? Number(r.change_30.pct) : null),
                render: (r) => (r.change_30 ? <ChangeValue display={r.change_30.pct_display} direction={r.change_30.direction} /> : <span className="text-ink-soft">–</span>),
              },
              { key: "vol", header: "Volatility", align: "right", render: (r) => r.volatility_display },
              { key: "dd", header: "Max drawdown", align: "right", render: (r) => r.max_drawdown_display },
              { key: "cross", header: `Days ${tDisplay}`, align: "right", sortValue: (r) => r.days_crossing, render: (r) => r.days_crossing },
            ]}
          />
        </div>
        <Disclaimer className="text-small text-ink-soft" />
        <DateRangeCaption range={data.date_range} />
      </section>
    </div>
  );
}
