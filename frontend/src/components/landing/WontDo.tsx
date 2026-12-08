import type { AskResponse } from "@/lib/api-types";
import { RefusalSlip } from "@/components/ui/AnswerCard";

/** "What NAVWatch won't do" (spec 5.7): three real refusals as ledger slips. */
export function WontDo({ refusals }: { refusals: AskResponse[] }) {
  return (
    <section aria-labelledby="wont-title" className="page-grid flex flex-col gap-8 py-16 lg:py-32">
      <h2 id="wont-title" className="text-section">
        It reports what happened. Nothing else.
      </h2>
      <div className="grid gap-8 md:grid-cols-3 md:gap-6">
        {refusals.map((r) => (
          <RefusalSlip key={r.question} question={r.question} message={r.blocks.map((b) => b.sentence).join(" ") || r.text} />
        ))}
      </div>
    </section>
  );
}
