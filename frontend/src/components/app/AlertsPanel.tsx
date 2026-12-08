"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { Alerts, Day } from "@/lib/api-types";
import { useSettings } from "@/lib/settings";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ThresholdSlider } from "@/components/ui/ThresholdControl";
import { DateRangeCaption } from "@/components/ui/Text";
import { ThresholdFieldPoster } from "@/components/three/ThresholdFieldPoster";
import { dayLabel, fieldDays } from "@/components/three/thresholdLayout";

const ThresholdField = dynamic(() => import("@/components/three/ThresholdField"), { ssr: false });

/**
 * Alerts panel (spec 7.2): shared threshold slider, the backend's result sentence, and a switch
 * between the crossing-days table (default) and Scene B. Crossing days come from the API.
 */
export function AlertsPanel({ alerts, series, updating }: { alerts: Alerts; series: Day[]; updating: boolean }) {
  const { threshold, setThreshold, reduce3d } = useSettings();
  const [view, setView] = useState<"table" | "field">("table");
  const [selected, setSelected] = useState(-1);
  const [webgl, setWebgl] = useState(false);
  useEffect(() => {
    try {
      setWebgl(!!document.createElement("canvas").getContext("webgl2"));
    } catch {}
  }, []);

  const days = useMemo(() => fieldDays(series), [series]);
  const crossedDates = useMemo(() => alerts.days.map((d) => d.date), [alerts.days]);
  const sel = selected >= 0 ? days[selected] : null;
  const use3d = webgl && !reduce3d;

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const d = e.key === "ArrowRight" ? 1 : -1;
    setSelected((s) => (s < 0 ? (d > 0 ? 0 : days.length - 1) : Math.min(days.length - 1, Math.max(0, s + d))));
  };

  return (
    <section id="alerts" aria-labelledby="alerts-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="alerts-title" className="text-section">
          Alerts
        </h2>
        <SegmentedControl
          label="Alerts view"
          options={[
            { value: "table", label: "Table" },
            { value: "field", label: "3D field" },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <div className="grid gap-6 md:grid-cols-2 md:items-end">
        <ThresholdSlider value={threshold} onChange={setThreshold} />
        <p aria-live="polite" className={`text-[18px] leading-7 font-medium transition-opacity ${updating ? "opacity-60" : ""}`}>
          {alerts.sentence}
          {alerts.date_range ? `, ${alerts.date_range}.` : "."}
        </p>
      </div>

      {view === "table" ? (
        alerts.days.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-rule p-6 text-body text-ink-soft">{alerts.empty_message}</p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full border-collapse text-small">
              <caption className="sr-only">Days that moved {alerts.threshold_display} or more</caption>
              <thead>
                <tr className="border-b border-rule">
                  <th scope="col" className="h-10 px-3 text-left font-medium text-ink-soft">Date</th>
                  <th scope="col" className="px-3 text-right font-medium text-ink-soft">NAV</th>
                  <th scope="col" className="px-3 text-right font-medium text-ink-soft">Previous entry</th>
                  <th scope="col" className="px-3 text-right font-medium text-ink-soft">Change</th>
                </tr>
              </thead>
              <tbody>
                {alerts.days.map((d) => (
                  <tr key={d.date} className="h-12 border-b border-rule last:border-b-0">
                    <td className="px-3 whitespace-nowrap">{d.date_display}</td>
                    <td className="px-3 text-right tabular-nums">{d.nav_display}</td>
                    <td className="px-3 text-right text-ink-soft tabular-nums">{d.prev_nav_display ?? "–"}</td>
                    <td className="px-3 text-right">
                      <ChangeValue display={d.pct_display} direction={d.direction} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-2">
          <div
            tabIndex={0}
            role="group"
            aria-label="Daily changes. Use the left and right arrow keys to read each day."
            onKeyDown={onKey}
            className="relative h-[340px] rounded-2xl border border-rule bg-sheet lg:h-[400px]"
          >
            {use3d ? (
              <ThresholdField days={days} crossedDates={crossedDates} threshold={threshold} selected={selected} onSelect={setSelected} onThreshold={setThreshold} max={10} />
            ) : (
              <ThresholdFieldPoster days={days} crossedDates={crossedDates} threshold={threshold} selected={selected} onSelect={setSelected} />
            )}
          </div>
          <p aria-live="polite" className="min-h-5 text-small text-ink-soft">
            {sel ? dayLabel(sel) : "Click a day, or focus the field and use the arrow keys."}
          </p>
        </div>
      )}
      <DateRangeCaption range={alerts.date_range} />
    </section>
  );
}
