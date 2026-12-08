"use client";

import { BellRing, Calculator, MessagesSquare, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { Snapshot } from "@/lib/snapshot";
import { prefersReducedMotion } from "@/lib/motion";
import { Reveal } from "@/components/fx/Reveal";
import { Spotlight } from "@/components/fx/Spotlight";

/** A question typed out, then its real answer from the snapshot. */
function AskDemo({ snapshot }: { snapshot: Snapshot }) {
  const items = snapshot.examples;
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const q = items[i]?.question ?? "";
  const done = n >= q.length;
  useEffect(() => {
    if (prefersReducedMotion()) {
      setN(q.length);
      return;
    }
    const t = setTimeout(
      () => {
        if (!done) setN((v) => v + 1);
        else {
          setN(0);
          setI((v) => (v + 1) % items.length);
        }
      },
      done ? 4200 : 38,
    );
    return () => clearTimeout(t);
  }, [n, done, q, items.length]);
  return (
    <div className="mt-auto flex h-[220px] flex-col gap-3 overflow-hidden rounded-xl border border-rule bg-paper p-4">
      <p className="self-end rounded-xl rounded-br-sm bg-stamp px-3.5 py-2 text-small font-medium text-stamp-ink">
        {q.slice(0, n)}
        {!done && <span aria-hidden>▍</span>}
      </p>
      {done && (
        <div className="rise max-w-[92%] rounded-xl rounded-bl-sm border border-rule bg-surface px-3.5 py-2.5">
          <p className="line-clamp-3 text-small whitespace-pre-line">{items[i]?.blocks[0]?.sentence}</p>
          <p className="mt-1 text-caption text-ink-soft">{items[i]?.blocks[0]?.date_range}</p>
        </div>
      )}
    </div>
  );
}

function Head({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="mb-5 flex flex-col gap-2">
      <span className="flex size-10 items-center justify-center rounded-xl border border-rule bg-surface text-stamp">
        <Icon size={20} strokeWidth={1.75} aria-hidden />
      </span>
      <h3 className="mt-2 text-[19px] leading-7 font-semibold">{title}</h3>
      <p className="text-small text-ink-soft">{body}</p>
    </div>
  );
}

export function Features({ snapshot }: { snapshot: Snapshot }) {
  const calc = snapshot.examples[0]?.calculation[0];
  const fund = snapshot.funds[0];
  const days = fund.daily.slice(-19);
  // Bar heights only place geometry; the figures shown are the backend's display strings.
  const max = Math.max(...days.map((x) => Math.abs(Number(x.pct ?? 0))), 0.01);
  return (
    <section aria-labelledby="features-title" className="page-grid py-16 lg:py-28">
      <Reveal className="mb-10 flex max-w-2xl flex-col gap-3">
        <p className="text-label text-stamp">What it does</p>
        <h2 id="features-title" className="text-section">
          A fund tracker that shows its working
        </h2>
      </Reveal>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
        <Reveal className="min-w-0 md:col-span-3">
          <Spotlight className="h-full p-6">
            <Head icon={MessagesSquare} title="Ask in plain words" body="Questions about the five funds get an exact answer with the dates it covers." />
            <AskDemo snapshot={snapshot} />
          </Spotlight>
        </Reveal>
        <Reveal className="min-w-0 md:col-span-3" delay={90}>
          <Spotlight className="h-full p-6">
            <Head icon={BellRing} title="See the big days" body="Set a threshold from 0.1% to 10% and every day that moved that much stands out." />
            <div className="mt-auto rounded-xl border border-rule bg-paper p-4">
              <div className="flex h-[165px] items-center gap-1" aria-hidden>
                {days.map((x) => {
                  const v = Number(x.pct ?? 0);
                  const h = Math.max(3, (Math.abs(v) / max) * 76);
                  return (
                    <span key={x.date} className="relative h-full flex-1" title={`${x.date_display}: ${x.pct_display}`}>
                      <span
                        className={`absolute inset-x-0 rounded-sm transition-all duration-200 hover:brightness-150 ${v >= 0 ? "bottom-1/2 bg-gain" : "top-1/2 bg-loss"}`}
                        style={{ height: h }}
                      />
                    </span>
                  );
                })}
              </div>
              <p className="mt-2 text-caption text-ink-soft">
                {fund.short_name}, daily moves, {fund.date_range}
              </p>
            </div>
          </Spotlight>
        </Reveal>
        <Reveal className="min-w-0 md:col-span-4">
          <Spotlight className="h-full p-6">
            <Head icon={Calculator} title="Exact maths, shown line by line" body="Decimal arithmetic on the published NAVs. Every number can be checked by hand." />
            {calc && (
              <div className="mt-auto rounded-xl border border-rule bg-paper p-4 font-mono text-[12.5px] leading-6 break-words text-ink-soft">
                {calc.entries.slice(2).map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            )}
          </Spotlight>
        </Reveal>
        <Reveal className="min-w-0 md:col-span-2" delay={90}>
          <Spotlight className="h-full p-6">
            <Head icon={ShieldCheck} title="No predictions, no advice" body="Questions about the future or about buying and selling are declined." />
            <div className="mt-auto rounded-xl border border-dashed border-rule bg-paper p-4">
              <p className="text-small font-medium">“{snapshot.refusals[0]?.question}”</p>
              <p className="mt-2 text-caption text-ink-soft">{snapshot.refusals[0]?.blocks[0]?.sentence}</p>
            </div>
          </Spotlight>
        </Reveal>
      </div>
    </section>
  );
}
