"use client";

import { useEffect, useRef, useState } from "react";
import type { AskResponse } from "@/lib/api-types";
import { RefusalSlip } from "@/components/ui/AnswerCard";

/**
 * "What NAVWatch won't do" (spec 5.7): three real refusals as ledger slips. When the section
 * enters the viewport the stamps land one after another (scale 1.15 → 1, 160 ms each, 120 ms apart).
 */
export function WontDo({ refusals }: { refusals: AskResponse[] }) {
  const ref = useRef<HTMLElement>(null);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setLanded(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={ref} aria-labelledby="wont-title" className="page-grid flex flex-col gap-8 py-16 lg:py-32">
      <h2 id="wont-title" className="text-section">
        It reports what happened. Nothing else.
      </h2>
      <div className="grid gap-8 md:grid-cols-3 md:gap-6">
        {refusals.map((r, i) => (
          <RefusalSlip
            key={r.question}
            question={r.question}
            message={r.blocks.map((b) => b.sentence).join(" ") || r.text}
            stampStyle={
              landed
                ? { animation: `stamp-land 160ms cubic-bezier(0.2,0,0,1) ${i * 120}ms both` }
                : { opacity: 0 }
            }
          />
        ))}
      </div>
    </section>
  );
}
