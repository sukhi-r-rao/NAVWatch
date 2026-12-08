"use client";

import * as Popover from "@radix-ui/react-popover";
import { ArrowUp, Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { Identity } from "@/lib/api-types";
import { MAX_QUESTION } from "@/lib/ask";
import { FundDot } from "@/components/ui/FundChip";

export const DOWN_REASON = "Couldn't reach the data server. Questions are unavailable until it's back.";

/** "About: HDFC Mid Cap" chip in the input; opens a fund picker. */
export function FundPicker({ code, list, onPick }: { code: number; list: Identity[]; onPick: (c: number) => void }) {
  const current = list.find((i) => i.scheme_code === code);
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-rule bg-paper px-2.5 text-small hover:border-ink-soft"
          aria-label={`Question is about ${current?.short_name ?? "a fund"}. Change fund`}
        >
          {current && <FundDot colour={current.colour} />}
          About: {current?.short_name ?? "…"}
          <ChevronDown size={14} strokeWidth={1.5} aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 w-64 card p-1.5 text-ink shadow-float">
          <ul role="listbox" aria-label="Fund">
            {list.map((i) => (
              <li key={i.scheme_code}>
                <Popover.Close asChild>
                  <button
                    type="button"
                    role="option"
                    aria-selected={i.scheme_code === code}
                    onClick={() => onPick(i.scheme_code)}
                    className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-small hover:bg-paper"
                  >
                    <FundDot colour={i.colour} />
                    {i.short_name}
                    {i.scheme_code === code && <Check size={16} strokeWidth={1.5} aria-hidden className="ml-auto" />}
                  </button>
                </Popover.Close>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Auto-growing question box: Enter sends, Shift+Enter adds a line; counter after 250 characters. */
export function QuestionInput({
  onSend,
  disabled,
  placeholder,
  chip,
  autoFocus,
}: {
  onSend: (q: string) => void;
  disabled: boolean;
  placeholder: string;
  chip?: ReactNode;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (disabled || !text.trim()) return;
    onSend(text);
    setText("");
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <form onSubmit={send} className="flex flex-col gap-2 rounded-3xl border border-rule bg-sheet p-3 shadow-float transition-colors focus-within:border-stamp">
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <textarea
        id="question"
        ref={ref}
        rows={1}
        value={text}
        maxLength={MAX_QUESTION}
        disabled={disabled}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        className="min-h-10 w-full resize-none bg-transparent px-1 py-2 text-body outline-none placeholder:text-ink-soft disabled:cursor-not-allowed"
      />
      <div className="flex items-center gap-3">
        {chip}
        {text.length > 250 && (
          <span className="ml-auto text-caption text-ink-soft tabular-nums" aria-live="polite">
            {text.length}/{MAX_QUESTION}
          </span>
        )}
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="Ask"
          className={`${text.length > 250 ? "" : "ml-auto"} inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-ink disabled:cursor-default disabled:opacity-40`}
        >
          <ArrowUp size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </form>
  );
}
