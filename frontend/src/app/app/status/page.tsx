"use client";

import { Clock, Cpu, Database } from "lucide-react";
import type { Run, RunFund } from "@/lib/api-types";
import { useStatus } from "@/lib/server";
import { Skeleton } from "@/components/ui/Skeleton";
import { LoadError, SnapshotLabel } from "@/components/app/bits";

/** Status marker per fund: added entries (ink), nothing new (soft), failed (loss). */
function FundStatus({ f }: { f: RunFund }) {
  const tone = f.status === "error" ? "text-loss" : f.status === "ok" ? "text-ink" : "text-ink-soft";
  const dot = f.status === "error" ? "bg-[var(--error)]" : f.status === "ok" ? "bg-[var(--success)]" : "bg-[var(--neutral)]";
  return (
    <li className="flex items-baseline gap-2 text-small">
      <span aria-hidden className={`inline-block size-2 shrink-0 translate-y-[-1px] rounded-full ${dot}`} />
      <span className="w-32 shrink-0 font-medium">{f.short_name}</span>
      <span className={tone}>{f.status_display}</span>
    </li>
  );
}

function RunEntry({ run }: { run: Run }) {
  const failed = run.failed > 0;
  return (
    <li className="group/run relative pb-8 pl-8 last:pb-0">
      {/* Timeline rail and marker */}
      <span aria-hidden className="absolute top-2 bottom-0 left-[7px] w-px bg-rule group-last/run:hidden" />
      <span
        aria-hidden
        className={`absolute top-1 left-0 size-[15px] rounded-full border-2 ${failed ? "border-loss bg-[color-mix(in_srgb,var(--loss)_15%,var(--sheet))]" : "border-ink bg-sheet"}`}
      />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-body font-bold">{run.run_at_display}</h3>
        <span className="text-small text-ink-soft">{run.run_type}</span>
        {failed && (
          <span className="rounded-md bg-[color-mix(in_srgb,var(--loss)_10%,transparent)] px-2 text-caption font-medium text-loss">
            {run.failed} of {run.funds.length} failed
          </span>
        )}
      </div>
      <ul className="mt-2 flex flex-col gap-1">
        {run.funds.map((f) => (
          <FundStatus key={f.scheme_code} f={f} />
        ))}
      </ul>
    </li>
  );
}

/** Status (spec 7.5): the last 14 scheduled runs from fetch_log, then the schedule and data source. */
export default function StatusPage() {
  const { data, source, isLoading, error } = useStatus();

  if (error && !data) return <div className="page-grid pt-10"><LoadError message={error.message} /></div>;
  if (isLoading || !data)
    return (
      <div className="page-grid flex flex-col gap-6 pt-10">
        <Skeleton rows={8} label="Loading recent runs" />
      </div>
    );

  return (
    <div className="page-grid flex max-w-[860px] flex-col gap-10 pt-6 lg:pt-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-page-title">Status</h1>
        <p className="text-body text-ink-soft">{data.freshness.line}</p>
        <SnapshotLabel source={source} />
      </header>

      <section aria-labelledby="runs-title" className="flex flex-col gap-5">
        <h2 id="runs-title" className="text-section">
          Recent runs
        </h2>
        {data.runs.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-rule p-6 text-body text-ink-soft">
            No runs recorded yet. The first scheduled run is tonight at 23:30 IST.
          </p>
        ) : (
          <ol className="flex flex-col">
            {data.runs.map((r) => (
              <RunEntry key={r.run_at} run={r} />
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Schedule and sources" className="flex flex-col gap-2 border-t border-rule pt-6 text-body">
        <p className="flex items-center gap-2">
          <Clock size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
          {data.next_runs}
        </p>
        <p className="flex items-center gap-2">
          <Cpu size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
          {data.ai_mode_display}
        </p>
        <p className="flex items-center gap-2">
          <Database size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
          {data.data_source}
        </p>
      </section>
    </div>
  );
}
