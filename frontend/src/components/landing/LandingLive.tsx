"use client";

import type { Snapshot } from "@/lib/snapshot";
import { useLiveSnapshot } from "@/lib/useLiveSnapshot";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { TryThreshold } from "./TryThreshold";
import { AskExamples } from "./AskExamples";
import { FiveFunds } from "./FiveFunds";
import { WontDo } from "./WontDo";
import { Closing } from "./Closing";

/**
 * The landing page renders straight away from the snapshot bundled at build time (so the headline
 * is the fast first paint), then asks the live API for today's data and swaps it in if it is newer.
 * If the API is asleep or unreachable the bundled snapshot simply stays.
 */
export function LandingLive({ initial }: { initial: Snapshot }) {
  const data = useLiveSnapshot(initial);

  return (
    <>
      <main id="main">
        <Hero snapshot={data} />
        <HowItWorks funds={data.funds} />
        <TryThreshold funds={data.funds} />
        <AskExamples examples={data.examples} funds={data.funds} />
        <FiveFunds snapshot={data} />
        <WontDo refusals={data.refusals} />
      </main>
      <Closing snapshot={data} />
    </>
  );
}
