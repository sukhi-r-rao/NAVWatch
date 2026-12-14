"use client";

import type { ReactNode } from "react";
import type { Snapshot } from "@/lib/snapshot";
import { useLiveSnapshot } from "@/lib/useLiveSnapshot";
import { AskExamples } from "./AskExamples";
import { Closing } from "./Closing";
import { Features } from "./Features";
import { FiveFunds } from "./FiveFunds";
import { Numbers } from "./Numbers";
import { HowItWorks } from "./HowItWorks";
import { TonightsEntries } from "./TonightsEntries";
import { TryThreshold } from "./TryThreshold";
import { WontDo } from "./WontDo";
import { Flight } from "./flight/Flight";

const Stand = ({ children }: { children: ReactNode }) => <div className="stand">{children}</div>;

export function LandingLive({ initial }: { initial: Snapshot }) {
  const data = useLiveSnapshot(initial);
  return (
    <>
      <main id="main">
        <Flight snapshot={data} />
        <Numbers snapshot={data} />
        <Features snapshot={data} />
        <HowItWorks />
        <Stand>
          <TryThreshold funds={data.funds} />
        </Stand>
        <Stand>
          <div className="page-grid pb-16">
            <TonightsEntries funds={data.funds} play dateRange={data.funds[0]?.change_30?.date_range ?? null} />
          </div>
        </Stand>
        <Stand>
          <FiveFunds snapshot={data} />
        </Stand>
        <Stand>
          <AskExamples examples={data.examples} funds={data.funds} />
        </Stand>
        <Stand>
          <WontDo refusals={data.refusals} />
        </Stand>
      </main>
      <Closing snapshot={data} />
    </>
  );
}
