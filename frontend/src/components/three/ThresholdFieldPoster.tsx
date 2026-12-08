"use client";

import { COL, colHeight, type FieldDay } from "./thresholdLayout";

/**
 * 2D poster of Scene B (spec 6.4): columns above / below a centre line, dashed threshold lines,
 * crossing days opaque with a violet cap. Crossing comes from the backend's dates, never compared here.
 */
export function ThresholdFieldPoster({
  days,
  crossedDates,
  threshold,
  selected,
  onSelect,
}: {
  days: FieldDay[];
  crossedDates: string[];
  threshold: number;
  selected: number;
  onSelect?: (i: number) => void;
}) {
  const W = 720, H = 400, padX = 48, mid = H / 2;
  const crossed = new Set(crossedDates);
  const n = Math.max(days.length, 1);
  const step = (W - 2 * padX) / n;
  const bw = step * (COL.width / (COL.width + COL.gap));
  const maxH = Math.max(threshold * COL.unitsPerPct, ...days.map(colHeight), 0.5) * 1.15;
  const scale = (H / 2 - 28) / maxH;
  const ty = Math.round(threshold * COL.unitsPerPct * scale * 10) / 10;
  const r = (v: number) => Math.round(v * 10) / 10;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-full w-full" aria-hidden preserveAspectRatio="xMidYMid meet">
      <line x1={padX} x2={W - padX} y1={mid} y2={mid} stroke="var(--rule)" strokeWidth={1} />
      {[-1, 1].map((s) => (
        <g key={s} style={{ transform: `translateY(${-s * ty}px)`, transition: "transform 320ms cubic-bezier(0.2,0,0,1)" }}>
          <line x1={padX} x2={W - padX} y1={mid} y2={mid} stroke="var(--stamp)" strokeWidth={1.5} strokeDasharray="6 5" />
          <rect x={W - padX + 2} y={mid - 10} width={44} height={20} rx={4} fill="var(--stamp)" />
          <text x={W - padX + 24} y={mid + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--stamp-ink)">
            {s > 0 ? "+" : "−"}
            {threshold.toFixed(1)}%
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const h = r(colHeight(d) * scale);
        const x = r(padX + i * step + (step - bw) / 2);
        const up = d.direction !== "down";
        const y = up ? mid - h : mid;
        const on = crossed.has(d.date);
        return (
          <g key={d.date} onClick={onSelect ? () => onSelect(i) : undefined} style={onSelect ? { cursor: "pointer" } : undefined}>
            <rect x={x} y={y} width={r(bw)} height={h} fill={up ? "var(--gain)" : "var(--loss)"} opacity={on || i === selected ? 1 : 0.55} />
            {on && <rect x={x - 1} y={up ? y - 3 : y + h} width={r(bw) + 2} height={3} fill="var(--stamp)" />}
            {i % 5 === 0 && (
              <text x={r(x + bw / 2)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--ink-soft)">
                {d.date_display.slice(0, 6)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
