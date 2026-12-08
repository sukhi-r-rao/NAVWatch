"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Identity } from "./api-types";
import { thresholdParam } from "./api";
import { useOverview } from "./server";
import { useSettings } from "./settings";

const noop = () => () => {};

/**
 * Fund names and colours, from the live overview (or last night's snapshot), in fund order.
 * Empty until hydration has finished: the data may already be cached by then (another component
 * fetched it), and rendering it during hydration would not match the server HTML.
 */
export function useIdentities(): { list: Identity[]; byCode: Map<number, Identity> } {
  const { threshold } = useSettings();
  const { data } = useOverview(thresholdParam(threshold));
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  return useMemo(() => {
    const list = (hydrated && data?.funds.map((f) => f.identity)) || [];
    return { list, byCode: new Map(list.map((i) => [i.scheme_code, i])) };
  }, [data, hydrated]);
}
