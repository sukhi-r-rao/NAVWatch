/** Shared layout for Scene B (frontend spec 6.2) and its SVG poster. */
import type { SnapshotDay } from "@/lib/snapshot";

export const COL = { width: 0.22, gap: 0.1, depth: 0.22, unitsPerPct: 0.5 };
export const FIELD_YAW = -0.55;
export const FIELD_PITCH = 0.36;

export type FieldDay = SnapshotDay & { pct: string; pct_display: string };

/** Days that have a change from the previous entry (the first saved entry has none). */
export const fieldDays = (daily: SnapshotDay[]) => daily.filter((d): d is FieldDay => d.pct !== null && d.pct_display !== null);

/** Column x positions, centred on 0. */
export const colX = (i: number, n: number) => (i - (n - 1) / 2) * (COL.width + COL.gap);

/** Column height in scene units. Geometry only: which days cross comes from the backend's lookup. */
export const colHeight = (d: FieldDay) => Math.max(0.015, Math.abs(Number(d.pct)) * COL.unitsPerPct);

/** Tooltip text built from backend display strings only. */
export const dayLabel = (d: FieldDay) => `${d.date_display}, ${d.nav_display}, ${d.pct_display} from the previous entry`;

/** Snapshot lookup keys are "0.1" … "5.0". */
export const thresholdKey = (t: number) => t.toFixed(1);
