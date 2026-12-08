"use client";

/**
 * Saved chats for Ask (the Ask page and the Ask drawer share them).
 * Chats are kept in this browser (localStorage) so the history survives a reload; nothing is sent
 * anywhere except each question to POST /api/ask. Answers are shown exactly as the backend returns them.
 */
import { useMemo, useSyncExternalStore } from "react";
import type { AskResponse } from "./api-types";
import { ApiError, apiPost, DEFAULT_FUND } from "./api";

export const MAX_QUESTION = 300;
const MAX_CHATS = 40;

export type Turn = {
  id: string;
  question: string;
  code: number;
  status: "pending" | "done" | "error";
  answer?: AskResponse;
  error?: string;
};

export type Chat = { id: string; title: string; updatedAt: number; code: number; turns: Turn[] };

/** activeId null = a new, still empty chat. `code` is the fund that new chat is about. */
type State = { activeId: string | null; code: number; chats: Chat[] };

const KEY = "navwatch-chats";
const OLD_KEY = "navwatch-ask"; // the earlier single conversation, kept per tab
const EMPTY: State = { activeId: null, code: DEFAULT_FUND, chats: [] };
let state: State | null = null;
const listeners = new Set<() => void>();

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const titleFrom = (q: string) => (q.length > 48 ? `${q.slice(0, 47).trimEnd()}…` : q);
// A question still waiting when the page closed never got its answer; drop it.
const settled = (turns: Turn[]) => turns.filter((t) => t.status !== "pending");

function load(): State {
  if (state) return state;
  state = EMPTY;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as State;
      const chats = (saved.chats ?? []).map((c) => ({ ...c, turns: settled(c.turns ?? []) })).filter((c) => c.turns.length);
      state = { activeId: chats.some((c) => c.id === saved.activeId) ? saved.activeId : null, code: saved.code ?? DEFAULT_FUND, chats };
    } else {
      const old = sessionStorage.getItem(OLD_KEY);
      const turns = old ? settled((JSON.parse(old) as { turns?: Turn[] }).turns ?? []) : [];
      if (turns.length) {
        const chat = { id: newId(), title: titleFrom(turns[0].question), updatedAt: Date.now(), code: turns[0].code, turns };
        state = { activeId: chat.id, code: chat.code, chats: [chat] };
      }
    }
  } catch {}
  return state;
}

function save(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

function useStore(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    () => EMPTY,
  );
}

/** The chat that is open now (empty for a new chat). */
export function useConversation(): { id: string | null; code: number; turns: Turn[] } {
  const s = useStore();
  return useMemo(() => {
    const chat = s.chats.find((c) => c.id === s.activeId);
    return chat ? { id: chat.id, code: chat.code, turns: chat.turns } : { id: null, code: s.code, turns: [] };
  }, [s]);
}

/** All saved chats, most recently used first. */
export function useChats(): Chat[] {
  const s = useStore();
  return useMemo(() => [...s.chats].sort((a, b) => b.updatedAt - a.updatedAt), [s]);
}

export function newChat() {
  const s = load();
  const current = s.chats.find((c) => c.id === s.activeId);
  save({ ...s, activeId: null, code: current?.code ?? s.code });
}

export function selectChat(id: string) {
  save({ ...load(), activeId: id });
}

export function deleteChat(id: string) {
  const s = load();
  save({ ...s, activeId: s.activeId === id ? null : s.activeId, chats: s.chats.filter((c) => c.id !== id) });
}

export function setContextFund(code: number) {
  const s = load();
  const current = s.chats.find((c) => c.id === s.activeId);
  if ((current?.code ?? s.code) === code) return;
  save({ ...s, code, chats: s.chats.map((c) => (c.id === s.activeId ? { ...c, code } : c)) });
}

/** The answer may arrive after the user has switched chats, so the turn is found wherever it is. */
function patch(turnId: string, p: Partial<Turn>) {
  const s = load();
  save({ ...s, chats: s.chats.map((c) => ({ ...c, turns: c.turns.map((t) => (t.id === turnId ? { ...t, ...p } : t)) })) });
}

/** Ask the backend; the turn is added at once (pending) and filled in when the answer arrives. */
export async function askQuestion(question: string, code: number, threshold: string, onStart?: (id: string) => void): Promise<Turn> {
  const q = question.trim().slice(0, MAX_QUESTION);
  const turn: Turn = { id: newId(), question: q, code, status: "pending" };
  const s = load();
  const current = s.chats.find((c) => c.id === s.activeId);
  const chat: Chat = current
    ? { ...current, code, updatedAt: Date.now(), turns: [...current.turns, turn] }
    : { id: newId(), title: titleFrom(q), updatedAt: Date.now(), code, turns: [turn] };
  const chats = [chat, ...s.chats.filter((c) => c.id !== chat.id)].slice(0, MAX_CHATS);
  save({ activeId: chat.id, code, chats });
  onStart?.(turn.id);
  try {
    const answer = await apiPost<AskResponse>("/api/ask", { question: q, selected_scheme_code: code, threshold: Number(threshold) });
    patch(turn.id, { status: "done", answer });
    return { ...turn, status: "done", answer };
  } catch (e) {
    const error = e instanceof ApiError ? e.message : "Couldn't reach the data server.";
    patch(turn.id, { status: "error", error });
    return { ...turn, status: "error", error };
  }
}
