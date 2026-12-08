"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { SnapshotFund } from "@/lib/snapshot";
import { prefersReducedMotion } from "@/lib/motion";
import { FundChip } from "@/components/ui/FundChip";
import { ThresholdSlider } from "@/components/ui/ThresholdControl";
import { ButtonLink } from "@/components/ui/Button";
import { ThresholdFieldPoster } from "@/components/three/ThresholdFieldPoster";
import { dayLabel, fieldDays, thresholdKey } from "@/components/three/thresholdLayout";

const ThresholdField = dynamic(() => import("@/components/three/ThresholdField"), { ssr: false });

const DEFAULT_CODE = 118989; // HDFC Mid Cap

/**
 * "Try the threshold" (spec 5.4). Counts, dates and the sentence come from the snapshot's
 * precomputed threshold_lookup; the browser never compares a change with the threshold.
 */
export function TryThreshold({ funds }: { funds: SnapshotFund[] }) {
  const [code, setCode] = useState(DEFAULT_CODE);
  const [threshold, setThreshold] = useState(1);
  const [selected, setSelected] = useState(-1);
  const [mode, setMode] = useState<{ three: boolean; reduced: boolean } | null>(null);

  useEffect(() => {
    const cores = navigator.hardwareConcurrency ?? 4;
    let webgl2 = false;
    try {
      webgl2 = !!document.createElement("canvas").getContext("webgl2");
    } catch {}
    const low = window.innerWidth < 768 && cores <= 4;
    const reduce3d = localStorage.getItem("navwatch-reduce-3d") === "1";
    setMode({ three: webgl2 && !low && !reduce3d, reduced: prefersReducedMotion() });
  }, []);

  const fund = funds.find((f) => f.scheme_code === code) ?? funds[0];
  const days = useMemo(() => fieldDays(fund.daily), [fund]);
  const result = fund.threshold_lookup[thresholdKey(threshold)];
  const crossedDates = useMemo(() => result?.dates ?? [], [result]);
  const sel = selected >= 0 ? days[selected] : null;

  const onKey = (e: KeyboardEvent) => {
    if (!days.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const d = e.key === "ArrowRight" ? 1 : -1;
      setSelected((s) => (s < 0 ? (d > 0 ? 0 : days.length - 1) : Math.min(days.length - 1, Math.max(0, s + d))));
    } else if (e.key === "Escape") setSelected(-1);
  };

  return (
    <section id="threshold" aria-labelledby="threshold-title" className="page-grid grid gap-10 py-16 lg:grid-cols-12 lg:gap-6 lg:py-32">
      <div className="flex flex-col gap-6 lg:col-span-4">
        <h2 id="threshold-title" className="text-section">
          Which days moved more than you&apos;d like?
        </h2>
        <div role="radiogroup" aria-label="Fund" className="flex flex-wrap gap-2">
          {funds.map((f) => (
            <FundChip
              key={f.scheme_code}
              as="button"
              role="radio"
              aria-checked={f.scheme_code === code}
              name={f.short_name}
              colour={f.colour}
              selected={f.scheme_code === code}
              onClick={() => {
                setCode(f.scheme_code);
                setSelected(-1);
              }}
            />
          ))}
        </div>
        <ThresholdSlider value={threshold} onChange={setThreshold} max={5} />
        <p aria-live="polite" className="min-h-14 text-[18px] leading-7 font-medium">
          {result?.sentence ?? "Not enough data for this fund yet."}
        </p>
        <ButtonLink href={`/app/fund/${code}#alerts`} variant="text" className="self-start">
          Set your own alerts in the dashboard
        </ButtonLink>
      </div>

      <div className="flex flex-col gap-2 lg:col-span-8">
        <div
          tabIndex={0}
          role="group"
          aria-label={`Daily changes for ${fund.short_name}. Use the left and right arrow keys to read each day.`}
          onKeyDown={onKey}
          className="relative h-[360px] rounded-2xl border border-rule bg-sheet lg:h-[460px]"
        >
          {mode?.three ? (
            <ThresholdField days={days} crossedDates={crossedDates} threshold={threshold} selected={selected} onSelect={setSelected} onThreshold={setThreshold} instant={mode.reduced} />
          ) : (
            <ThresholdFieldPoster days={days} crossedDates={crossedDates} threshold={threshold} selected={selected} onSelect={setSelected} />
          )}
        </div>
        <p aria-live="polite" className="min-h-5 text-small text-ink-soft">
          {sel ? dayLabel(sel) : mode?.three ? "Drag a dotted line's tag to change the threshold. Click a day to read it; double-click to reset the view." : "Click a day to read it."}
        </p>

        {/* The same days as text (spec 6.4). sr-only sits on a wrapper: a <table> can't shrink below its
            contents, so on the table itself it stayed ~500 px wide and made phones scroll sideways. */}
        <div className="sr-only">
        <table>
          <caption>
            Daily changes for {fund.short_name}, {fund.date_range}
          </caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">NAV</th>
              <th scope="col">Change from previous entry</th>
              <th scope="col">Crossed {thresholdKey(threshold)}%</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <td>{d.date_display}</td>
                <td>{d.nav_display}</td>
                <td>{d.pct_display}</td>
                <td>{crossedDates.includes(d.date) ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </section>
  );
}
