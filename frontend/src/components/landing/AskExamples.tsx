"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { Search } from "lucide-react";
import Link from "next/link";
import type { AskResponse } from "@/lib/api-types";
import type { SnapshotFund } from "@/lib/snapshot";
import { AnswerCard } from "@/components/ui/AnswerCard";

/** "Ask, and see the working" (spec 5.5): three real questions answered by the backend at export time. */
export function AskExamples({ examples, funds }: { examples: AskResponse[]; funds: SnapshotFund[] }) {
  if (!examples.length) return null;
  const nameOf = (a: AskResponse) => (a.scheme_codes.length === 1 ? funds.find((f) => f.scheme_code === a.scheme_codes[0])?.short_name : undefined);
  return (
    <section id="ask" aria-labelledby="ask-title" className="page-grid flex flex-col gap-8 py-16 lg:py-32">
      <div className="flex max-w-[62ch] flex-col gap-3">
        <h2 id="ask-title" className="text-section">
          Ask, and see the working
        </h2>
        <p className="text-lead text-ink-soft">Every answer shows the two entries it came from, the formula with real values, and the date range.</p>
      </div>
      <Tabs.Root defaultValue="0" className="grid gap-6 lg:grid-cols-12">
        <Tabs.List aria-label="Example questions" className="flex min-w-0 flex-col gap-1 lg:col-span-4">
          {examples.map((e, i) => (
            <Tabs.Trigger
              key={i}
              value={String(i)}
              className="min-h-12 rounded-[6px] border border-transparent px-4 py-3 text-left text-body font-medium text-ink-soft transition-colors duration-[120ms] hover:text-ink data-[state=active]:border-rule data-[state=active]:bg-sheet data-[state=active]:text-ink"
            >
              {e.question}
            </Tabs.Trigger>
          ))}
          <Link
            href="/app/ask"
            className="mt-4 flex min-h-12 items-center gap-2 rounded-[6px] py-3 border border-rule bg-paper px-4 text-body text-ink-soft hover:border-ink-soft"
          >
            <Search size={18} strokeWidth={1.5} aria-hidden />
            Ask your own question in the dashboard
          </Link>
        </Tabs.List>
        {examples.map((e, i) => (
          <Tabs.Content key={i} value={String(i)} className="min-w-0 lg:col-span-8">
            <AnswerCard answer={e} calculationOpen fundName={nameOf(e)} />
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </section>
  );
}
