"use client";

import { Download, ExternalLink, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import type { Day } from "@/lib/api-types";
import { API_URL, SCHEME_CODES, thresholdParam } from "@/lib/api";
import { useFund } from "@/lib/server";
import { useIdentities } from "@/lib/identities";
import { NotFoundView } from "@/components/notfound/NotFoundView";
import { useSettings } from "@/lib/settings";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundDot } from "@/components/ui/FundChip";
import { LedgerTable } from "@/components/ui/LedgerTable";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Skeleton } from "@/components/ui/Skeleton";
import { DateRangeCaption } from "@/components/ui/Text";
import { buttonClass } from "@/components/ui/Button";
import { LoadError, SnapshotLabel } from "@/components/app/bits";
import { FundChart } from "@/components/app/FundChart";
import { RiskPanel } from "@/components/app/RiskPanel";
import { AlertsPanel } from "@/components/app/AlertsPanel";

const PERIODS = [
  { value: "1", label: "1D" },
  { value: "7", label: "7D" },
  { value: "14", label: "14D" },
  { value: "30", label: "30D" },
] as const;
type Period = (typeof PERIODS)[number]["value"];
const PERIOD_WORDS: Record<Period, string> = { "1": "since the previous entry", "7": "over 7 days", "14": "over 14 days", "30": "over 30 days" };

/** Fund page (spec 7.2). */
export default function FundPage() {
  const params = useParams<{ code: string }>();
  const code = Number(params.code);
  const known = SCHEME_CODES.includes(code as (typeof SCHEME_CODES)[number]);

  const { threshold } = useSettings();
  const { data, source, isLoading, isPlaceholder, error } = useFund(known ? code : SCHEME_CODES[0], thresholdParam(threshold));
  const [period, setPeriod] = useState<Period>("7");
  const { list } = useIdentities();
  if (!known) return <NotFoundView code={params.code} funds={list} />;

  if (error && !data) return <div className="page-grid pt-10"><LoadError message={error.message} /></div>;
  if (isLoading || !data)
    return (
      <div className="page-grid flex flex-col gap-6 pt-10">
        <Skeleton rows={6} label="Loading the fund" />
      </div>
    );

  const id = data.identity;
  const change = data.changes[period] ?? null;

  return (
    <div className="page-grid flex flex-col gap-12 pt-6 lg:pt-10">
      <div className="grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-12">
        <div className="card flex min-w-0 flex-col gap-8 p-4 sm:p-6">
          {/* Header */}
          <header className="flex flex-col gap-2">
            <h1 className="text-page-title inline-flex items-center gap-3">
              <FundDot colour={id.colour} size={12} />
              {id.short_name}
            </h1>
            <p className="text-small text-ink-soft">
              {id.official_name}, {id.scheme_code}
            </p>
            <a href={id.groww_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-start text-small font-medium underline underline-offset-[3px]">
              View on Groww
              <ExternalLink size={14} strokeWidth={1.5} aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <SnapshotLabel source={source} />
          </header>

          {/* Big figure and period */}
          {data.latest ? (
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="flex flex-col gap-1">
                <p className="text-figure tabular-nums">{data.latest.nav_display}</p>
                <p className="text-small text-ink-soft">{data.latest.date_display}</p>
              </div>
              <div className="flex flex-col items-start gap-3 sm:items-end">
                <p className="flex items-baseline gap-2 text-[18px] leading-7">
                  {change ? (
                    <>
                      <ChangeValue display={change.pct_display} direction={change.direction} animate iconSize={20} className="font-bold" />
                      <span className="text-ink-soft">{PERIOD_WORDS[period]}</span>
                    </>
                  ) : (
                    <span className="text-ink-soft">Not enough entries for this period yet.</span>
                  )}
                </p>
                <SegmentedControl label="Period" options={[...PERIODS]} value={period} onChange={setPeriod} />
                {change && (
                  <p className="text-caption text-ink-soft">
                    {change.start_nav_display} on {change.start_date_display} → {change.end_nav_display} on {change.end_date_display}
                    {change.partial ? " (fewer entries saved than the full period)" : ""}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-body text-ink-soft">{data.empty_message}</p>
          )}

          <FundChart series={data.series} colour={id.colour} dateRange={data.date_range} name={id.short_name} />
        </div>

        <aside className="card flex h-fit flex-col gap-6 p-5">
          <RiskPanel risk={data.risk} />
          <Link href={`/app/ask?fund=${code}`} className={buttonClass("secondary", "self-start")}>
            <MessageSquareText size={20} strokeWidth={1.5} aria-hidden />
            Ask about this fund
          </Link>
        </aside>
      </div>

      <AlertsPanel alerts={data.alerts} series={data.series} updating={isPlaceholder} />

      <section aria-labelledby="ledger-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="ledger-title" className="text-section">
            Ledger entries
          </h2>
          <a href={`${API_URL}/api/funds/${code}/csv`} download={data.csv_filename} className={buttonClass("secondary")}>
            <Download size={20} strokeWidth={1.5} aria-hidden />
            Download CSV
          </a>
        </div>
        <div className="card overflow-hidden">
          <LedgerTable<Day>
            caption={`Ledger entries for ${id.short_name}, newest first`}
            rows={data.ledger}
            rowKey={(d) => d.date}
            columns={[
              { key: "date", header: "Date", render: (d) => <span className="whitespace-nowrap">{d.date_display}</span> },
              { key: "nav", header: "NAV", align: "right", render: (d) => <span className="font-medium">{d.nav_display}</span> },
              { key: "prev", header: "Previous entry", align: "right", render: (d) => <span className="text-ink-soft">{d.prev_nav_display ?? "–"}</span> },
              { key: "chg", header: "Change", align: "right", render: (d) => (d.pct_display ? <ChangeValue display={d.pct_display} direction={d.direction} /> : <span className="text-ink-soft">–</span>) },
            ]}
          />
        </div>
        <DateRangeCaption range={data.date_range} />
      </section>
    </div>
  );
}
