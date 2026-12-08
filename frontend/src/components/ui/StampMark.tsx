import { useId } from "react";

/**
 * Stamp mark (spec 9.8): rounded rectangle, 2 px stamp stroke, Schibsted Grotesk 700,
 * rotated −6°, with an SVG turbulence filter for a slightly uneven ink edge.
 */
export function StampMark({
  label = "Not answered",
  className = "",
  style,
}: {
  label?: "Not answered" | "Tonight's entry";
  className?: string;
  style?: React.CSSProperties;
}) {
  const id = useId().replace(/:/g, "");
  const width = label === "Not answered" ? 132 : 140;
  return (
    <svg
      aria-hidden
      width={width}
      height={44}
      viewBox={`0 0 ${width} 44`}
      className={className}
      style={{ transform: "rotate(-6deg)", ...style }}
    >
      <defs>
        <filter id={`ink-${id}`} x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6" />
        </filter>
      </defs>
      <g filter={`url(#ink-${id})`}>
        <rect x={3} y={3} width={width - 6} height={38} rx={6} fill="var(--sheet)" stroke="var(--stamp)" strokeWidth={2.5} />
        <text
          x={width / 2}
          y={28}
          textAnchor="middle"
          fontSize={16}
          fontWeight={700}
          fill="var(--stamp)"
          style={{ fontFamily: "var(--font-schibsted), sans-serif" }}
        >
          {label}
        </text>
      </g>
    </svg>
  );
}

/** The small wordmark stamp: a 14 px rounded square outline rotated −4°. */
export function WordmarkStamp({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 16 16">
      <rect x={2} y={2} width={12} height={12} rx={3} fill="none" stroke="var(--stamp)" strokeWidth={2} transform="rotate(-4 8 8)" />
    </svg>
  );
}
