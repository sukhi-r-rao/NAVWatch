"use client";

import { useEffect, useRef, useState } from "react";
import type { SnapshotFund } from "@/lib/snapshot";
import { LedgerRibbonsPoster } from "@/components/three/LedgerRibbonsPoster";

/** The rail runs 21:00 → 09:00 (12 hours). Positions are where each step's time falls on it. */
const STEPS = [
  {
    time: "21:00–23:00",
    at: 1 / 12,
    title: "AMFI publishes the day's NAVs.",
    body: "Fund houses report each scheme's NAV after markets close.",
  },
  {
    time: "23:30",
    at: 2.5 / 12,
    title: "NAVWatch fetches all five funds.",
    body: "One request per fund to MFapi, which serves AMFI's figures.",
  },
  {
    time: "23:31",
    at: 3.4 / 12,
    title: "The new NAVs are saved.",
    body: "Each one is checked, stored as an exact entry, and indexed so questions can find it. Dates already saved are skipped.",
  },
  {
    time: "09:00",
    at: 1,
    title: "The catch-up run.",
    body: "Anything published late, or missed while a run failed, is filled in.",
  },
];
const TICKS = ["21:00", "23:00", "01:00", "03:00", "05:00", "07:00", "09:00"];

/** Scroll progress (0–1) → marker position on the rail: each quarter of the scroll reaches the next step. */
function markerAt(p: number) {
  const stops = [0, ...STEPS.map((s) => s.at)];
  const seg = Math.min(3.999, p * 4);
  const i = Math.floor(seg);
  return stops[i] + (stops[i + 1] - stops[i]) * (seg - i);
}

/**
 * "How a night works" (spec 5.3): Night ledger theme, pinned on desktop for 300% of the viewport,
 * a violet marker scrubbing along a 21:00–09:00 rail, each step appearing when the marker reaches it.
 * Phones and reduced motion get a plain vertical list with a vertical rail.
 */
export function HowItWorks({ funds }: { funds: SnapshotFund[] }) {
  const section = useRef<HTMLElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState(STEPS.length); // all visible until the pin is set up
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled || !section.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        setPinned(true);
        setReached(0);
        const st = ScrollTrigger.create({
          trigger: section.current,
          start: "top top",
          end: "+=300%",
          pin: true,
          scrub: true,
          onUpdate: (self) => {
            const m = markerAt(self.progress);
            if (marker.current) marker.current.style.left = `${m * 100}%`;
            if (fill.current) fill.current.style.width = `${m * 100}%`;
            if (pan.current) pan.current.style.transform = `translateX(${-m * 14}%)`;
            setReached(STEPS.filter((s) => m >= s.at - 0.001).length);
          },
        });
        return () => {
          st.kill();
          setPinned(false);
          setReached(STEPS.length);
        };
      });
      cleanup = () => mm.revert();
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  return (
    <section
      ref={section}
      id="how-it-works"
      data-theme="night"
      aria-labelledby="how-title"
      className="relative overflow-hidden bg-paper text-ink lg:h-screen"
    >
      {/* Scene A behind the text at 40%, panning along the ledger as the marker moves */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden opacity-40 lg:block [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
        <div ref={pan} className="absolute top-[4%] right-[-8%] h-[58%] w-[60%]">
          <LedgerRibbonsPoster funds={funds} animate={false} width={900} height={520} />
        </div>
      </div>

      <div className="page-grid relative flex h-full flex-col justify-center gap-10 py-16 lg:gap-14 lg:py-0">
        <div className="flex flex-col gap-3">
          <h2 id="how-title" className="text-section">
            How a night works
          </h2>
          <p className="text-lead max-w-[44ch] text-ink-soft">The same four steps run every night, whether or not you are watching.</p>
        </div>

        {/* Horizontal rail (desktop) */}
        <div aria-hidden className="relative hidden h-10 lg:block">
          <div className="absolute top-3 right-0 left-0 h-px bg-rule" />
          <div ref={fill} className="absolute top-3 left-0 h-px bg-stamp" style={{ width: pinned ? "0%" : "100%" }} />
          {TICKS.map((t, i) => (
            <span key={t} className="absolute top-6 -translate-x-1/2 text-caption text-ink-soft" style={{ left: `${(i / 6) * 100}%` }}>
              {t}
            </span>
          ))}
          {STEPS.map((s, i) => (
            <span
              key={s.time}
              className={`absolute top-[9px] size-[9px] -translate-x-1/2 rounded-full border transition-colors duration-200 ${
                i < reached ? "border-stamp bg-stamp" : "border-rule bg-paper"
              }`}
              style={{ left: `${s.at * 100}%` }}
            />
          ))}
          <div
            ref={marker}
            className="absolute top-[5px] size-[17px] -translate-x-1/2 rounded-full border-2 border-stamp bg-paper"
            style={{ left: pinned ? "0%" : "100%" }}
          />
        </div>

        <ol className="relative grid gap-8 border-l border-rule pl-6 lg:grid-cols-4 lg:gap-8 lg:border-l-0 lg:pl-0">
          {STEPS.map((s, i) => (
            <li
              key={s.time}
              className="relative flex flex-col gap-2 transition-opacity duration-300"
              style={{ opacity: i < reached ? 1 : 0.12 }}
            >
              <span aria-hidden className="absolute top-1.5 -left-[29px] size-[9px] rounded-full bg-stamp lg:hidden" />
              <span className="text-small font-medium text-stamp">
                {i + 1}. {s.time}
              </span>
              <h3 className="text-[20px] leading-7 font-bold">{s.title}</h3>
              <p className="text-body text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
