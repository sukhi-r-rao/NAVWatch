"use client";

import { m } from "motion/react";
import type { Snapshot } from "@/lib/snapshot";

/** What the record holds, in large figures. Counts only: no NAV is worked out here. */
export function Numbers({ snapshot }: { snapshot: Snapshot }) {
  const items = [
    { value: String(snapshot.funds.length), label: "HDFC funds, every one watched" },
    { value: String(snapshot.funds[0]?.daily.length ?? 0), label: "trading days on record for each" },
    { value: "23:30", label: "IST, when the nightly run starts" },
    { value: "0", label: "forecasts, ever" },
  ];
  return (
    <section aria-label="The record in figures" className="page-grid py-24 lg:py-32">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-14 lg:grid-cols-4">
        {items.map((x, i) => (
          <m.li key={x.label} initial={{ opacity: 0, y: 60, filter: "blur(14px)" }} whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }} viewport={{ once: true }} transition={{ duration: 1, delay: i * 0.12, ease: [0.19, 1, 0.22, 1] }} className="flex flex-col gap-3 border-t border-rule pt-6">
            <span className="numeral">{x.value}</span>
            <span className="max-w-[22ch] text-small text-ink-soft">{x.label}</span>
          </m.li>
        ))}
      </ul>
    </section>
  );
}
