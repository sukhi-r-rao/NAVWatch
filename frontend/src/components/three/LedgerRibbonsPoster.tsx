"use client";

import { useMemo } from "react";
import type { SnapshotFund } from "@/lib/snapshot";
import { DRAW, PAGE, project, ribbonPoints, smooth, type Vec3 } from "./ledgerLayout";

/**
 * SVG poster of Scene A (spec 6.4 and 15.1): the ruled page as a flat parallelogram in
 * perspective, the 5 ribbons as paths that draw themselves in with stroke-dashoffset,
 * then the violet "tonight's entry" dots. Used before 3D loads, without WebGL, on
 * low-power phones, with "Reduce 3D", and as the animated mobile hero.
 */
export function LedgerRibbonsPoster({
  funds,
  animate = true,
  active = -1,
  onSelect,
  width = 720,
  height = 480,
  className = "",
}: {
  funds: SnapshotFund[];
  animate?: boolean;
  active?: number;
  onSelect?: (index: number) => void;
  width?: number;
  height?: number;
  className?: string;
}) {
  const W = width, H = height;
  const f = Math.min(W * 0.95, H * 1.5);
  const POSTER_PITCH = 0.52; // a little steeper than 3D so the flat page still reads as a page
  // Rounded to 0.1 px so server and browser HTML match exactly (no hydration mismatch).
  const P = (v: Vec3): [number, number] => {
    const [x, y] = project(v, { W, H, f, pitch: POSTER_PITCH, cy: 0.56 });
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  };
  const pathOf = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");

  const page = useMemo(() => {
    const hw = PAGE.width / 2, hd = PAGE.depth / 2;
    const corners: Vec3[] = [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]];
    const shadow: Vec3[] = [[-hw - 0.15, -0.06, -hd + 0.15], [hw + 0.15, -0.06, -hd + 0.15], [hw + 0.15, -0.06, hd + 0.15], [-hw - 0.15, -0.06, hd + 0.15]];
    const rules: [number, number][][] = [];
    for (let z = -hd + 0.3; z <= hd - 0.05; z += PAGE.ruleStep) rules.push([P([-hw, 0, z]), P([hw, 0, z])]);
    const margin = [P([PAGE.marginX, 0, -hd]), P([PAGE.marginX, 0, hd])];
    return { corners: corners.map(P), shadow: shadow.map(P), rules, margin };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H]);

  const ribbons = useMemo(
    () =>
      funds.map((fund, k) => {
        const pts = ribbonPoints(fund, k);
        const z = pts[0]?.[2] ?? 0;
        const sm = smooth(pts.map((p) => [p[0], p[1]] as [number, number]));
        const top = sm.map(([x, y]) => P([x, y * 1.35, z]));
        const floor = sm.map(([x]) => P([x, 0, z]));
        const shadowLine = sm.map(([x]) => P([x, 0, z + 0.06]));
        const curtain = `${pathOf(top)} ${floor.reverse().map((p) => `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ")} Z`;
        return { fund, d: pathOf(top), shadow: pathOf(shadowLine), curtain, end: top[top.length - 1], length: 2000 };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [funds, W, H],
  );

  const poly = (pts: [number, number][]) => pts.map((p) => p.join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`block h-full w-full ${className}`} aria-hidden preserveAspectRatio="xMidYMid meet">
      <polygon points={poly(page.shadow)} fill="var(--ink)" opacity={0.07} />
      <polygon points={poly(page.corners)} fill="var(--sheet)" stroke="var(--rule)" strokeWidth={1} />
      {page.rules.map((r, i) => (
        <line key={i} x1={r[0][0]} y1={r[0][1]} x2={r[1][0]} y2={r[1][1]} stroke="var(--rule-faint)" strokeWidth={1} />
      ))}
      <line x1={page.margin[0][0]} y1={page.margin[0][1]} x2={page.margin[1][0]} y2={page.margin[1][1]} stroke="var(--rule)" strokeWidth={1} />
      {ribbons.map((r, k) => {
        const delay = DRAW.startDelay + k * DRAW.stagger;
        const dim = active >= 0 && active !== k ? 0.25 : 1;
        const drawStyle = animate
          ? { strokeDasharray: r.length, strokeDashoffset: r.length, animation: `draw-line ${DRAW.duration}s cubic-bezier(0.33,1,0.68,1) ${delay}s forwards` }
          : undefined;
        const fadeStyle = animate ? { opacity: 0, animation: `dot-in 0.4s ease-out ${delay + DRAW.duration * 0.6}s forwards` } : undefined;
        const dotStyle = animate ? { opacity: 0, transformOrigin: `${r.end[0]}px ${r.end[1]}px`, animation: `dot-in 0.2s ease-out ${delay + DRAW.duration}s forwards` } : undefined;
        return (
          <g key={r.fund.scheme_code} opacity={dim} style={{ transition: "opacity 150ms" }}>
            <g style={fadeStyle}>
              <path d={r.curtain} fill={r.fund.colour} opacity={0.09} />
            </g>
            <path d={r.shadow} fill="none" stroke="var(--ink)" strokeWidth={2} opacity={0.16} style={drawStyle} />
            <path d={r.d} fill="none" stroke={r.fund.colour} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" style={drawStyle} />
            <path d={r.d} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={1} strokeLinecap="round" style={drawStyle} />
            {onSelect && (
              <path
                d={r.d}
                fill="none"
                stroke="transparent"
                strokeWidth={22}
                style={{ cursor: "pointer", pointerEvents: "stroke" }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(k);
                }}
                onMouseEnter={() => onSelect(k)}
              />
            )}
            <circle cx={r.end[0]} cy={r.end[1]} r={5} fill="var(--stamp)" style={dotStyle} />
            {animate && (
              <circle
                cx={r.end[0]}
                cy={r.end[1]}
                r={5}
                fill="none"
                stroke="var(--stamp)"
                strokeWidth={1.5}
                opacity={0}
                style={{ animation: `ring-out ${DRAW.ring}s ease-out ${delay + DRAW.duration}s 1 forwards` }}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
