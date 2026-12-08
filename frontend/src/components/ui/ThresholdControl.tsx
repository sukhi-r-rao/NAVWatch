"use client";

import * as Slider from "@radix-ui/react-slider";
import { Minus, Plus } from "lucide-react";

/** Formats a threshold for the label, e.g. 1 → "±1.0%". Formatting only, no maths on NAVs. */
export const thresholdLabel = (t: number) => `±${t.toFixed(1)}%`;
const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;

/** Threshold slider (spec 9.10): violet thumb, filled track, ±value label. Arrows ±0.1, PgUp/PgDn ±1.0. */
export function ThresholdSlider({
  value,
  onChange,
  min = 0.1,
  max = 10,
  label = "Alert threshold",
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between text-body">
        <span id="threshold-label">{label}</span>
        <strong className="font-bold tabular-nums">{thresholdLabel(value)}</strong>
      </div>
      <Slider.Root
        className="relative flex h-11 w-full touch-none select-none items-center"
        min={min}
        max={max}
        step={0.1}
        value={[value]}
        onValueChange={([v]) => onChange(clamp(v, min, max))}
        aria-labelledby="threshold-label"
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-rule">
          <Slider.Range className="absolute h-full rounded-full bg-stamp" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={label}
          aria-valuetext={thresholdLabel(value)}
          onKeyDown={(e) => {
            if (e.key === "PageUp" || e.key === "PageDown") {
              e.preventDefault();
              onChange(clamp(value + (e.key === "PageUp" ? 1 : -1), min, max));
            }
          }}
          className="block h-5 w-5 rounded-full border-2 border-sheet bg-stamp shadow-[0_0_0_1px_var(--stamp)] transition-transform duration-[120ms] hover:scale-110"
        />
      </Slider.Root>
    </div>
  );
}

/** Stepper variant for the top bar: "Alert threshold ±1.0%" with −/+ buttons (0.1 steps, 0.1–10.0). */
export function ThresholdStepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const btn =
    "inline-flex h-11 w-11 md:h-8 md:w-8 items-center justify-center rounded-[6px] border border-rule bg-sheet text-ink hover:bg-paper transition-colors duration-[120ms] disabled:opacity-40";
  return (
    <div className="inline-flex items-center gap-2 text-small" role="group" aria-label="Alert threshold">
      <span className="text-ink-soft">Alert threshold</span>
      <button type="button" className={btn} aria-label="Lower threshold by 0.1" disabled={value <= 0.1} onClick={() => onChange(clamp(value - 0.1, 0.1, 10))}>
        <Minus size={16} strokeWidth={1.5} aria-hidden />
      </button>
      <output aria-live="polite" className="min-w-[4.5ch] text-center font-bold tabular-nums">
        {thresholdLabel(value)}
      </output>
      <button type="button" className={btn} aria-label="Raise threshold by 0.1" disabled={value >= 10} onClick={() => onChange(clamp(value + 0.1, 0.1, 10))}>
        <Plus size={16} strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}
