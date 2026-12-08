"use client";

import { useState, type ReactNode } from "react";
import { snapshot } from "@/lib/snapshot";
import { Button, ButtonLink } from "@/components/ui/Button";
import { FundChip } from "@/components/ui/FundChip";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { NumberTicker } from "@/components/ui/NumberTicker";
import { LedgerTable } from "@/components/ui/LedgerTable";
import { AnswerCard, RefusalSlip } from "@/components/ui/AnswerCard";
import { StampMark, WordmarkStamp } from "@/components/ui/StampMark";
import { Sparkline } from "@/components/ui/Sparkline";
import { ThresholdSlider, ThresholdStepper } from "@/components/ui/ThresholdControl";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Tooltip, TooltipProvider } from "@/components/ui/Tooltip";
import { Banner } from "@/components/ui/Banner";
import { Skeleton } from "@/components/ui/Skeleton";
import { DateRangeCaption, Disclaimer } from "@/components/ui/Text";
import { LedgerRibbonsPoster } from "@/components/three/LedgerRibbonsPoster";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-rule py-10">
      <h2 className="text-section">
        <span className="mr-3 text-ink-soft">{id}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Gallery() {
  const funds = snapshot.funds;
  const [threshold, setThreshold] = useState(1);
  const [period, setPeriod] = useState<number>(30);
  const [tick, setTick] = useState(0);
  const navs = funds.map((f) => f.latest.nav_display);
  const [theme, setTheme] = useState<"day" | "night">("day");

  return (
    <TooltipProvider>
      <div data-theme={theme} className="min-h-screen bg-paper text-ink">
        <main className="page-grid py-12">
          <header className="flex flex-wrap items-center justify-between gap-4 pb-6">
            <div>
              <p className="text-caption text-ink-soft">Development only</p>
              <h1 className="text-page-title">Components</h1>
            </div>
            <SegmentedControl
              label="Theme"
              options={[
                { value: "day", label: "Day ledger" },
                { value: "night", label: "Night ledger" },
              ]}
              value={theme}
              onChange={setTheme}
            />
          </header>

          <Section id="9.1" title="Button">
            <div className="flex flex-wrap items-center gap-4">
              <Button>Open the dashboard</Button>
              <Button variant="secondary">Download CSV</Button>
              <ButtonLink href="/methodology" variant="text">
                See how the numbers are worked out
              </ButtonLink>
            </div>
          </Section>

          <Section id="9.2" title="Fund chip">
            <div className="flex flex-wrap gap-2">
              {funds.map((f, i) => (
                <FundChip key={f.scheme_code} name={f.short_name} colour={f.colour} selected={i === 2} />
              ))}
            </div>
          </Section>

          <Section id="9.3" title="Change value">
            <div className="flex flex-wrap gap-6 text-body">
              {funds.map((f) => (
                <ChangeValue key={f.scheme_code} display={f.change_30?.pct_display} direction={f.change_30?.direction ?? "flat"} />
              ))}
              <ChangeValue display="0.00%" direction="flat" />
            </div>
          </Section>

          <Section id="9.4" title="Number ticker">
            <div className="flex items-center gap-4">
              <NumberTicker value={navs[tick % navs.length]} className="text-figure" />
              <Button variant="secondary" onClick={() => setTick((t) => t + 1)}>
                Next value
              </Button>
            </div>
          </Section>

          <Section id="9.5" title="Ledger table">
            <LedgerTable
              caption="Latest NAVs"
              rows={funds}
              rowKey={(f) => f.scheme_code}
              columns={[
                { key: "fund", header: "Fund", render: (f) => <FundChip name={f.short_name} colour={f.colour} /> },
                { key: "date", header: "NAV date", render: (f) => f.latest.date_display },
                { key: "nav", header: "NAV", align: "right", render: (f) => f.latest.nav_display },
                {
                  key: "c30",
                  header: "Over 30 days",
                  align: "right",
                  sortValue: (f) => (f.change_30 ? Number(f.change_30.pct) : null),
                  render: (f) => <ChangeValue display={f.change_30?.pct_display} direction={f.change_30?.direction ?? "flat"} />,
                },
              ]}
            />
            <DateRangeCaption range={funds[0].date_range} />
          </Section>

          <Section id="9.6" title="Answer card">
            {snapshot.examples[0] && <AnswerCard answer={snapshot.examples[0]} calculationOpen />}
          </Section>

          <Section id="9.7" title="Refusal slip">
            {snapshot.refusals[0] && (
              <RefusalSlip
                question={snapshot.refusals[0].question}
                message={snapshot.refusals[0].blocks.map((b) => b.sentence).join(" ")}
                suggested={snapshot.refusals[0].suggested_question}
                onSuggest={() => {}}
              />
            )}
          </Section>

          <Section id="9.8" title="Stamp mark">
            <div className="flex items-center gap-8">
              <StampMark label="Not answered" />
              <StampMark label="Tonight's entry" />
              <span className="inline-flex items-center gap-1.5 text-[20px] font-extrabold">
                NAVWatch <WordmarkStamp />
              </span>
            </div>
          </Section>

          <Section id="9.9" title="Sparkline">
            <div className="flex flex-wrap gap-6">
              {funds.map((f) => (
                <Sparkline
                  key={f.scheme_code}
                  points={f.daily}
                  colour={f.colour}
                  label={`${f.short_name}: ${f.change_30?.pct_display ?? "no data"} over 30 days`}
                />
              ))}
            </div>
          </Section>

          <Section id="9.10" title="Threshold control">
            <div className="grid max-w-md gap-6">
              <ThresholdSlider value={threshold} onChange={setThreshold} max={5} />
              <ThresholdStepper value={threshold} onChange={setThreshold} />
            </div>
          </Section>

          <Section id="9.11" title="Segmented control">
            <SegmentedControl
              label="Period"
              options={[
                { value: 7, label: "7 days" },
                { value: 14, label: "14 days" },
                { value: 30, label: "30 days" },
              ]}
              value={period}
              onChange={setPeriod}
            />
          </Section>

          <Section id="9.12" title="Tooltip">
            <Tooltip content="Volatility: how much the daily changes vary, as a sample standard deviation.">
              <Button variant="secondary">Hover or focus me</Button>
            </Tooltip>
          </Section>

          <Section id="9.13" title="Banner">
            <div className="flex flex-col gap-3">
              <Banner>Waking the server. Showing tonight&apos;s saved figures until it answers.</Banner>
              <Banner tone="warning">The latest NAVs are from 28 Nov 2026, more than 4 days ago.</Banner>
            </div>
          </Section>

          <Section id="9.14" title="Skeleton">
            <Skeleton rows={3} />
          </Section>

          <Section id="9.15–16" title="Date range caption and disclaimer">
            <DateRangeCaption range={funds[0].date_range} />
            <Disclaimer />
          </Section>

          <Section id="6.4" title="Scene A poster">
            <div className="h-[360px] rounded-[10px] border border-rule">
              <LedgerRibbonsPoster funds={funds} />
            </div>
          </Section>
        </main>
      </div>
    </TooltipProvider>
  );
}
