"use client";

import { m } from "motion/react";
import { useId } from "react";

/** Segmented control (spec 9.11): 32 px, selected option on sheet with a rule border; indicator slides 200 ms. */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 items-center rounded-[3px] bg-paper p-0.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative h-7 min-w-11 px-3 text-small font-medium transition-colors duration-[120ms] ${on ? "text-ink" : "text-ink-soft hover:text-ink"}`}
          >
            {on && (
              <m.span
                layoutId={`seg-${id}`}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="absolute inset-0 rounded-[3px] border border-rule bg-sheet"
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
