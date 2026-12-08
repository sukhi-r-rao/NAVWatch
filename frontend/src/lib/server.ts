"use client";

/**
 * Server state and data loading for app pages (frontend spec 7.7).
 *  - ok:      the API answered.
 *  - waking:  a request has taken over 4 s (Render cold start); pages show last night's snapshot meanwhile.
 *  - down:    the request failed after retries or 75 s; pages keep showing the snapshot.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Compare, FundDetail, Overview, Status } from "./api-types";
import { apiGet } from "./api";

export type ServerState = "ok" | "waking" | "down";

let state: ServerState = "ok";
let wakingSince: number | null = null;
const listeners = new Set<() => void>();

function setState(next: ServerState) {
  if (next === state) return;
  state = next;
  wakingSince = next === "waking" ? Date.now() : next === "ok" ? null : wakingSince;
  listeners.forEach((l) => l());
}

export function useServerState(): { state: ServerState; wakingSince: number | null } {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => "ok" as ServerState,
  );
  return { state: s, wakingSince };
}

export interface AppSnapshot {
  generated_at: string;
  threshold: string;
  overview: Overview;
  funds: Record<string, FundDetail>;
  compare: Compare;
  status: Status;
}

/** Fetched only when needed, so it never weighs on a page that the API serves quickly. */
function useAppSnapshot(enabled: boolean) {
  return useQuery({
    queryKey: ["app-snapshot"],
    queryFn: async () => {
      const r = await fetch("/data/app-snapshot.json");
      if (!r.ok) throw new Error("No snapshot");
      return (await r.json()) as AppSnapshot;
    },
    enabled,
    staleTime: Infinity,
    retry: 1,
  });
}

export type Source = "live" | "snapshot";

/**
 * Load one API resource. While the server is slow or unreachable, returns the matching part of
 * last night's snapshot instead, with `source: "snapshot"` so the page can label it.
 */
export function useAppData<T>(key: unknown[], path: string, fromSnapshot: (s: AppSnapshot) => T | undefined) {
  const q = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiGet<T>(path, signal),
    retry: 2,
    retryDelay: (n) => 1500 * (n + 1),
    placeholderData: (prev) => prev,
  });

  // "Waiting" covers fetching and paused: TanStack Query pauses retries while the tab is hidden
  // or the device is offline, and a paused request must not leave the page blank.
  const waiting = q.data === undefined && q.fetchStatus !== "idle";
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (waiting) slowTimer.current = setTimeout(() => setState("waking"), 4000);
    return () => {
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, [waiting]);
  useEffect(() => {
    if (q.isSuccess) setState("ok");
    else if (q.isError) setState("down");
    // A request that already failed (e.g. connection refused) and is now paused, or a device that is
    // offline, means the server can't be reached. A cold start hangs rather than failing.
    else if (q.fetchStatus === "paused" && (q.failureCount > 0 || (typeof navigator !== "undefined" && !navigator.onLine))) setState("down");
  }, [q.isSuccess, q.isError, q.fetchStatus, q.failureCount, q.dataUpdatedAt]);

  const { state: server } = useServerState();
  // Fall back to last night's snapshot as soon as the server is slow, a request has failed once,
  // or retries are paused; the live data replaces it the moment it arrives.
  const needSnapshot = q.data === undefined && (server !== "ok" || q.failureCount > 0 || q.fetchStatus === "paused");
  const snap = useAppSnapshot(needSnapshot);
  const fallback = needSnapshot && snap.data ? fromSnapshot(snap.data) : undefined;

  return {
    data: (q.data ?? fallback) as T | undefined,
    source: (q.data !== undefined ? "live" : fallback !== undefined ? "snapshot" : "live") as Source,
    isLoading: q.data === undefined && fallback === undefined && !q.isError,
    isPlaceholder: q.isPlaceholderData,
    error: q.data === undefined && fallback === undefined ? q.error : null,
    snapshotDate: snap.data?.overview.freshness.as_of_display ?? null,
  };
}

/** "Try again" after the server was unreachable: refetch everything. */
export function useRetryAll() {
  const qc = useQueryClient();
  return () => {
    setState("ok");
    void qc.refetchQueries({ predicate: (q) => q.queryKey[0] !== "app-snapshot" });
  };
}

// Shared resource hooks ------------------------------------------------------------------------

export const useOverview = (t: string) =>
  useAppData<Overview>(["overview", t], `/api/overview?threshold=${t}`, (s) => s.overview);

export const useFund = (code: number, t: string) =>
  useAppData<FundDetail>(["fund", code, t], `/api/funds/${code}?threshold=${t}`, (s) => s.funds[String(code)]);

export const useCompare = (t: string) =>
  useAppData<Compare>(["compare", t], `/api/compare?threshold=${t}`, (s) => s.compare);

export const useStatus = () => useAppData<Status>(["status"], "/api/status", (s) => s.status);
