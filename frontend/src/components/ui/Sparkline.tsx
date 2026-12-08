/**
 * Sparkline (spec 9.9): 96 × 28 px polyline, 1.5 px, fund colour, violet 3 px dot at the
 * latest entry. Raw NAV strings are used only to place points; the label is the API's text.
 */
export function Sparkline({
  points,
  colour,
  label,
  width = 96,
  height = 28,
}: {
  points: { nav: string }[];
  colour: string;
  label: string;
  width?: number;
  height?: number;
}) {
  if (points.length < 2) return <span className="text-caption text-ink-soft">Not enough data</span>;
  const vals = points.map((p) => Number(p.nav));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pad = 3;
  const x = (i: number) => pad + (i * (width - 2 * pad)) / (vals.length - 1);
  const y = (v: number) => (hi === lo ? height / 2 : pad + (1 - (v - lo) / (hi - lo)) * (height - 2 * pad));
  const d = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = vals.length - 1;
  return (
    <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block">
      <polygon points={`${x(0)},${height} ${d} ${x(last)},${height}`} fill={colour} opacity={0.12} />
      <polyline points={d} fill="none" stroke={colour} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(vals[last])} r={3} fill={colour} />
    </svg>
  );
}
