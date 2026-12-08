"use client";

import { ExternalLink } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { AskResponse } from "@/lib/api-types";
import type { Snapshot } from "@/lib/snapshot";
import { useLiveSnapshot } from "@/lib/useLiveSnapshot";
import { FundDot } from "@/components/ui/FundChip";
import { DISCLAIMER } from "@/components/ui/Text";
import { Tex } from "@/components/ui/Tex";
import type { FormulaKey } from "./formulas";

const SECTIONS = [
  { id: "data", title: "Where the data comes from" },
  { id: "updates", title: "When it updates" },
  { id: "changes", title: "How changes are calculated" },
  { id: "alerts", title: "Alerts" },
  { id: "risk", title: "Past risk figures" },
  { id: "questions", title: "How questions are understood" },
  { id: "wont", title: "What NAVWatch won't do" },
  { id: "disclaimer", title: "Disclaimer" },
];

function Formula({ html, tex }: { html?: string; tex?: string }) {
  return <Tex src={tex ?? ""} html={html} className="my-4 rounded-[3px] bg-sheet px-4 py-3" />;
}

/** A worked example built only from the backend's calculation lines (no arithmetic here). */
function Worked({ title, example, maxLines, rows = 0 }: { title: string; example: AskResponse | undefined; maxLines?: number; rows?: number }) {
  const c = example?.calculation[0];
  if (!c) return null;
  const lines = maxLines ? c.entries.slice(0, maxLines) : c.entries;
  return (
    <figure className="my-5 flex flex-col gap-2 border-l-2 border-stamp pl-4">
      <figcaption className="text-small font-bold">{title}</figcaption>
      <ul className="flex flex-col gap-1 text-small tabular-nums">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {c.formula_latex && <Formula tex={c.formula_latex} />}
      {rows > 0 && c.rows && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-small">
            <caption className="pb-1 text-left text-caption text-ink-soft">{c.rows.title} (first {Math.min(rows, c.rows.rows.length)} of {c.rows.rows.length})</caption>
            <thead>
              <tr className="border-b border-ink">
                {c.rows.columns.map((h, k) => (
                  <th key={h} scope="col" className={`h-8 px-2 font-medium text-ink-soft ${k === 0 ? "text-left" : "text-right"}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.rows.rows.slice(0, rows).map((r, k) => (
                <tr key={k} className="h-9 border-b border-rule">
                  {r.map((cell, m) => (
                    <td key={m} className={`px-2 tabular-nums ${m === 0 ? "text-left whitespace-nowrap" : "text-right"}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {example?.blocks[0]?.date_range && <p className="text-caption text-ink-soft">Date range: {example.blocks[0].date_range}</p>}
    </figure>
  );
}

function Section({ id, n, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-rule pt-8">
      <h2 id={`${id}-h`} className="text-section">
        <span className="mr-2 text-ink-soft tabular-nums">{n}.</span>
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-4 text-body [&_p]:max-w-[68ch]">{children}</div>
    </section>
  );
}

/** Sticky table of contents that highlights the section being read. */
function Toc() {
  const [active, setActive] = useState(SECTIONS[0].id);
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return (
    <nav aria-label="On this page" className="sticky top-24 hidden lg:block">
      <p className="mb-3 text-caption font-bold tracking-wide text-ink-soft uppercase">On this page</p>
      <ol className="flex flex-col border-l border-rule">
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? "location" : undefined}
              className={`-ml-px block border-l-2 py-1.5 pl-4 text-small transition-colors duration-[120ms] ${active === s.id ? "border-stamp font-medium text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
            >
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

const GUARDRAILS: { code: string; rule: string; how: string; refusal?: string }[] = [
  { code: "G1", rule: "Every change is calculated in code.", how: "NAVs are read by exact fund-and-date filters and calculated with exact decimals; answers are built from fixed sentence templates. No AI ever produces a number." },
  { code: "G2", rule: "Every figure shows its date range.", how: "An answer with a NAV or percentage and no date range is rejected before it is shown." },
  { code: "G3", rule: "It never predicts.", how: "Questions about the future are refused by word rules before anything else runs. There is no forecasting, trend-line or moving-average code.", refusal: "prediction" },
  { code: "G4", rule: "Every answer carries the disclaimer.", how: `“${DISCLAIMER}” is added to every reply, refusals included, and to every page.` },
  { code: "G5", rule: "It declines questions it can't answer.", how: "A question that isn't close in meaning to any question NAVWatch can answer gets a polite refusal.", refusal: "off_topic" },
  { code: "G6", rule: "It gives no advice and never ranks funds.", how: "Buy, sell and hold questions are refused by word rules. Comparisons always list the funds in the same fixed order.", refusal: "advice" },
  { code: "G7", rule: "Every number can be explained.", how: "Each numeric answer has a “Show calculation” section with the entries used, the formula with real values and the day-by-day table." },
];

export function Methodology({ initial, formulas }: { initial: Snapshot; formulas: Record<FormulaKey, string> }) {
  const s = useLiveSnapshot(initial);
  const ex = (t: string) => s.examples.find((e) => e.question_type === t);
  const refusal = (t: string) => s.refusals.find((r) => r.refusal_type === t);

  return (
    <div className="page-grid grid gap-12 pt-10 pb-24 lg:grid-cols-[220px_minmax(0,1fr)] lg:pt-16">
      <aside>
        <Toc />
      </aside>
      <article className="flex min-w-0 flex-col gap-10">
        <header className="flex flex-col gap-3">
          <h1 className="text-page-title">How the numbers are worked out</h1>
          <p className="max-w-[68ch] text-lead text-ink-soft">
            Every figure in NAVWatch comes from NAVs that fund houses have already published. This page explains where they come from and how each number is made,
            with worked examples from the latest saved NAVs ({s.freshness.as_of_display ?? "–"}).
          </p>
        </header>

        <Section id="data" n={1} title="Where the data comes from">
          <p>
            Every evening, AMFI (the Association of Mutual Funds in India) publishes the NAV of each scheme after the fund house reports it. NAVWatch reads those
            figures from MFapi.in, a free service that mirrors AMFI&apos;s data, for five HDFC schemes (Direct Plan, Growth):
          </p>
          <ul className="flex flex-col border-t border-rule">
            {s.funds.map((f) => (
              <li key={f.scheme_code} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule py-2.5 text-small">
                <FundDot colour={f.colour} />
                <span className="font-medium">{f.short_name}</span>
                <span className="text-ink-soft tabular-nums">scheme {f.scheme_code}</span>
                <a href={f.groww_url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 underline underline-offset-[3px]">
                  Groww
                  <ExternalLink size={14} strokeWidth={1.5} aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
          <p>
            There is no NAV on weekends or market holidays, because no trading happens. Those days are simply absent from the ledger: a “daily” change always
            compares an entry with the entry saved before it, which may be several calendar days earlier.
          </p>
        </Section>

        <Section id="updates" n={2} title="When it updates">
          <p>
            The update job runs at <strong>23:30 IST</strong>, after AMFI has published the day&apos;s NAVs, and again at <strong>09:00 IST</strong> as a
            catch-up for anything published late.
          </p>
          <p>
            Each run fetches all five funds and saves every NAV dated after the last saved entry, so a run that was missed or failed is filled in by the next one.
            Dates already in the ledger are never saved twice. Every run, including failures, is recorded on the Status page.
          </p>
          <p>
            Each new NAV goes through five steps: it is <strong>loaded</strong> from MFapi.in, <strong>cleaned</strong> (valid date, a positive number, no
            duplicates), turned into a short entry (a <strong>chunk</strong>) such as “HDFC Mid Cap NAV on 04 Dec 2026 was ₹231.5950”, given an{" "}
            <strong>embedding</strong> (a list of numbers that captures what the entry means) and <strong>stored</strong> in a vector database.
          </p>
          <p>
            A vector database finds entries that are similar, but NAVs must be exact. So every entry also keeps its NAV as exact text, and every calculation
            reads the entries it needs by fund and date – never by similarity. Similarity is used only to understand questions and to find explanations.
          </p>
        </Section>

        <Section id="changes" n={3} title="How changes are calculated">
          <p>
            A period change runs from a start entry to the latest entry. For a period of <em>N</em> days, the start entry is the latest saved entry on or before the
            latest NAV date minus <em>N</em> days.
          </p>
          <Formula html={formulas.period} />
          <Worked title="Worked example" example={ex("change")} />
          <p>A daily change compares each entry with the entry saved just before it:</p>
          <Formula html={formulas.daily} />
          <p>
            All arithmetic uses exact decimals on the NAVs as published. Results are rounded only for display: NAVs to 4 decimal places, percentages to 2. The
            comparison chart rescales each fund to 100 on the first date of the window, so funds with very different NAVs share one scale:
          </p>
          <Formula html={formulas.indexed} />
        </Section>

        <Section id="alerts" n={4} title="Alerts">
          <p>
            A day is flagged when its daily change, up or down, reaches the alert threshold you choose (from 0.1% to 10%). The window is the 30 days ending on the
            latest NAV date.
          </p>
          <Formula html={formulas.alert} />
          <p>
            The comparison uses the unrounded daily change. A change of 0.996% is shown as +1.00% but does not cross a 1% threshold, because it is less than 1%.
            Rounding first would flag days that didn&apos;t actually move that far.
          </p>
          <Worked title="Worked example" example={ex("threshold")} rows={4} />
        </Section>

        <Section id="risk" n={5} title="Past risk figures">
          <p>
            These describe how a fund moved over the past 30 days, using the daily changes <em>d</em> in that window. They describe the past only and say nothing
            about what happens next.
          </p>
          <h3 className="text-body font-bold">Volatility</h3>
          <p>How much the daily changes typically differed from their average. A higher figure means bumpier days.</p>
          <Formula html={formulas.volatility} />
          <h3 className="text-body font-bold">Max drawdown</h3>
          <p>The largest fall from a high point to a later low point within the window.</p>
          <Formula html={formulas.drawdown} />
          <h3 className="text-body font-bold">Best and worst day</h3>
          <p>The largest and smallest daily change in the window, with their dates.</p>
          <Formula html={formulas.bestworst} />
          <Worked title="Worked example" example={ex("risk")} />
        </Section>

        <Section id="questions" n={6} title="How questions are understood">
          <p>
            First, word rules catch empty questions and anything about the future or about buying and selling, and refuse them. These checks run before
            anything else.
          </p>
          <p>
            Then the question is turned into an embedding and compared with example questions of each kind: latest NAV, change over a period, days over a
            threshold, past risk, a comparison, or an explanation. The closest kind wins. A question that isn&apos;t close to any of them is politely declined.
          </p>
          <p>
            The fund comes from its name in the question (“mid cap”, “defence”, “debt”), from “all funds”, or from the fund you have selected. The period
            (“this week”, “last 10 days”, up to 30) and any threshold (“2%”) are read from the words of the question.
          </p>
          <p>
            Explanation questions such as “What is NAV?” are answered with the closest paragraph from NAVWatch&apos;s own notes, with its source. Every other
            answer is written by the same code and fixed templates from exact calculations – the embedding model only helps decide what was asked and never
            sees or produces a number.
          </p>
        </Section>

        <Section id="wont" n={7} title="What NAVWatch won't do">
          <ol className="flex flex-col border-t border-ink">
            {GUARDRAILS.map((g) => {
              const r = g.refusal ? refusal(g.refusal) : undefined;
              return (
                <li key={g.code} className="grid gap-x-4 gap-y-1 border-b border-rule py-4 sm:grid-cols-[48px_minmax(0,1fr)]">
                  <span className="text-small font-bold text-ink-soft tabular-nums">{g.code}</span>
                  <div className="flex flex-col gap-1">
                    <p className="font-bold">{g.rule}</p>
                    <p className="text-small text-ink-soft">{g.how}</p>
                    {r && (
                      <p className="mt-1 rounded-[3px] border border-dashed border-rule bg-paper px-3 py-2 text-small">
                        <span className="text-ink-soft">“{r.question}” → </span>
                        {r.blocks[0]?.sentence}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Section>

        <Section id="disclaimer" n={8} title="Disclaimer">
          <p className="text-lead font-medium">{DISCLAIMER}</p>
          <p className="text-lead font-medium">NAVWatch is not investment advice.</p>
        </Section>
      </article>
    </div>
  );
}
