"use client";

import type { Identity } from "@/lib/api-types";
import type { Turn } from "@/lib/ask";
import { AnswerCard, RefusalSlip } from "@/components/ui/AnswerCard";
import { Skeleton } from "@/components/ui/Skeleton";

/** One answer in the conversation: skeleton while waiting, then the Answer card or Refusal slip. */
export function TurnAnswer({
  turn,
  identities,
  onSuggest,
  workingClassName,
}: {
  turn: Turn;
  identities: Map<number, Identity>;
  onSuggest?: (q: string) => void;
  workingClassName?: string;
}) {
  if (turn.status === "pending") return <Skeleton rows={3} label="Working out the answer" />;
  if (turn.status === "error" || !turn.answer)
    return (
      <p role="alert" className="rounded-2xl border border-dashed border-rule bg-paper p-5 text-body text-ink-soft">
        {turn.error ?? "Something went wrong. Try asking again."}
      </p>
    );
  const a = turn.answer;
  const fundName = a.scheme_codes.length === 1 ? identities.get(a.scheme_codes[0])?.short_name : undefined;
  // The answer replaces its skeleton with a 160 ms fade (spec 10).
  return (
    <div className="animate-[fade-in_160ms_ease-out]">
      {a.kind === "refusal" ? (
        <RefusalSlip message={a.blocks.map((b) => b.sentence).join(" ")} suggested={a.suggested_question} onSuggest={onSuggest} />
      ) : (
        <AnswerCard answer={a} fundName={fundName} workingClassName={workingClassName} />
      )}
    </div>
  );
}

/** The user's question, as a right-aligned bubble. */
export function QuestionLine({ question }: { question: string }) {
  return (
    <p className="self-end max-w-[85%] rounded-3xl rounded-br-lg bg-surface px-4 py-2.5 text-body text-ink whitespace-pre-line break-words">{question}</p>
  );
}
