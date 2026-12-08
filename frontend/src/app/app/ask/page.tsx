"use client";

import { Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { SCHEME_CODES, thresholdParam } from "@/lib/api";
import { askQuestion, clearConversation, setContextFund, useConversation, type Turn } from "@/lib/ask";
import { useIdentities } from "@/lib/identities";
import { useServerState } from "@/lib/server";
import { useSettings } from "@/lib/settings";
import { Working } from "@/components/ui/AnswerCard";
import { QuestionLine, TurnAnswer } from "@/components/app/AskTurn";
import { DOWN_REASON, FundPicker, QuestionInput } from "@/components/app/AskInput";

/** One question of each type (change, latest NAV, threshold, risk, compare, knowledge), plus one that
 * shows a refusal (spec 7.4). Fund names are filled in. */
const examples = (fund: string) => [
  `What is the latest NAV of ${fund}?`,
  `How has ${fund} changed this week?`,
  `Which days moved more than 1% for ${fund}?`,
  `How volatile was ${fund} over the last 30 days?`,
  "Compare all five funds over 30 days",
  "What is NAV?",
  `Will ${fund} go up next month?`,
];

function AskPageInner() {
  const params = useSearchParams();
  const conv = useConversation();
  const { list, byCode } = useIdentities();
  const { threshold } = useSettings();
  const { state } = useServerState();
  const down = state === "down";
  const [selected, setSelected] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // ?fund= sets the context fund (e.g. "Ask about this fund" on a fund page).
  useEffect(() => {
    const f = Number(params.get("fund"));
    if (SCHEME_CODES.includes(f as (typeof SCHEME_CODES)[number])) setContextFund(f);
  }, [params]);

  const turns = conv.turns;
  // Only answers with numbers have working to show; refusals, explanations and errors don't.
  const hasWorking = (t?: Turn) => t?.status === "done" && t.answer?.kind === "answer" && t.answer.calculation.length > 0;
  const lastAnswered = [...turns].reverse().find(hasWorking);
  // The Working pane follows the chosen answer, falling back to the latest answer that has working.
  const chosen = turns.find((t) => t.id === selected);
  const sel: Turn | undefined = hasWorking(chosen) ? chosen : lastAnswered;

  const send = (q: string) => {
    void askQuestion(q, conv.code, thresholdParam(threshold)).then((t) => hasWorking(t) && setSelected(t.id));
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  };

  const fundName = byCode.get(conv.code)?.short_name ?? "HDFC Mid Cap";
  const chip = <FundPicker code={conv.code} list={list} onPick={setContextFund} />;

  return (
    <div className="page-grid grid gap-8 pt-6 lg:grid-cols-12 lg:pt-10">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-page-title">Ask about the five funds</h1>
          {turns.length > 0 && (
            <button type="button" onClick={clearConversation} className="inline-flex items-center gap-1.5 text-small text-ink-soft hover:text-ink">
              <Trash2 size={16} strokeWidth={1.5} aria-hidden />
              Clear conversation
            </button>
          )}
        </div>

        {turns.length === 0 ? (
          <div className="flex flex-col gap-4">
            <p className="text-body text-ink-soft">
              Answers come from the saved NAVs, with the dates they cover and how they were worked out. NAVWatch won&apos;t predict or give advice.
            </p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {examples(fundName).map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    disabled={down}
                    onClick={() => send(q)}
                    className="h-full w-full rounded-[10px] border border-rule bg-sheet px-4 py-3 text-left text-small hover:border-ink-soft disabled:opacity-50"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="flex flex-col gap-6" aria-label="Conversation" aria-live="polite">
            {turns.map((t) => (
              <li key={t.id} className="flex flex-col gap-3">
                <QuestionLine question={t.question} />
                <div
                  className={`rounded-[12px] transition-shadow lg:cursor-pointer ${sel?.id === t.id && hasWorking(t) ? "lg:ring-2 lg:ring-stamp/40" : ""}`}
                  onClick={() => setSelected(t.id)}
                >
                  <TurnAnswer turn={t} identities={byCode} onSuggest={send} workingClassName="lg:hidden" />
                </div>
                {t.answer?.kind === "answer" && t.answer.calculation.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelected(t.id)}
                    aria-pressed={sel?.id === t.id}
                    className="hidden self-start text-small font-medium text-ink-soft underline underline-offset-[3px] hover:text-ink lg:inline"
                  >
                    {sel?.id === t.id ? "Shown in Working" : "Show working"}
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
        <div ref={endRef} />

        <div className="sticky bottom-16 z-10 bg-paper pb-2 md:bottom-0">
          <QuestionInput onSend={send} disabled={down} placeholder={down ? DOWN_REASON : `Ask about ${fundName}, or any of the five funds`} chip={chip} autoFocus />
        </div>
      </div>

      <aside aria-labelledby="working-title" className="hidden lg:col-span-5 lg:block">
        <div className="sticky top-24 flex max-h-[calc(100vh-8rem)] flex-col gap-3 overflow-y-auto rounded-[10px] border border-rule bg-sheet p-6">
          <h2 id="working-title" className="text-small font-bold tracking-wide text-ink-soft uppercase">
            Working
          </h2>
          {sel?.answer?.kind === "answer" ? (
            <>
              <p className="text-small font-medium">{sel.question}</p>
              <Working answer={sel.answer} />
            </>
          ) : (
            <p className="text-small text-ink-soft">Ask a question and the calculation behind the answer appears here: the entries used, the formula with real values, and the day-by-day table.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

/** Ask (spec 7.4). */
export default function AskPage() {
  return (
    <Suspense>
      <AskPageInner />
    </Suspense>
  );
}
