"use client";

import { useReducedMotion } from "motion/react";

/**
 * Number ticker (spec 9.4): rolls digits vertically between two values the API returned.
 * It never calculates; it only animates from one display string to the next (400 ms ease-out).
 */
const BOX = { height: "1.25em", lineHeight: "1.25em" } as const; // one box for every character keeps the baseline even

export function NumberTicker({ value, className = "" }: { value: string; className?: string }) {
  const reduced = useReducedMotion();
  const chars = Array.from(value);
  return (
    <span className={`inline-flex items-start align-bottom tabular-nums ${className}`} style={BOX} aria-label={value} role="text">
      {chars.map((ch, i) => {
        const key = `${chars.length - i}`; // align from the right so units stay put
        if (!/\d/.test(ch)) {
          return (
            <span key={key} aria-hidden className="inline-block" style={BOX}>
              {ch}
            </span>
          );
        }
        const d = Number(ch);
        return (
          <span key={key} aria-hidden className="relative inline-block overflow-hidden" style={BOX}>
            <span className="invisible">0</span>
            <span
              className="absolute left-0 top-0 flex flex-col"
              style={{
                transform: `translateY(-${d * 10}%)`,
                transition: reduced ? "none" : "transform 400ms cubic-bezier(0.2, 0, 0, 1)",
              }}
            >
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n} style={BOX}>
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
