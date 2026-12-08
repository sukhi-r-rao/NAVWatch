"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "@/lib/snapshot";
import { prefersReducedMotion } from "@/lib/motion";
import { ButtonLink } from "@/components/ui/Button";
import { LedgerRibbonsPoster } from "@/components/three/LedgerRibbonsPoster";
import { DRAW_TOTAL, ribbonLabel } from "@/components/three/ledgerLayout";
import { TonightsEntries } from "./TonightsEntries";

const LedgerRibbons = dynamic(() => import("@/components/three/LedgerRibbons"), { ssr: false });

type Mode = "pending" | "poster" | "3d";

/** Decides between WebGL and the SVG poster (spec 6.4 and 15.1). */
function pickMode(): { mode: Mode; phone: boolean; reduced: boolean } {
  const reduced = prefersReducedMotion();
  const w = window.innerWidth;
  const phone = w < 640;
  const cores = navigator.hardwareConcurrency ?? 4;
  let webgl2 = false;
  try {
    webgl2 = !!document.createElement("canvas").getContext("webgl2");
  } catch {
    webgl2 = false;
  }
  const reduce3d = localStorage.getItem("navwatch-reduce-3d") === "1";
  const lowPower = (phone || w < 768) && cores <= 4;
  return { mode: webgl2 && !lowPower && !reduce3d ? "3d" : "poster", phone, reduced };
}

export function Hero({ snapshot }: { snapshot: Snapshot }) {
  const router = useRouter();
  const funds = snapshot.funds;
  const f = snapshot.freshness;
  const [state, setState] = useState<{ mode: Mode; phone: boolean; reduced: boolean }>({ mode: "pending", phone: false, reduced: false });
  const [ink, setInk] = useState(false);
  const [tapped, setTapped] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const s = pickMode();
    setState(s);
    if (s.reduced) setInk(true);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  /** The ribbons have started drawing: write tonight's digits once they finish (one orchestrated moment). */
  const startInkAfterDraw = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => setInk(true), DRAW_TOTAL * 1000);
  }, []);

  useEffect(() => {
    if (state.mode === "poster" && !state.reduced) startInkAfterDraw();
  }, [state, startInkAfterDraw]);

  const open = useCallback((code: number) => router.push(`/app/fund/${code}`), [router]);

  const visual =
    state.mode === "3d" ? (
      <LedgerRibbons
        funds={funds}
        instant={state.reduced}
        tilt={!state.reduced && !state.phone}
        dprMax={state.phone ? 1.5 : 1.75}
        onReady={state.reduced ? undefined : startInkAfterDraw}
        onOpen={open}
      />
    ) : (
      <LedgerRibbonsPoster
        funds={state.mode === "pending" ? [] : funds}
        animate={!state.reduced}
        active={tapped}
        onSelect={state.mode === "poster" ? setTapped : undefined}
      />
    );

  return (
    <>
      <section className="page-grid grid grid-cols-1 gap-8 pt-8 pb-12 lg:min-h-[640px] lg:grid-cols-12 lg:items-center lg:gap-6 lg:pt-4 lg:pb-16">
        <div className="flex flex-col gap-6 lg:col-span-5">
          <h1 className="text-hero max-w-[12ch] lg:max-w-none">A passbook for five HDFC funds that fills itself in every night.</h1>
          <p className="text-lead max-w-[34ch] text-ink-soft">
            NAVWatch records each fund&apos;s NAV after AMFI publishes it, and answers your questions with exact changes and dates. It never
            predicts.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <ButtonLink href="/app" className="h-11 px-5">
              Open the dashboard
            </ButtonLink>
            <ButtonLink href="/methodology" variant="text">
              See how the numbers are worked out
            </ButtonLink>
          </div>
          <p className={`text-small ${f.stale ? "text-loss" : "text-ink-soft"}`}>
            Last entry: {f.as_of_display}, saved {f.saved_time_display} IST
            {f.stale ? ". This is more than 4 days old." : ""}
          </p>
        </div>

        {/* Phones: after the buttons, full-bleed 300 px. Tablet: above the text, 360 px. Desktop: columns 6–12, bleeding 48 px right. */}
        <div className="-mx-5 flex flex-col sm:order-first sm:mx-0 lg:order-none lg:col-span-7 lg:-mr-12">
          <div
            className="relative h-[300px] w-full sm:h-[360px] lg:h-[520px]"
            onClick={() => setTapped(-1)}
            aria-hidden="true"
          >
            {visual}
          </div>
          {state.mode === "poster" && (
            <p aria-live="polite" className="min-h-5 px-5 text-small text-ink-soft sm:px-0">
              {tapped >= 0 ? ribbonLabel(funds[tapped]) : ""}
            </p>
          )}
        </div>
      </section>

      <div className="page-grid pb-16 lg:pb-32">
        <TonightsEntries funds={funds} play={ink} dateRange={funds[0]?.change_30?.date_range ?? null} />
      </div>
    </>
  );
}
