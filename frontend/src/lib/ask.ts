"use client";

/**
 * The Ask conversation (spec 7.4, 7.6), shared by the Ask page and the Ask drawer so a question asked
 * from the command palette also appears on /app/ask. Kept for the browser tab only (sessionStorage).
 * Answers are the backend's POST /api/ask responses, shown as returned.
 */
import { useSyncExternalStore } from "react";
import type { AskResponse } from "./api-types";
import { ApiError, apiPost, DEFAULT_FUND } from "./api";

export const MAX_QUESTION = 300;

export type Turn = {
  id: string;
  question: string;
  code: number;
  status: "pending" | "done" | "error";
  answer?: AskResponse;
  error?: string;
};

export type Conversation = { code: number; turns: Turn[] };

const KEY = "navwatch-ask";
const EMPTY: Conversation = { code: DEFAULT_FUND, turns: [] };
let conv: Conversation | null = null;
const listeners = new Set<() => void>();

function load(): Conversation {
  if (conv) return conv;
  conv = EMPTY;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Conversation;
      // A question still waiting when the page closed never got its answer; drop it.
      conv = { code: saved.code ?? DEFAULT_FUND, turns: (saved.turns ?? []).filter((t) => t.status !== "pending") };
    }
  } catch {}
  return conv;
}

function save(next: Conversation) {
  conv = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

function patch(id: string, p: Partial<Turn>) {
  const c = load();
  save({ ...c, turns: c.turns.map((t) => (t.id === id ? { ...t, ...p } : t)) });
}

export function useConversation(): Conversation {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    load,
    () => EMPTY,
  );
}

export function setContextFund(code: number) {
  const c = load();
  if (c.code !== code) save({ ...c, code });
}

export function clearConversation() {
  save({ ...load(), turns: [] });
}

/** Ask the backend; the turn is added at once (pending) and filled in when the answer arrives. */
export async function askQuestion(question: string, code: number, threshold: string, onStart?: (id: string) => void): Promise<Turn> {
  const q = question.trim().slice(0, MAX_QUESTION);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const turn: Turn = { id, question: q, code, status: "pending" };
  const c = load();
  save({ ...c, turns: [...c.turns, turn] });
  onStart?.(id);
  try {
    const answer = await apiPost<AskResponse>("/api/ask", { question: q, selected_scheme_code: code, threshold: Number(threshold) });
    patch(id, { status: "done", answer });
    return { ...turn, status: "done", answer };
  } catch (e) {
    const error = e instanceof ApiError ? e.message : "Couldn't reach the data server.";
    patch(id, { status: "error", error });
    return { ...turn, status: "error", error };
  }
}
