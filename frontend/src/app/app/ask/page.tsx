"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Activity, BellRing, BookOpen, CalendarDays, GitCompareArrows, History, ShieldCheck, SquarePen, TrendingUp, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { SCHEME_CODES, thresholdParam } from "@/lib/api";
import { askQuestion, newChat, setContextFund, useChats, useConversation } from "@/lib/ask";
import { useIdentities } from "@/lib/identities";
import { useServerState } from "@/lib/server";
import { useSettings } from "@/lib/settings";
import { QuestionLine, TurnAnswer } from "@/components/app/AskTurn";
import { DOWN_REASON, FundPicker, QuestionInput } from "@/components/app/AskInput";
import { ChatHistory } from "@/components/app/ChatHistory";
import { WordmarkStamp } from "@/components/ui/StampMark";
import { Disclaimer } from "@/components/ui/Text";

/** One question of each type (latest NAV, change, threshold, risk, compare, knowledge), plus one that
 * shows a refusal (spec 7.4). Fund names are filled in. */
const examples = (fund: string) => [
  { icon: CalendarDays, text: `What is the latest NAV of ${fund}?` },
  { icon: TrendingUp, text: `How has ${fund} changed this week?` },
  { icon: BellRing, text: `Which days moved more than 1% for ${fund}?` },
  { icon: Activity, text: `How volatile was ${fund} over the last 30 days?` },
  { icon: GitCompareArrows, text: "Compare all five funds over 30 days" },
  { icon: BookOpen, text: "What is NAV?" },
  { icon: ShieldCheck, text: `Will ${fund} go up next month?` },
];

function AskPageInner() {
  const params = useSearchParams();
  const conv = useConversation();
  const chats = useChats();
  const { list, byCode } = useIdentities();
  const { threshold } = useSettings();
  const { state } = useServerState();
  const down = state === "down";
  const [historyOpen, setHistoryOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // ?fund= sets the context fund (e.g. "Ask about this fund" on a fund page).
  useEffect(() => {
    const f = Number(params.get("fund"));
    if (SCHEME_CODES.includes(f as (typeof SCHEME_CODES)[number])) setContextFund(f);
  }, [params]);

  const turns = conv.turns;
  const lastStatus = turns[turns.length - 1]?.status;
  // Follow the newest message (and its answer when it arrives).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (!turns.length) el.scrollTop = 0;
    else el.querySelector("[data-last]")?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [conv.id, turns.length, lastStatus]);

  const send = (q: string) => void askQuestion(q, conv.code, thresholdParam(threshold));
  const fundName = byCode.get(conv.code)?.short_name ?? "HDFC Mid Cap";

  return (
    <div className="flex h-full min-h-0">
      <aside className="hidden w-64 shrink-0 border-r border-rule bg-sheet lg:block">
        <ChatHistory chats={chats} activeId={conv.id} />
      </aside>

      <section aria-label="Chat" className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 px-3">
          <Dialog.Root open={historyOpen} onOpenChange={setHistoryOpen}>
            <Dialog.Trigger asChild>
              <button type="button" aria-label="Chat history" className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-ink-soft hover:bg-sheet hover:text-ink lg:hidden">
                <History size={20} strokeWidth={1.5} aria-hidden />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
              <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[min(86vw,320px)] flex-col border-r border-rule bg-sheet text-ink shadow-float">
                <div className="flex h-14 shrink-0 items-center justify-between px-4">
                  <Dialog.Title className="text-small font-semibold">Chat history</Dialog.Title>
                  <Dialog.Close aria-label="Close" className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-ink-soft hover:text-ink">
                    <X size={20} strokeWidth={1.5} aria-hidden />
                  </Dialog.Close>
                </div>
                <div className="min-h-0 flex-1">
                  <ChatHistory chats={chats} activeId={conv.id} onPick={() => setHistoryOpen(false)} />
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <h1 className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold" style={{ fontFamily: "var(--font-inter)" }}>
            {chats.find((c) => c.id === conv.id)?.title ?? "New chat"}
          </h1>
          {conv.id && (
            <button type="button" onClick={newChat} aria-label="New chat" className="flex size-10 cursor-pointer items-center justify-center rounded-lg text-ink-soft hover:bg-sheet hover:text-ink lg:hidden">
              <SquarePen size={20} strokeWidth={1.5} aria-hidden />
            </button>
          )}
        </div>

        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          {turns.length === 0 ? (
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-6 px-4 py-6 text-center">
              <span className="rise shrink-0">
                <WordmarkStamp size={64} />
              </span>
              <div className="rise flex flex-col gap-2">
                <h2 className="text-section">What would you like to know?</h2>
                <p className="mx-auto max-w-[52ch] text-small text-ink-soft">
                  Answers come from the saved NAVs, with the dates they cover and how they were worked out. NAVWatch won&apos;t predict or give advice.
                </p>
              </div>
              <ul className="rise grid w-full gap-2 text-left sm:grid-cols-2">
                {examples(fundName).map(({ icon: Icon, text }, i) => (
                  <li key={text} className={i === 6 ? "sm:col-span-2" : ""}>
                    <button
                      type="button"
                      disabled={down}
                      onClick={() => send(text)}
                      className="card card-hover flex h-full w-full cursor-pointer items-start gap-3 px-4 py-3 text-left text-small disabled:opacity-50"
                    >
                      <Icon size={18} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 text-stamp" />
                      {text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6" aria-label="Conversation" aria-live="polite">
              {turns.map((t, i) => (
                <li key={t.id} data-last={i === turns.length - 1 || undefined} className="flex scroll-mt-4 flex-col gap-4">
                  <QuestionLine question={t.question} />
                  <div className="flex gap-3">
                    <span aria-hidden className="mt-1 hidden shrink-0 sm:block">
                      <WordmarkStamp size={32} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <TurnAnswer turn={t} identities={byCode} onSuggest={send} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pt-2 pb-3">
          <QuestionInput
            onSend={send}
            disabled={down}
            placeholder={down ? DOWN_REASON : `Message NAVWatch about ${fundName} or any fund`}
            chip={<FundPicker code={conv.code} list={list} onPick={setContextFund} />}
            autoFocus
          />
          <p className="mt-2 flex flex-wrap justify-center gap-x-1.5 text-center text-caption text-ink-soft">
            <Disclaimer className="text-caption" />
            <span>Not investment advice.</span>
          </p>
        </div>
      </section>
    </div>
  );
}

/** Ask (spec 7.4), laid out as a chat: history on the left, the conversation, the input at the bottom. */
export default function AskPage() {
  return (
    <Suspense>
      <AskPageInner />
    </Suspense>
  );
}
