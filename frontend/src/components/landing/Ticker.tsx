"use client";

import { Pause, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { SnapshotFund } from "@/lib/snapshot";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundDot } from "@/components/ui/FundChip";

/** Scrolling tape of the latest NAVs. Pauses on hover, focus or the button. */
export function Ticker({ funds }: { funds: SnapshotFund[] }) {
  const [paused, setPaused] = useState(false);
  const row = (copy: boolean) => (
    <ul className="flex shrink-0" aria-hidden={copy || undefined}>
      {[...funds, ...funds].map((f, i) => (
        <li key={i} aria-hidden={i >= funds.length || undefined}>
          <Link
            href={`/app/fund/${f.scheme_code}`}
            tabIndex={copy || i >= funds.length ? -1 : undefined}
            className="flex items-center gap-3 border-r border-rule px-7 py-4 whitespace-nowrap hover:bg-surface"
          >
            <FundDot colour={f.colour} />
            <span className="text-small font-medium">{f.short_name}</span>
            <span className="text-small tabular-nums">{f.latest.nav_display}</span>
            <ChangeValue display={f.latest.change_display} direction={f.latest.direction} className="text-small" />
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Latest NAVs" className="obsidian relative border-y border-rule bg-sheet">
      <div className="marquee-wrap overflow-hidden" data-paused={paused}>
        <div className="marquee">
          {row(false)}
          {row(true)}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setPaused((v) => !v)}
        aria-label={paused ? "Play the ticker" : "Pause the ticker"}
        className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border border-rule bg-sheet text-ink-soft hover:text-ink"
      >
        {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
      </button>
    </section>
  );
}
