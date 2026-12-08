"use client";

/**
 * Scene C: 3D compare view (frontend spec 6.3). The same ribbons as Scene A, on a plain grid with a
 * labelled value axis and date labels; free orbit with zoom limited to 0.7×–1.6×.
 * Loaded with next/dynamic({ ssr: false }). Raw `indexed` strings are parsed only to place points.
 */
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { CompareFund } from "@/lib/api-types";
import { Projector, type ProjectedItem } from "./Projector";

const X = { min: -3.6, max: 3.6 };
const HEIGHT = 3;
const Z_STEP = 0.55;
const TARGET = new THREE.Vector3(0, HEIGHT / 2, 0);
const CAMERA = new THREE.Vector3(1.6, 3.2, 7.6);
const DIST = CAMERA.distanceTo(TARGET);

function readPalette() {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  return { rule: v("--rule", "#C7D3E3"), inkSoft: v("--ink-soft", "#4A5A73") };
}

type Layout = {
  dates: { date: string; label: string }[];
  lo: number;
  hi: number;
  ticks: number[];
  zBack: number;
  zFront: number;
  ribbons: { fund: CompareFund; z: number; points: THREE.Vector3[] }[];
};

function layout(funds: CompareFund[]): Layout {
  const dateMap = new Map<string, string>();
  let min = Infinity, max = -Infinity;
  for (const f of funds)
    for (const p of f.points) {
      dateMap.set(p.date, p.date_display.slice(0, 6));
      const v = Number(p.indexed);
      if (v < min) min = v;
      if (v > max) max = v;
    }
  const dates = [...dateMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, label]) => ({ date, label }));
  const index = new Map(dates.map((d, i) => [d.date, i]));
  // Value axis: 96–104, or the data's range rounded out to whole numbers (spec 6.3).
  const lo = Math.min(96, Math.floor(min)), hi = Math.max(104, Math.ceil(max));
  const step = hi - lo > 12 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += step) ticks.push(t);
  const xOf = (i: number) => (dates.length < 2 ? 0 : X.min + ((X.max - X.min) * i) / (dates.length - 1));
  const yOf = (v: number) => ((v - lo) / (hi - lo)) * HEIGHT;
  const half = ((funds.length - 1) * Z_STEP) / 2;
  const ribbons = funds.map((fund, k) => {
    const z = k * Z_STEP - half;
    return { fund, z, points: fund.points.map((p) => new THREE.Vector3(xOf(index.get(p.date) ?? 0), yOf(Number(p.indexed)), z)) };
  });
  return { dates, lo, hi, ticks, zBack: -half - 0.6, zFront: half + 0.6, ribbons };
}

function Ribbon({ points, colour, dim }: { points: THREE.Vector3[]; colour: string; dim: boolean }) {
  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
    return new THREE.TubeGeometry(curve, points.length * 8, 0.035, 8, false);
  }, [points]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!geo) return null;
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color={colour} roughness={0.45} transparent opacity={dim ? 0.2 : 1} />
    </mesh>
  );
}

function Grid({ l, rule }: { l: Layout; rule: string }) {
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const yOf = (v: number) => ((v - l.lo) / (l.hi - l.lo)) * HEIGHT;
    for (const t of l.ticks) {
      // Back wall: one horizontal rule per tick value.
      pts.push(new THREE.Vector3(X.min, yOf(t), l.zBack), new THREE.Vector3(X.max, yOf(t), l.zBack));
    }
    // Floor: lines along x at every 5th date, plus the front and back edges.
    l.dates.forEach((_, i) => {
      if (i % 5 !== 0 && i !== l.dates.length - 1) return;
      const x = l.dates.length < 2 ? 0 : X.min + ((X.max - X.min) * i) / (l.dates.length - 1);
      pts.push(new THREE.Vector3(x, 0, l.zBack), new THREE.Vector3(x, 0, l.zFront));
    });
    pts.push(new THREE.Vector3(X.min, 0, l.zFront), new THREE.Vector3(X.max, 0, l.zFront));
    pts.push(new THREE.Vector3(X.min, 0, l.zBack), new THREE.Vector3(X.min, HEIGHT, l.zBack));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [l]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color={rule} />
    </lineSegments>
  );
}

export default function CompareRibbons({ funds, focus }: { funds: CompareFund[]; focus: number | null }) {
  const l = useMemo(() => layout(funds), [funds]);
  const [palette, setPalette] = useState<ReturnType<typeof readPalette> | null>(null);
  useEffect(() => setPalette(readPalette()), []);

  const yOf = (v: number) => ((v - l.lo) / (l.hi - l.lo)) * HEIGHT;
  const dateIdx = l.dates.map((_, i) => i).filter((i) => i % 5 === 0 || i === l.dates.length - 1);
  const xOf = (i: number) => (l.dates.length < 2 ? 0 : X.min + ((X.max - X.min) * i) / (l.dates.length - 1));

  const tickRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const dateRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const endRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const items: ProjectedItem[] = [
    ...l.ticks.map((t, k) => ({
      el: { get current() { return tickRefs.current[k] ?? null; } },
      at: (v: THREE.Vector3) => v.set(X.min - 0.3, yOf(t), l.zBack),
    })),
    ...dateIdx.map((i, k) => ({
      el: { get current() { return dateRefs.current[k] ?? null; } },
      at: (v: THREE.Vector3) => v.set(xOf(i), -0.25, l.zFront),
    })),
    ...l.ribbons.map((r, k) => ({
      el: { get current() { return endRefs.current[k] ?? null; } },
      at: (v: THREE.Vector3) => {
        const p = r.points[r.points.length - 1];
        return p ? v.set(p.x + 0.15, p.y, p.z) : null;
      },
    })),
  ] as ProjectedItem[];

  return (
    <div className="relative h-full w-full overflow-hidden">
      {palette && (
        <Canvas
          aria-hidden="true"
          frameloop="demand"
          dpr={[1, 2]}
          camera={{ position: CAMERA.toArray(), fov: 40 }}
          onCreated={({ camera }) => camera.lookAt(TARGET)}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[3, 6, 5]} intensity={1.2} />
          <Grid l={l} rule={palette.rule} />
          {l.ribbons.map((r) => (
            <Ribbon key={r.fund.identity.scheme_code} points={r.points} colour={r.fund.identity.colour} dim={focus !== null && focus !== r.fund.identity.scheme_code} />
          ))}
          <Projector items={items} />
          <OrbitControls
            target={TARGET}
            enablePan={false}
            minDistance={DIST / 1.6}
            maxDistance={DIST / 0.7}
            enableDamping
            makeDefault
          />
        </Canvas>
      )}
      {l.ticks.map((t, k) => (
        <span
          key={`t${t}`}
          ref={(e) => {
            tickRefs.current[k] = e;
          }}
          className="pointer-events-none absolute top-0 left-0 text-[11px] leading-none text-ink-soft tabular-nums"
          style={{ visibility: "hidden" }}
        >
          {t}
        </span>
      ))}
      {dateIdx.map((i, k) => (
        <span
          key={`d${i}`}
          ref={(e) => {
            dateRefs.current[k] = e;
          }}
          className="pointer-events-none absolute top-0 left-0 whitespace-nowrap text-[11px] leading-none text-ink-soft"
          style={{ visibility: "hidden" }}
        >
          {l.dates[i].label}
        </span>
      ))}
      {l.ribbons.map((r, k) => (
        <span
          key={r.fund.identity.scheme_code}
          ref={(e) => {
            endRefs.current[k] = e;
          }}
          className="pointer-events-none absolute top-0 left-0 inline-flex translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-[4px] bg-sheet/85 px-1 text-[11px] leading-4 font-medium text-ink"
          style={{ visibility: "hidden", opacity: focus !== null && focus !== r.fund.identity.scheme_code ? 0.3 : 1 }}
        >
          {/* Fund colours are for lines and dots only; label text stays ink for contrast. */}
          <span aria-hidden className="inline-block size-1.5 rounded-full" style={{ background: r.fund.identity.colour }} />
          {r.fund.identity.short_name} {r.fund.change_30_display ?? ""}
        </span>
      ))}
      <p className="pointer-events-none absolute right-3 bottom-2 text-caption text-ink-soft">Drag to turn, scroll to zoom</p>
    </div>
  );
}
