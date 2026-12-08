"use client";

import { useEffect, useState } from "react";
import { API_URL } from "./api";
import type { Snapshot } from "./snapshot";

/** Newer = a later NAV date, or the same date saved more recently. ISO strings compare correctly. */
function isNewer(live: Snapshot, current: Snapshot) {
  const a = live.freshness, b = current.freshness;
  return (a.as_of ?? "") > (b.as_of ?? "") || ((a.as_of ?? "") === (b.as_of ?? "") && (a.saved_at ?? "") > (b.saved_at ?? ""));
}

/**
 * Render straight away from the snapshot bundled at build time, then ask the live API for today's
 * data and swap it in if it is newer. If the API is asleep or unreachable the bundled snapshot stays.
 */
export function useLiveSnapshot(initial: Snapshot): Snapshot {
  const [data, setData] = useState(initial);
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    fetch(`${API_URL}/api/snapshot`, { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Snapshot>) : null))
      .then((live) => {
        if (live?.funds?.length && isNewer(live, initial)) setData(live);
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [initial]);
  return data;
}
