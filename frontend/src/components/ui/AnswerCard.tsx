"use client";

import { BookOpen, ChevronRight } from "lucide-react";
import type { AskResponse } from "@/lib/api-types";
import { StampMark } from "./StampMark";
import { Tex } from "./Tex";
import { DateRangeCaption, Disclaimer } from "./Text";

const TYPE_LABEL: Record<string, string> = {
  change: "Change",
  latest_nav: "Latest NAV",
  knowledge: "Explanation",
  risk: "Past 30 days",
  compare: "Comparison",
  threshold: "Alert threshold",
};

function Latex({ src }: { src: string }) {
  return <Tex src={src} className="py-1 text-body" />;
}

/** The "Show calculation" content: entries, formula (KaTeX) and the day-by-day table. */
export function Working({ answer }: { answer: AskResponse }) {
  if (!answer.calculation.length) return <p className="text-small text-ink-soft">This answer has no numbers to work out.</p>;
  return (
    <div className="flex flex-col gap-6">
      {answer.calculation.map((c, i) => (
        <section key={i} className="flex flex-col gap-2">
          {answer.calculation.length > 1 && <h4 className="text-small font-bold">{c.fund}</h4>}
          <ul className="flex flex-col gap-1 text-small">
            {c.entries.map((e, j) => (
              <li key={j}>{e}</li>
            ))}
          </ul>
          {c.formula_latex && <Latex src={c.formula_latex} />}
          {c.rows && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-small">
                <caption className="pb-1 text-left text-caption text-ink-soft">{c.rows.title}</caption>
                <thead>
                  <tr className="border-b border-ink">
                    {c.rows.columns.map((h, k) => (
                      <th key={h} scope="col" className={`h-8 px-2 font-medium text-ink-soft ${k === 0 ? "text-left" : "text-right"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.rows.map((r, k) => (
                    <tr key={k} className="h-9 border-b border-rule">
                      {r.map((cell, m) => (
                        <td key={m} className={`px-2 tabular-nums ${m === 0 ? "text-left nowrap" : "text-right"}`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/** Answer card (spec 9.6). Shows only backend text; the calculation is collapsible. */
export function AnswerCard({
  answer,
  calculationOpen = false,
  showWorkingInline = true,
  fundName,
  workingClassName = "",
}: {
  answer: AskResponse;
  calculationOpen?: boolean;
  showWorkingInline?: boolean;
  fundName?: string;
  /** Extra classes for the inline "Show calculation" section (e.g. hide it where a Working pane shows it). */
  workingClassName?: string;
}) {
  const label = (answer.question_type && TYPE_LABEL[answer.question_type]) || "Answer";
  const explanation = answer.question_type === "knowledge";
  return (
    <article className="flex flex-col gap-4 rounded-[10px] border border-rule bg-sheet p-6 md:p-8">
      <p className="text-small text-ink-soft">
        {fundName ? `${fundName}, ` : ""}
        {label}
      </p>
      {answer.blocks.map((b, i) =>
        explanation ? (
          // Knowledge answers are a paragraph of explanation, not a figure: body text, with its source.
          <div key={i} className="flex flex-col gap-2">
            <p className="max-w-[68ch] whitespace-pre-line text-body">{b.sentence}</p>
            {b.source && (
              <p className="inline-flex items-center gap-1.5 text-caption text-ink-soft">
                <BookOpen size={14} strokeWidth={1.5} aria-hidden />
                Source: {b.source}
              </p>
            )}
          </div>
        ) : (
          <div key={i} className="flex flex-col gap-1">
            <p className="whitespace-pre-line text-[18px] leading-7 font-medium">{b.sentence}</p>
            <DateRangeCaption range={b.date_range} />
          </div>
        ),
      )}
      {answer.tables.map((t, i) => (
        <div key={i} className="overflow-x-auto">
          <table className="w-full border-collapse text-small">
            <caption className="pb-1 text-left text-caption text-ink-soft">{t.title}</caption>
            <thead>
              <tr className="border-b border-ink">
                {t.columns.map((h, k) => (
                  <th key={h} scope="col" className={`h-8 px-2 font-medium text-ink-soft ${k === 0 || k === 4 ? "text-left" : "text-right"}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, k) => (
                <tr key={k} className="h-10 border-b border-rule">
                  {r.map((cell, m) => (
                    <td key={m} className={`px-2 tabular-nums ${m === 0 || m === 4 ? "text-left nowrap" : "text-right"}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {showWorkingInline && answer.calculation.length > 0 && (
        <details open={calculationOpen} className={`group border-t border-rule pt-4 ${workingClassName}`}>
          <summary className="flex cursor-pointer list-none items-center gap-1 font-medium">
            <ChevronRight size={18} strokeWidth={1.5} aria-hidden className="transition-transform duration-200 group-open:rotate-90" />
            Show calculation
          </summary>
          <div className="mt-3 rounded-[6px] bg-paper p-4">
            <Working answer={answer} />
          </div>
        </details>
      )}
      <Disclaimer italic className="text-[12px] leading-4 text-ink-soft" />
    </article>
  );
}

/** Refusal slip (spec 9.7): on paper, dashed rule border, "Not answered" stamp, one suggested question. */
export function RefusalSlip({
  question,
  message,
  suggested,
  onSuggest,
  stampStyle,
}: {
  question?: string;
  message: string;
  suggested?: string | null;
  onSuggest?: (q: string) => void;
  stampStyle?: React.CSSProperties;
}) {
  return (
    <article className="relative flex flex-col gap-3 rounded-[10px] border border-dashed border-rule bg-paper px-6 pb-6 pt-7">
      <StampMark className="absolute -top-3.5 right-4" style={stampStyle} />
      {question && <p className="pr-32 text-[18px] leading-7 font-bold">{question}</p>}
      <p className="text-body text-ink-soft">{message}</p>
      {suggested && onSuggest && (
        <button
          type="button"
          onClick={() => onSuggest(suggested)}
          className="self-start rounded-[6px] border border-rule bg-sheet px-3 py-2 text-left text-small hover:bg-paper"
        >
          Try: {suggested}
        </button>
      )}
      <Disclaimer italic className="text-[12px] leading-4 text-ink-soft" />
    </article>
  );
}
