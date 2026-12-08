"use client";

/**
 * Command palette and Ask drawer (spec 7.6) plus the keyboard shortcuts (spec 10):
 * ⌘K / Ctrl+K or "/" opens the palette; "g o", "g c", "g a" go to Overview, Compare, Ask; Esc closes.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Activity, BookOpen, Box, CornerDownLeft, LayoutList, LineChart, MessageSquareText, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SCHEME_CODES, thresholdParam } from "@/lib/api";
import { askQuestion, setContextFund, useConversation } from "@/lib/ask";
import { useIdentities } from "@/lib/identities";
import { useServerState } from "@/lib/server";
import { useSettings } from "@/lib/settings";
import { FundDot } from "@/components/ui/FundChip";
import { DOWN_REASON, FundPicker, QuestionInput } from "./AskInput";
import { QuestionLine, TurnAnswer } from "./AskTurn";

type Ctx = { openPalette: () => void; openAsk: (question?: string) => void };
const CommandCtx = createContext<Ctx>({ openPalette: () => {}, openAsk: () => {} });
export const useCommands = () => useContext(CommandCtx);

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** The fund a page is about, if any, so questions asked from it default to that fund. */
function usePageFund(): number | null {
  const path = usePathname();
  const m = path.match(/^\/app\/fund\/(\d+)/);
  const code = m ? Number(m[1]) : null;
  return code !== null && SCHEME_CODES.includes(code as (typeof SCHEME_CODES)[number]) ? code : null;
}

function Palette({ open, onOpenChange, onAsk }: { open: boolean; onOpenChange: (o: boolean) => void; onAsk: (q: string) => void }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const { list } = useIdentities();
  const { resolvedTheme, setTheme, reduce3d, setReduce3d } = useSettings();
  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };
  const item =
    "flex h-10 cursor-pointer items-center gap-3 rounded-[6px] px-3 text-small outline-none data-[selected=true]:bg-paper data-[disabled=true]:opacity-50";
  const group = "px-1.5 pb-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:text-ink-soft";
  const go = (href: string) => run(() => router.push(href));
  const q = search.trim();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/20 data-[state=open]:animate-[fade-in_160ms_ease-out]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[20%] left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[10px] border border-rule bg-sheet text-ink shadow-float data-[state=open]:animate-[palette-in_160ms_cubic-bezier(0.2,0,0,1)]"
        >
          <Dialog.Title className="sr-only">Ask or jump to</Dialog.Title>
          <Command label="Ask or jump to" loop>
            <Command.Input
              value={search}
              onValueChange={setSearch}
              maxLength={300}
              placeholder="Ask a question, or jump to a page or fund…"
              className="h-12 w-full border-b border-rule bg-transparent px-4 text-body outline-none placeholder:text-ink-soft"
            />
            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto py-1">
              <Command.Empty className="px-4 py-6 text-small text-ink-soft">Nothing matches. Press Enter on “Ask” to ask it as a question.</Command.Empty>
              {q && (
                <Command.Group heading="Ask" className={group}>
                  <Command.Item value={`ask ${q}`} onSelect={() => run(() => onAsk(q))} className={item}>
                    <MessageSquareText size={18} strokeWidth={1.5} aria-hidden className="shrink-0 text-ink-soft" />
                    <span className="truncate">Ask: {q}</span>
                    <CornerDownLeft size={14} strokeWidth={1.5} aria-hidden className="ml-auto shrink-0 text-ink-soft" />
                  </Command.Item>
                </Command.Group>
              )}
              <Command.Group heading="Go to" className={group}>
                <Command.Item value="Overview" keywords={["home", "funds", "dashboard"]} onSelect={() => go("/app")} className={item}>
                  <LayoutList size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  Overview
                  <kbd className="ml-auto text-caption text-ink-soft">g o</kbd>
                </Command.Item>
                <Command.Item value="Compare" onSelect={() => go("/app/compare")} className={item}>
                  <LineChart size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  Compare
                  <kbd className="ml-auto text-caption text-ink-soft">g c</kbd>
                </Command.Item>
                <Command.Item value="Ask page" onSelect={() => go("/app/ask")} className={item}>
                  <MessageSquareText size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  Ask
                  <kbd className="ml-auto text-caption text-ink-soft">g a</kbd>
                </Command.Item>
                <Command.Item value="Status" keywords={["runs", "updates"]} onSelect={() => go("/app/status")} className={item}>
                  <Activity size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  Status
                </Command.Item>
                <Command.Item value="Methodology" keywords={["formula", "how"]} onSelect={() => go("/methodology")} className={item}>
                  <BookOpen size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  Methodology
                </Command.Item>
                {list.map((i) => (
                  <Command.Item key={i.scheme_code} value={i.short_name} keywords={[String(i.scheme_code), i.category]} onSelect={() => go(`/app/fund/${i.scheme_code}`)} className={item}>
                    <span className="inline-flex w-[18px] justify-center">
                      <FundDot colour={i.colour} />
                    </span>
                    {i.short_name}
                    <span className="ml-auto truncate text-caption text-ink-soft">{i.category}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Settings" className={group}>
                <Command.Item value={resolvedTheme === "night" ? "Day ledger theme" : "Night ledger theme"} keywords={["theme", "dark", "light"]} onSelect={() => run(() => setTheme(resolvedTheme === "night" ? "day" : "night"))} className={item}>
                  {resolvedTheme === "night" ? <Sun size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" /> : <Moon size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />}
                  Switch to {resolvedTheme === "night" ? "Day" : "Night"} ledger
                </Command.Item>
                <Command.Item value="Reduce 3D" keywords={["3d", "motion", "webgl"]} onSelect={() => run(() => setReduce3d(!reduce3d))} className={item}>
                  <Box size={18} strokeWidth={1.5} aria-hidden className="text-ink-soft" />
                  {reduce3d ? "Turn Reduce 3D off" : "Turn Reduce 3D on"}
                </Command.Item>
              </Command.Group>
            </Command.List>
            <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-rule px-4 py-2 text-caption text-ink-soft">
              <span><kbd>⌘K</kbd> or <kbd>/</kbd> open</span>
              <span><kbd>g o</kbd> Overview</span>
              <span><kbd>g c</kbd> Compare</span>
              <span><kbd>g a</kbd> Ask</span>
              <span><kbd>Esc</kbd> close</span>
            </p>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A 440 px panel from the right (a bottom sheet on phones) for asking without leaving the page. */
function AskDrawer({ open, onOpenChange, startId }: { open: boolean; onOpenChange: (o: boolean) => void; startId: string | null }) {
  const conv = useConversation();
  const { list, byCode } = useIdentities();
  const { threshold } = useSettings();
  const { state } = useServerState();
  const pageFund = usePageFund();
  const code = pageFund ?? conv.code;
  const turns = startId ? conv.turns.slice(Math.max(0, conv.turns.findIndex((t) => t.id === startId))) : [];
  const bottom = useRef<HTMLDivElement>(null);
  const lastStatus = turns.at(-1)?.status;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [turns.length, lastStatus]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/20" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[85vh] flex-col rounded-t-[16px] border-t border-rule bg-paper text-ink shadow-float data-[state=open]:animate-[sheet-up_200ms_cubic-bezier(0.2,0,0,1)] md:inset-y-0 md:right-0 md:left-auto md:h-full md:w-[440px] md:rounded-none md:border-t-0 md:border-l md:data-[state=open]:animate-[drawer-in_200ms_cubic-bezier(0.2,0,0,1)]"
        >
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-rule px-5">
            <Dialog.Title className="text-body font-bold">Ask</Dialog.Title>
            <Link href="/app/ask" onClick={() => onOpenChange(false)} className="ml-auto text-small text-ink-soft underline underline-offset-[3px] hover:text-ink">
              Open the Ask page
            </Link>
            <Dialog.Close aria-label="Close" className="inline-flex size-9 items-center justify-center rounded-[6px] text-ink-soft hover:bg-sheet hover:text-ink">
              <X size={20} strokeWidth={1.5} aria-hidden />
            </Dialog.Close>
          </div>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5" aria-live="polite">
            {turns.length === 0 && <p className="text-small text-ink-soft">Ask about any of the five funds. Answers show the dates they cover and how they were worked out.</p>}
            {turns.map((t) => (
              <div key={t.id} className="flex flex-col gap-3">
                <QuestionLine question={t.question} />
                <TurnAnswer turn={t} identities={byCode} onSuggest={(s) => void askQuestion(s, code, thresholdParam(threshold))} />
              </div>
            ))}
            <div ref={bottom} />
          </div>
          <div className="shrink-0 border-t border-rule p-3">
            <QuestionInput
              onSend={(s) => void askQuestion(s, code, thresholdParam(threshold))}
              disabled={state === "down"}
              placeholder={state === "down" ? DOWN_REASON : "Ask a follow-up"}
              chip={pageFund ? undefined : <FundPicker code={conv.code} list={list} onPick={setContextFund} />}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function CommandLayer({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [startId, setStartId] = useState<string | null>(null);
  const conv = useConversation();
  const pageFund = usePageFund();
  const { threshold } = useSettings();

  const openAsk = useCallback(
    (question?: string) => {
      setDrawer(true);
      if (question) void askQuestion(question, pageFund ?? conv.code, thresholdParam(threshold), setStartId);
    },
    [conv.code, pageFund, threshold],
  );

  // Keyboard shortcuts.
  const pendingG = useRef<number>(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector("[role=dialog]")) return;
      if (e.key === "/") {
        e.preventDefault();
        setPalette(true);
        return;
      }
      const now = Date.now();
      if (e.key === "g") {
        pendingG.current = now;
        return;
      }
      if (now - pendingG.current < 1000) {
        const href = e.key === "o" ? "/app" : e.key === "c" ? "/app/compare" : e.key === "a" ? "/app/ask" : null;
        pendingG.current = 0;
        if (href) {
          e.preventDefault();
          router.push(href);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const value = useMemo<Ctx>(() => ({ openPalette: () => setPalette(true), openAsk }), [openAsk]);

  return (
    <CommandCtx.Provider value={value}>
      {children}
      <Palette open={palette} onOpenChange={setPalette} onAsk={(q) => openAsk(q)} />
      <AskDrawer open={drawer} onOpenChange={setDrawer} startId={startId} />
    </CommandCtx.Provider>
  );
}
