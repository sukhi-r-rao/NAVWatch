"use client";

import type { Snapshot } from "@/lib/snapshot";
import { useLiveSnapshot } from "@/lib/useLiveSnapshot";
import { Reveal } from "@/components/fx/Reveal";
import { Hero } from "./Hero";
import { Ticker } from "./Ticker";
import { Features } from "./Features";
import { HowItWorks } from "./HowItWorks";
import { TryThreshold } from "./TryThreshold";
import { AskExamples } from "./AskExamples";
import { FiveFunds } from "./FiveFunds";
import { TonightsEntries } from "./TonightsEntries";
import { WontDo } from "./WontDo";
import { Closing } from "./Closing";

/**
 * The landing page renders straight away from the snapshot bundled at build time, then asks the
 * live API for today's data and swaps it in if it is newer.
 */
export function LandingLive({ initial }: { initial: Snapshot }) {
  const data = useLiveSnapshot(initial);

  return (
    <>
      <main id="main">
        <Hero snapshot={data} />
        <Ticker funds={data.funds} />
        <Features snapshot={data} />
        <HowItWorks />
        <Reveal>
          <TryThreshold funds={data.funds} />
        </Reveal>
        <Reveal>
          <div className="page-grid pb-16">
            <TonightsEntries funds={data.funds} play dateRange={data.funds[0]?.change_30?.date_range ?? null} />
          </div>
        </Reveal>
        <Reveal>
          <FiveFunds snapshot={data} />
        </Reveal>
        <Reveal>
          <AskExamples examples={data.examples} funds={data.funds} />
        </Reveal>
        <Reveal>
          <WontDo refusals={data.refusals} />
        </Reveal>
      </main>
      <Closing snapshot={data} />
    </>
  );
}
