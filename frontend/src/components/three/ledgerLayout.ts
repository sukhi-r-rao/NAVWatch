/**
 * Shared layout for Scene A (the ledger ribbons) and its SVG poster (frontend spec 6.1, 15.1).
 * Positions come from the backend's indexed series; this file only maps them to scene units.
 */
import type { SnapshotFund } from "@/lib/snapshot";

export const PAGE = { width: 8, depth: 5, ruleStep: 0.25, marginX: -3.3 };
export const RIBBON = { xMin: -3.6, xMax: 3.6, radius: 0.035, base: 0.45, scale: 0.15 };
export const FUND_Z = [-1.6, -0.8, 0, 0.8, 1.6];
export const GROUP_YAW = -0.34;
export const GROUP_PITCH = 0.44;
export const DRAW = { startDelay: 0.25, stagger: 0.12, duration: 1.6, ring: 0.4 };

/** Total time until every ribbon and its "tonight's entry" ring has finished (seconds). */
export const DRAW_TOTAL = DRAW.startDelay + DRAW.stagger * 4 + DRAW.duration + DRAW.ring;

export type Vec3 = [number, number, number];

/** Ribbon control points for one fund: one evenly spaced point per trading day. */
export function ribbonPoints(fund: SnapshotFund, index: number): Vec3[] {
  const s = fund.indexed_series;
  const n = s.length;
  const z = FUND_Z[index] ?? 0;
  return s.map((p, i) => [
    n === 1 ? 0 : RIBBON.xMin + ((RIBBON.xMax - RIBBON.xMin) * i) / (n - 1),
    RIBBON.base + (Number(p.indexed) - 100) * RIBBON.scale, // a fund below its start still stays above the page
    z,
  ]);
}

/** Centripetal-ish Catmull–Rom sampling in 2D (x, y) used by the SVG poster. */
export function smooth(points: [number, number][], sub = 8): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, points.length - 1)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      const f = (k: 0 | 1) =>
        0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Perspective projection matching the prototype's camera (yaw, pitch, distance, focal length). */
export function project(
  [x, y, z]: Vec3,
  { yaw = GROUP_YAW, pitch = GROUP_PITCH, W, H, dist = 9.5, f, cy = 0.6 }: { yaw?: number; pitch?: number; W: number; H: number; dist?: number; f: number; cy?: number },
): [number, number] {
  const cx = x * Math.cos(yaw) + z * Math.sin(yaw);
  const cz = -x * Math.sin(yaw) + z * Math.cos(yaw);
  const py = y * Math.cos(pitch) - cz * Math.sin(pitch);
  const dz = y * Math.sin(pitch) + cz * Math.cos(pitch);
  const s = f / (dist - dz);
  return [W / 2 + cx * s, H * cy - py * s];
}

/** Hover / tap label text, built only from snapshot display strings. */
export function ribbonLabel(fund: SnapshotFund): string {
  const c = fund.change_30;
  return c ? `${fund.short_name}: ${c.pct_display} over 30 days, ${c.date_range}` : `${fund.short_name}: not enough data yet`;
}
