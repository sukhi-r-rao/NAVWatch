"use client";

import { AlertTriangle, CalendarCheck, Check, ChevronDown, CircleCheck, Clock, CloudDownload, Cpu, Database, Layers, Minus, Plus, Save, Scissors, X, Brush, type LucideIcon } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import type { Run, RunFund } from "@/lib/api-types";
import { useIdentities } from "@/lib/identities";
import { useStatus } from "@/lib/server";
import { FundDot } from "@/components/ui/FundChip";
import { Skeleton } from "@/components/ui/Skeleton";
import { LoadError, SnapshotLabel } from "@/components/app/bits";

/* Every outcome has its own icon and word as well as a colour. */
const OUTCOME = {
  ok: { label: "New entry saved", icon: Plus, cell: "bg-[var(--success)] text-[#14210f] border-transparent" },
  no_new_data: { label: "Checked, nothing new", icon: Minus, cell: "bg-surface text-ink-soft border-rule" },
  error: { label: "Failed", icon: X, cell: "bg-[var(--error)] text-[#2a0d0d] border-transparent" },
} as const;
const outcome = (s: string) => OUTCOME[s as keyof typeof OUTCOME] ?? OUTCOME.error;

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/* ---------------------------------------------------------------- next run */

const RUNS_IST = [
  { at: 9 * 60, label: "09:00", name: "Catch-up run" },
  { at: 23 * 60 + 30, label: "23:30", name: "Main run" },
];

/** Minutes past midnight in India (UTC+5:30), refreshed every 30 s. Null until mounted. */
function useIstMinutes() {
  const [m, setM] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setM((Math.floor(Date.now() / 60000) + 330) % 1440);
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  return m;
}

/** A 24-hour line with the two scheduled runs and "now". */
function DayClock() {
  const now = useIstMinutes();
  const next = now === null ? null : (RUNS_IST.find((r) => r.at > now) ?? RUNS_IST[0]);
  const wait = now === null || !next ? null : (next.at - now + 1440) % 1440;
  return (
    <section aria-labelledby="next-title" className="card rise flex flex-col gap-5 p-5" style={delay(120)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="next-title" className="text-[18px] font-semibold">
          Next run
        </h2>
        <p className="text-small text-ink-soft tabular-nums">
          {next && wait !== null ? (
            <>
              {next.name} at {next.label} IST, in <strong className="text-ink">{wait >= 60 ? `${Math.floor(wait / 60)} h ` : ""}{wait % 60} min</strong>
            </>
          ) : (
            "Runs at 09:00 and 23:30 IST"
          )}
        </p>
      </div>
      <div className="relative h-16" aria-hidden>
        <div className="absolute inset-x-0 top-5 h-1.5 rounded-full bg-surface" />
        {now !== null && <div className="absolute top-5 left-0 h-1.5 rounded-full bg-accent transition-[width] duration-700" style={{ width: `${(now / 1440) * 100}%` }} />}
        {RUNS_IST.map((r) => (
          <div key={r.label} className="absolute top-3 flex -translate-x-1/2 flex-col items-center gap-1.5" style={{ left: `${(r.at / 1440) * 100}%` }}>
            <span className="size-5.5 rounded-full border-4 border-sheet bg-ink" />
            <span className="text-caption text-ink-soft tabular-nums">{r.label}</span>
          </div>
        ))}
        {now !== null && (
          <div className="absolute top-0 -translate-x-1/2" style={{ left: `${(now / 1440) * 100}%` }}>
            <span className="rounded-md bg-ink px-1.5 py-0.5 text-caption text-paper">now</span>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- summary */

function Tile({ icon: Icon, label, value, note, i }: { icon: LucideIcon; label: string; value: string; note: string; i: number }) {
  return (
    <li className="card rise flex flex-col gap-1 p-4" style={delay(i * 60)}>
      <span className="flex items-center gap-2 text-caption text-ink-soft">
        <Icon size={15} strokeWidth={1.75} aria-hidden className="text-stamp" />
        {label}
      </span>
      <span className="text-[20px] leading-7 font-semibold tabular-nums">{value}</span>
      <span className="text-caption text-ink-soft">{note}</span>
    </li>
  );
}

/* ---------------------------------------------------------------- fund by run grid */

function History({ runs }: { runs: Run[] }) {
  const ordered = [...runs].reverse(); // oldest on the left
  const funds = runs[0]?.funds ?? [];
  const { byCode } = useIdentities();
  const [picked, setPicked] = useState<{ run: Run; fund: RunFund } | null>(null);
  return (
    <section aria-labelledby="history-title" className="card rise flex flex-col gap-4 p-5" style={delay(180)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="history-title" className="text-[18px] font-semibold">
          Fund by fund, last {ordered.length} runs
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-soft">
          {Object.values(OUTCOME).map((o) => (
            <li key={o.label} className="flex items-center gap-1.5">
              <span className={`flex size-4 items-center justify-center rounded border ${o.cell}`}>
                <o.icon size={11} strokeWidth={3} aria-hidden />
              </span>
              {o.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-x-auto pb-1">
        <table className="w-full border-separate border-spacing-x-1 border-spacing-y-1.5">
          <caption className="sr-only">Outcome of each recent run for each fund, oldest on the left</caption>
          <tbody>
            {funds.map((f) => (
              <tr key={f.scheme_code}>
                <th scope="row" className="sticky left-0 z-10 w-px bg-sheet pr-4 text-left text-small font-medium whitespace-nowrap">
                  <span className="flex items-center gap-2">
                    <FundDot colour={byCode.get(f.scheme_code)?.colour ?? "var(--neutral)"} />
                    {f.short_name}
                  </span>
                </th>
                {ordered.map((run) => {
                  const cell = run.funds.find((x) => x.scheme_code === f.scheme_code);
                  if (!cell) return <td key={run.run_at} />;
                  const o = outcome(cell.status);
                  const on = picked?.run.run_at === run.run_at && picked.fund.scheme_code === f.scheme_code;
                  const text = `${f.short_name}, ${run.run_at_display}: ${cell.status_display}`;
                  return (
                    <td key={run.run_at}>
                      <button
                        type="button"
                        aria-label={text}
                        title={text}
                        aria-pressed={on}
                        onClick={() => setPicked({ run, fund: cell })}
                        onMouseEnter={() => setPicked({ run, fund: cell })}
                        onFocus={() => setPicked({ run, fund: cell })}
                        className={`flex h-9 w-full min-w-8 cursor-pointer items-center justify-center rounded-lg border transition-transform duration-150 hover:-translate-y-0.5 ${o.cell} ${on ? "ring-2 ring-ink" : ""}`}
                      >
                        <o.icon size={14} strokeWidth={2.5} aria-hidden />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p aria-hidden className="-mt-3 flex justify-between text-caption text-ink-soft">
        <span>Oldest</span>
        <span>Newest</span>
      </p>
      <p aria-live="polite" className="min-h-5 text-small text-ink-soft">
        {picked ? `${picked.fund.short_name}, ${picked.run.run_at_display} (${picked.run.run_type}): ${picked.fund.status_display}` : "Hover or select a square to read that run."}
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- run log */

function RunRow({ run, open }: { run: Run; open: boolean }) {
  const added = run.funds.filter((f) => f.status === "ok").length;
  const failed = run.failed;
  const Icon = failed ? AlertTriangle : CircleCheck;
  return (
    <li className="border-t border-rule">
      <details open={open} className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-2 transition-colors hover:bg-surface">
          <Icon size={18} strokeWidth={1.75} aria-hidden className={failed ? "text-loss" : "text-gain"} />
          <span className="min-w-0 flex-1">
            <span className="block text-small font-semibold tabular-nums">{run.run_at_display}</span>
            <span className="block text-caption text-ink-soft">{run.run_type}</span>
          </span>
          <span className={`rounded-full border px-2.5 py-0.5 text-caption whitespace-nowrap ${failed ? "border-loss text-loss" : "border-rule text-ink-soft"}`}>
            {failed ? `${failed} failed` : added ? `${added} of ${run.funds.length} updated` : "Nothing new"}
          </span>
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden className="text-ink-soft transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <ul className="grid gap-2 px-5 pt-1 pb-4 sm:grid-cols-2 lg:grid-cols-3">
          {run.funds.map((f) => {
            const o = outcome(f.status);
            return (
              <li key={f.scheme_code} className="flex items-center gap-2.5 rounded-xl border border-rule bg-paper px-3 py-2">
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-md border ${o.cell}`}>
                  <o.icon size={13} strokeWidth={2.5} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-small font-medium">{f.short_name}</span>
                  <span className={`block text-caption ${f.status === "error" ? "text-loss" : "text-ink-soft"}`}>{f.status_display}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </details>
    </li>
  );
}

/* ---------------------------------------------------------------- pipeline */

const STEPS: { icon: LucideIcon; name: string; text: string }[] = [
  { icon: CloudDownload, name: "Load", text: "NAVs fetched from MFapi.in" },
  { icon: Brush, name: "Clean", text: "Bad and duplicate rows dropped" },
  { icon: Scissors, name: "Chunk", text: "One exact entry per day" },
  { icon: Cpu, name: "Embed", text: "Indexed so questions find it" },
  { icon: Layers, name: "Store", text: "Saved in the vector database" },
];

/** Status (spec 7.5): health at a glance, the next run, run history from the run log, and the sources. */
export default function StatusPage() {
  const { data, source, isLoading, error } = useStatus();
  const [all, setAll] = useState(false);

  if (error && !data) return <div className="page-grid pt-10"><LoadError message={error.message} /></div>;
  if (isLoading || !data)
    return (
      <div className="page-grid flex flex-col gap-6 pt-10">
        <Skeleton rows={8} label="Loading recent runs" />
      </div>
    );

  const latest = data.runs[0];
  const stale = data.freshness.stale;
  const failing = (latest?.failed ?? 0) > 0;
  const health = stale
    ? { title: "The data may be out of date", tone: "bg-[var(--retry)]", Icon: AlertTriangle }
    : failing
      ? { title: "The last run had failures", tone: "bg-[var(--error)]", Icon: AlertTriangle }
      : { title: "Everything is up to date", tone: "bg-[var(--success)]", Icon: Check };

  return (
    <div className="page-grid flex flex-col gap-5 pt-6 lg:pt-8">
      <header className="obsidian card rise flex flex-col items-start gap-4 overflow-hidden p-6 sm:flex-row sm:items-center lg:p-8">
        <span className={`flex size-14 shrink-0 items-center justify-center rounded-2xl text-[#1b1a18] ${health.tone}`}>
          <health.Icon size={28} strokeWidth={2.25} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-label text-stamp">Status</p>
          <h1 className="text-page-title">{health.title}</h1>
          <p className="text-small text-ink-soft">{data.next_runs}</p>
          <SnapshotLabel source={source} />
        </div>
      </header>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile i={1} icon={CalendarCheck} label="Latest NAV date" value={data.freshness.as_of_display ?? "–"} note="Published by AMFI" />
        <Tile i={2} icon={Save} label="Saved at" value={data.freshness.saved_time_display ? `${data.freshness.saved_time_display} IST` : "–"} note={data.freshness.saved_display ?? "Not saved yet"} />
        <Tile i={3} icon={Clock} label="Last run" value={latest?.run_type ?? "–"} note={latest?.run_at_display ?? "No runs yet"} />
        <Tile i={4} icon={Database} label="Failed in the last run" value={latest ? `${latest.failed} of ${latest.funds.length}` : "–"} note="Funds that could not be fetched" />
      </ul>

      <DayClock />

      {data.runs.length === 0 ? (
        <p className="card p-6 text-body text-ink-soft">No runs recorded yet. The first scheduled run is tonight at 23:30 IST.</p>
      ) : (
        <>
          <History runs={data.runs} />
          <section aria-labelledby="runs-title" className="card rise overflow-hidden" style={delay(240)}>
            <h2 id="runs-title" className="px-5 pt-5 pb-3 text-[18px] font-semibold">
              Run log
            </h2>
            <ol>
              {(all ? data.runs : data.runs.slice(0, 5)).map((r, i) => (
                <RunRow key={r.run_at} run={r} open={i === 0} />
              ))}
            </ol>
            {data.runs.length > 5 && (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setAll(!all)}
                className="min-h-11 w-full cursor-pointer border-t border-rule text-small font-medium text-stamp transition-colors hover:bg-surface"
              >
                {all ? "Show fewer" : `Show all ${data.runs.length} runs`}
              </button>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="pipeline-title" className="card flex flex-col gap-4 p-5">
        <h2 id="pipeline-title" className="text-[18px] font-semibold">
          What each run does
        </h2>
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.name} className="card-hover flex flex-col gap-2 rounded-xl border border-rule bg-paper p-4">
              <span className="flex items-center justify-between">
                <s.icon size={18} strokeWidth={1.75} aria-hidden className="text-stamp" />
                <span className="text-label text-ink-soft">{i + 1}</span>
              </span>
              <span className="text-small font-semibold">{s.name}</span>
              <span className="text-caption text-ink-soft">{s.text}</span>
            </li>
          ))}
        </ol>
        <p className="flex flex-col gap-1 border-t border-rule pt-4 text-caption text-ink-soft">
          <span>{data.data_source}</span>
          <span>{data.ai_mode_display}</span>
        </p>
      </section>
    </div>
  );
}
