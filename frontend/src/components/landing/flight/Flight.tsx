"use client";

import { ArrowRight } from "lucide-react";
import { AnimatePresence, m, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundDot } from "@/components/ui/FundChip";
import { prefersReducedMotion } from "@/lib/motion";
import type { Snapshot, SnapshotFund } from "@/lib/snapshot";
import { Hero } from "../Hero";
import { Ticker } from "../Ticker";
import "./flight.css";

const NavFlight = dynamic(() => import("@/components/three/NavFlight"), { ssr: false });

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const EASE = [0.19, 1, 0.22, 1] as const;

/** Headline words rise out of a mask, one after another. */
function Words({ text, from, className = "" }: { text: string; from: number; className?: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={i} className="inline-block overflow-hidden pr-[0.24em] pb-[0.1em] align-bottom">
          <m.span className={`inline-block ${className}`} initial={{ y: "110%", rotate: 6 }} animate={{ y: 0, rotate: 0 }} transition={{ duration: 1.1, delay: from + i * 0.09, ease: EASE }}>
            {word}
          </m.span>
        </span>
      ))}
    </>
  );
}

/** The month's shape on a card; values only place the points. */
function Spark({ fund }: { fund: SnapshotFund }) {
  const v = fund.indexed_series.map((x) => Number(x.indexed));
  const lo = Math.min(...v);
  const span = Math.max(...v) - lo || 1;
  const path = v.map((y, i) => `${i ? "L" : "M"}${((i / Math.max(1, v.length - 1)) * 100).toFixed(2)} ${(34 - ((y - lo) / span) * 30).toFixed(2)}`).join(" ");
  return (
    <svg aria-hidden viewBox="0 0 100 36" preserveAspectRatio="none" className="my-2 h-10 w-full">
      <path d={path} pathLength={1} className="flight-spark" fill="none" stroke="var(--stamp)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Caption({ id, children }: { id: string | number; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait">
      <m.div key={id} initial={{ opacity: 0, y: 46, filter: "blur(12px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -34, filter: "blur(10px)" }} transition={{ duration: 0.5, ease: EASE }}>
        {children}
      </m.div>
    </AnimatePresence>
  );
}

function Story({ snapshot }: { snapshot: Snapshot }) {
  const funds = snapshot.funds;
  const last = funds.length + 2;
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [chapter, setChapter] = useState(0);
  useMotionValueEvent(p, "change", (v) => {
    setChapter(v < 0.08 ? 0 : v < 0.2 ? 1 : v < 0.9 ? 2 + Math.min(funds.length - 1, Math.floor(((v - 0.2) / 0.7) * funds.length)) : last);
  });
  const openingShow = useTransform(p, [0.01, 0.07], [1, 0]);
  const openingLift = useTransform(p, [0, 0.08], [0, -120]);
  const go = (c: number) => {
    const el = ref.current;
    if (!el) return;
    const at = c === 1 ? 0.14 : c === last ? 0.96 : 0.2 + ((c - 2 + 0.5) / funds.length) * 0.7;
    window.scrollTo({ top: el.offsetTop + at * (el.offsetHeight - window.innerHeight), behavior: "smooth" });
  };
  const fund = chapter >= 2 && chapter < last ? funds[chapter - 2] : null;
  const f = snapshot.freshness;

  return (
    <section ref={ref} className="relative -mt-16 h-[640svh]" aria-labelledby="flight-title">
      <div className="flight-stage sticky top-0 h-[100svh] min-h-[600px] overflow-hidden text-ink">
        <span aria-hidden className="flight-glow flight-glow-a" />
        <span aria-hidden className="flight-glow flight-glow-b" />
        <div aria-hidden className="absolute inset-0">
          <NavFlight funds={funds} chapter={chapter} instant={false} />
        </div>

        {/* Opening: the headline over the whole record, live figures at either side */}
        <m.div style={{ opacity: openingShow, y: openingLift }} className={`pointer-events-none absolute inset-0 ${chapter === 0 ? "" : "invisible"}`}>
          <div aria-hidden className="flight-veil absolute inset-0" />
          <div className="page-grid relative flex flex-col items-center gap-4 pt-24 text-center lg:gap-5">
            <p className="rise inline-flex w-fit items-center gap-2.5 rounded-full border border-rule bg-sheet/60 px-3.5 py-1.5 text-small text-ink-soft backdrop-blur">
              <span className="live-dot" aria-hidden />
              {f.stale ? "Last entry" : "Latest NAVs"} {f.as_of_display} · saved {f.saved_time_display} IST
            </p>
            <h1 id="flight-title" className="flight-title">
              <span className="block">
                <Words text="Every night's NAV." from={0.15} />
              </span>
              <span className="block italic">
                <Words text="No guesswork." from={0.55} className="flight-shine" />
              </span>
            </h1>
            <p className="rise text-lead max-w-[52ch] text-ink-soft max-sm:hidden" style={d(900)}>
              Five HDFC funds, recorded from the official NAV each night. See which days moved, and ask about them in plain words.
            </p>
            <div className="rise pointer-events-auto flex flex-wrap items-center justify-center gap-3" style={d(1050)}>
              <ButtonLink href="/app" className="flight-cta group h-12 px-6">
                Open the dashboard
                <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-1" />
              </ButtonLink>
              <ButtonLink href="/methodology" variant="secondary" className="h-12 px-5">
                How it&apos;s calculated
              </ButtonLink>
            </div>
          </div>

          {[funds[0], funds[1]].map((x, i) => (
            <m.div
              key={x.scheme_code}
              initial={{ opacity: 0, x: i === 0 ? -90 : 90, rotateY: i === 0 ? 40 : -40 }}
              animate={{ opacity: 1, x: 0, rotateY: i === 0 ? 14 : -14 }}
              transition={{ duration: 1.3, delay: 1.3 + i * 0.2, ease: EASE }}
              style={{ transformPerspective: 900 }}
              className={`absolute hidden w-[228px] xl:block ${i === 0 ? "top-[34%] left-6 2xl:left-20" : "top-[42%] right-8 2xl:right-24"}`}
            >
              <div className="float-y flight-glass rounded-2xl p-4" style={d(i * 1400)}>
                <p className="flex items-center gap-2 text-caption text-ink-soft">
                  <FundDot colour={x.colour} />
                  {x.short_name}
                </p>
                <p className="mt-1.5 text-[28px] leading-none font-semibold tabular-nums">{x.latest.nav_display}</p>
                <Spark fund={x} />
                <p className="flex items-center gap-1.5 text-caption text-ink-soft">
                  <ChangeValue display={x.change_30?.pct_display} direction={x.change_30?.direction ?? "flat"} /> over 30 days
                </p>
              </div>
            </m.div>
          ))}

          <div className="pointer-events-auto absolute inset-x-0 bottom-0">
            <Ticker funds={funds} />
          </div>
        </m.div>

        {/* Inside the chart */}
        <div className="pointer-events-none absolute inset-0 text-ink" aria-live="polite">
          <div className="page-grid relative h-full">
            {chapter === 1 && (
              <div className="absolute inset-x-5 top-24 text-center lg:inset-x-12">
                <Caption id="all">
                  <p className="flight-big">Every trading day, one column.</p>
                  <p className="mt-3 text-lead text-ink-soft">Five funds side by side, rescaled to 100. {snapshot.compare.date_range}</p>
                </Caption>
              </div>
            )}
            <div className="absolute inset-x-5 top-20 lg:inset-x-auto lg:top-1/2 lg:left-12 lg:w-[440px] lg:-translate-y-1/2">
              {fund && (
                <Caption id={fund.scheme_code}>
                  <p className="flex items-center gap-2 text-small text-ink-soft">
                    <FundDot colour={fund.colour} />
                    {fund.category}
                  </p>
                  <h2 className="flight-big mt-2">{fund.short_name}</h2>
                  <p className="mt-3 text-[clamp(34px,4.4vw,62px)] leading-none font-semibold tracking-tight tabular-nums">{fund.latest.nav_display}</p>
                  <p className="mt-1 text-caption text-ink-soft">NAV on {fund.latest.date_display}</p>
                  <p className="mt-4 flex items-center gap-2 text-small">
                    <ChangeValue display={fund.change_30?.pct_display} direction={fund.change_30?.direction ?? "flat"} /> over 30 days
                  </p>
                  <p className="mt-3 border-l-2 border-accent pl-3 text-small text-ink-soft max-sm:hidden">{fund.threshold_lookup["1.0"]?.sentence}</p>
                  <ButtonLink href={`/app/fund/${fund.scheme_code}`} className="pointer-events-auto mt-5">
                    Open this fund
                  </ButtonLink>
                </Caption>
              )}
            </div>
            {chapter === last && (
              <div className="absolute inset-x-5 top-24 flex flex-col items-center text-center lg:inset-x-12">
                <Caption id="end">
                  <p className="flight-big">The whole record, in one place.</p>
                  <ButtonLink href="/app" className="pointer-events-auto mt-6 h-12 px-6">
                    Open the dashboard
                  </ButtonLink>
                </Caption>
              </div>
            )}
          </div>

          <ul className={`absolute top-1/2 right-4 flex -translate-y-1/2 flex-col gap-3 transition-opacity ${chapter === 0 ? "opacity-0" : "pointer-events-auto opacity-100"}`} aria-label="Jump to a fund">
            {funds.map((x, i) => (
              <li key={x.scheme_code}>
                <button type="button" tabIndex={chapter === 0 ? -1 : 0} onClick={() => go(i + 2)} aria-label={x.short_name} aria-current={chapter === i + 2} className="flex size-6 cursor-pointer items-center justify-center">
                  <span className={`rounded-full transition-all duration-500 ${chapter === i + 2 ? "h-6 w-2" : "size-2 opacity-60"}`} style={{ background: x.colour }} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** The scrolling story where 3D is welcome; otherwise the still hero the site already has. */
export function Flight({ snapshot }: { snapshot: Snapshot }) {
  const [story, setStory] = useState<boolean | null>(null);
  useEffect(() => {
    let webgl2 = false;
    try {
      webgl2 = !!document.createElement("canvas").getContext("webgl2");
    } catch {}
    const off = localStorage.getItem("navwatch-reduce-3d") === "1";
    setStory(webgl2 && !off && !prefersReducedMotion());
  }, []);
  if (story === false) return <Hero snapshot={snapshot} />;
  if (story === null) return <div className="-mt-16 h-[100svh] bg-paper" />;
  return <Story snapshot={snapshot} />;
}
