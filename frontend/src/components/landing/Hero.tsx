"use client";

import { ArrowRight } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import type { Snapshot } from "@/lib/snapshot";
import { prefersReducedMotion } from "@/lib/motion";
import { ButtonLink } from "@/components/ui/Button";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundDot } from "@/components/ui/FundChip";
import { LedgerRibbonsPoster } from "@/components/three/LedgerRibbonsPoster";

const NavSkyline = dynamic(() => import("@/components/three/NavSkyline"), { ssr: false });

type Mode = { three: boolean; reduced: boolean } | null;

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

export function Hero({ snapshot }: { snapshot: Snapshot }) {
  const router = useRouter();
  const funds = snapshot.funds;
  const f = snapshot.freshness;
  const [mode, setMode] = useState<Mode>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    let webgl2 = false;
    try {
      webgl2 = !!document.createElement("canvas").getContext("webgl2");
    } catch {}
    const low = window.innerWidth < 768 && (navigator.hardwareConcurrency ?? 4) <= 4;
    const off = localStorage.getItem("navwatch-reduce-3d") === "1";
    setMode({ three: webgl2 && !low && !off, reduced: prefersReducedMotion() });
  }, []);

  const first = funds[0];
  const mid = funds.find((x) => x.scheme_code === 118989) ?? first;

  return (
    <section className="aurora -mt-16 overflow-hidden pt-16">
      <div className="page-grid grid grid-cols-1 items-center gap-8 pt-10 pb-14 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12 lg:pt-4">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
          <p className="rise inline-flex w-fit items-center gap-2.5 rounded-full border border-rule bg-sheet/70 px-3.5 py-1.5 text-small text-ink-soft backdrop-blur">
            <span className="live-dot" aria-hidden />
            {f.stale ? "Last entry" : "Latest NAVs"} {f.as_of_display} · saved {f.saved_time_display} IST
          </p>
          <h1 className="text-hero rise" style={d(80)}>
            Five HDFC funds. Every night&apos;s NAV. <span className="text-gradient">No guesswork.</span>
          </h1>
          <p className="text-lead rise max-w-[44ch] text-ink-soft" style={d(160)}>
            NAVWatch records each fund&apos;s official NAV, flags the days that moved, and answers your questions with the exact dates and the working. It never
            predicts.
          </p>
          <div className="rise flex flex-wrap items-center gap-3" style={d(240)}>
            <ButtonLink href="/app" className="group h-12 px-6">
              Open the dashboard
              <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-1" />
            </ButtonLink>
            <ButtonLink href="/methodology" variant="secondary" className="h-12 px-5">
              How it&apos;s calculated
            </ButtonLink>
          </div>
          <dl className="rise mt-2 grid max-w-md grid-cols-3 divide-x divide-rule border-t border-rule pt-5" style={d(320)}>
            {[
              ["Funds tracked", String(funds.length)],
              ["History kept", "30 days"],
              ["Nightly run", "23:30 IST"],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1 px-4 first:pl-0">
                <dt className="text-caption text-ink-soft">{k}</dt>
                <dd className="text-[19px] font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative min-w-0 lg:col-span-7">
          <div className="relative h-[340px] sm:h-[440px] lg:h-[580px]" aria-hidden="true">
            {mode?.three ? (
              <NavSkyline funds={funds} active={active} onActive={setActive} instant={mode.reduced} onOpen={(c) => router.push(`/app/fund/${c}`)} />
            ) : (
              <LedgerRibbonsPoster funds={mode ? funds : []} animate={!mode?.reduced} active={active} />
            )}
          </div>

          {[mid, first].map((x, i) => (
            <div
              key={x.scheme_code}
              className={`float-y pointer-events-none absolute hidden rounded-2xl border border-rule bg-sheet/80 px-4 py-3 shadow-float backdrop-blur-md md:block ${
                i === 0 ? "top-4 right-0" : "bottom-40 left-0"
              }`}
              style={d(i * 1500)}
            >
              <p className="flex items-center gap-2 text-caption text-ink-soft">
                <FundDot colour={x.colour} />
                {x.short_name} · {x.latest.date_display}
              </p>
              <p className="mt-1 text-[22px] font-semibold tabular-nums">{x.latest.nav_display}</p>
              <p className="flex items-center gap-1.5 text-caption text-ink-soft">
                <ChangeValue display={x.latest.change_display} direction={x.latest.direction} /> since previous
              </p>
            </div>
          ))}

          <ul className="flex flex-wrap justify-center gap-2" aria-label="Funds in the chart">
            {funds.map((x, i) => (
              <li key={x.scheme_code}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(-1)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(-1)}
                  onClick={() => router.push(`/app/fund/${x.scheme_code}`)}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-rule bg-sheet/70 px-3 py-1.5 text-small transition-colors hover:border-stamp"
                >
                  <FundDot colour={x.colour} />
                  {x.short_name}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-caption text-ink-soft">
            Each row is a fund, each column a trading day, rescaled to 100. {snapshot.compare.date_range}
          </p>
        </div>
      </div>
    </section>
  );
}
