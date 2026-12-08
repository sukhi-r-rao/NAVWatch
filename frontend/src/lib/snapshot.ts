/** Types for public/data/snapshot.json, written nightly by `python -m navwatch.export_snapshot`. */
import type { AskResponse, Change, Freshness } from "./api-types";
import snapshotJson from "../../public/data/snapshot.json";

export interface SnapshotDay {
  date: string;
  date_display: string;
  nav: string;
  nav_display: string;
  prev_nav_display: string | null;
  pct: string | null;
  pct_display: string | null;
  direction: "up" | "down" | "flat";
}

export interface SnapshotFund {
  scheme_code: number;
  short_name: string;
  official_name: string;
  category: string;
  colour: string;
  groww_url: string;
  latest: {
    date: string;
    date_display: string;
    nav: string;
    nav_display: string;
    change_display: string | null;
    direction: "up" | "down" | "flat";
  };
  change_30: Change | null;
  indexed_series: { date: string; indexed: string; indexed_display: string }[];
  daily: SnapshotDay[];
  threshold_lookup: Record<string, { count: number; total_days: number; dates: string[]; sentence: string }>;
  date_range: string | null;
}

export interface Snapshot {
  generated_at: string;
  as_of: string | null;
  freshness: Freshness;
  funds: SnapshotFund[];
  compare: {
    date_range: string | null;
    first_date_display: string | null;
    caption: string;
    funds: { scheme_code: number; points: { date: string; date_display: string; indexed: string; indexed_display: string; nav_display: string }[]; change_30_display: string | null }[];
  };
  examples: AskResponse[];
  refusals: AskResponse[];
  disclaimer: string;
}

/** The snapshot is bundled at build time so the landing page never waits for the backend. */
export const snapshot = snapshotJson as unknown as Snapshot;
