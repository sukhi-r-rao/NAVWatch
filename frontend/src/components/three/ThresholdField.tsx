"use client";

/**
 * Scene B: the threshold field (frontend spec 6.2). Loaded with next/dynamic({ ssr: false }).
 * One column per trading day; which columns cross comes from `crossed` (the backend's lookup).
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import { GripHorizontal } from "lucide-react";
import { Projector, type ProjectedItem } from "./Projector";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { COL, FIELD_PITCH, FIELD_YAW, colHeight, colX, dayLabel, type FieldDay } from "./thresholdLayout";

type Palette = { gain: string; loss: string; stamp: string; rule: string; inkSoft: string };
function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  return { gain: v("--gain", "#3F6347"), loss: v("--loss", "#98403F"), stamp: v("--stamp", "#B69B72"), rule: v("--rule", "#D8CFC0"), inkSoft: v("--ink-soft", "#57534A") };
}

/** Dashed threshold line, like a price level on a trading chart. Springs to its height. */
function Level({ target, width, sign, palette, instant }: { target: number; width: number; sign: 1 | -1; palette: Palette; instant: boolean }) {
  const g = useRef<THREE.Group>(null);
  const s = useRef({ y: target * sign, v: 0 });
  useFrame((_, dt) => {
    const st = s.current;
    const goal = target * sign;
    if (instant) {
      st.y = goal;
      st.v = 0;
    } else {
      const h = Math.min(dt, 1 / 30);
      const a = 170 * (goal - st.y) - 22 * st.v;
      st.v += a * h;
      st.y += st.v * h;
    }
    if (g.current) g.current.position.y = st.y;
  });
  return (
    <group ref={g}>
      <Line points={[[-width / 2, 0, 0], [width / 2, 0, 0]]} color={palette.stamp} lineWidth={1.5} dashed dashSize={0.09} gapSize={0.07} depthTest={false} transparent renderOrder={5} />
    </group>
  );
}

/** Screen pixels covered by 1% of height, so a drag on a tag moves its line with the pointer. */
function PxPerPct({ out, x }: { out: React.RefObject<number>; x: number }) {
  const { camera, size } = useThree();
  const [a, b] = useMemo(() => [new THREE.Vector3(), new THREE.Vector3()], []);
  useFrame(() => {
    a.set(x, 0, 0).project(camera);
    b.set(x, COL.unitsPerPct, 0).project(camera);
    out.current = Math.max(1, (Math.abs(b.y - a.y) * size.height) / 2);
  });
  return null;
}

function Column({
  day,
  x,
  crossed,
  selected,
  palette,
  instant,
  onSelect,
}: {
  day: FieldDay;
  x: number;
  crossed: boolean;
  selected: boolean;
  palette: Palette;
  instant: boolean;
  onSelect: () => void;
}) {
  const h = colHeight(day);
  const up = day.direction !== "down";
  const y = up ? h / 2 : -h / 2;
  const cap = useRef<THREE.Mesh>(null);
  const capScale = useRef(crossed ? 1 : 0);
  useFrame((_, dt) => {
    const goal = crossed ? 1 : 0;
    // 140 ms pop
    capScale.current = instant ? goal : capScale.current + Math.sign(goal - capScale.current) * Math.min(Math.abs(goal - capScale.current), dt / 0.14);
    if (cap.current) {
      cap.current.scale.setScalar(Math.max(0.0001, capScale.current));
      cap.current.visible = capScale.current > 0.01;
    }
  });
  return (
    <group position={[x, 0, 0]}>
      <mesh
        position={[0, y, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => (document.body.style.cursor = "")}
      >
        <boxGeometry args={[COL.width, h, COL.depth]} />
        <meshStandardMaterial
          color={up ? palette.gain : palette.loss}
          roughness={0.6}
          transparent
          opacity={crossed || selected ? 1 : 0.55}
        />
      </mesh>
      <mesh ref={cap} position={[0, up ? h + 0.01 : -h - 0.01, 0]}>
        <boxGeometry args={[COL.width + 0.02, 0.02, COL.depth + 0.02]} />
        <meshBasicMaterial color={palette.stamp} />
      </mesh>
      {selected && (
        <mesh position={[0, up ? h + 0.08 : -h - 0.08, 0]}>
          <sphereGeometry args={[0.03, 12, 10]} />
          <meshBasicMaterial color={palette.stamp} />
        </mesh>
      )}
    </group>
  );
}

function Fit({ width }: { width: number }) {
  const { camera, size } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void; saveState: () => void } | null;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const vFov = (cam.fov * Math.PI) / 180;
    const needW = width + 2;
    const dist = Math.max(5.5, needW / 2 / (Math.tan(vFov / 2) * aspect));
    const polar = Math.PI / 2 - FIELD_PITCH;
    cam.position.setFromSphericalCoords(dist, polar, FIELD_YAW);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
      controls.saveState(); // double-click resets to this view
    }
  }, [camera, size, width, controls]);
  return null;
}

export default function ThresholdField({
  days,
  crossedDates,
  threshold,
  selected,
  onSelect,
  onThreshold,
  max = 5,
  instant = false,
}: {
  days: FieldDay[];
  crossedDates: string[];
  threshold: number;
  selected: number;
  onSelect: (i: number) => void;
  onThreshold: (t: number) => void;
  /** Upper limit of the slider beside the chart. */
  max?: number;
  instant?: boolean;
}) {
  const [palette] = useState(readPalette);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const crossed = useMemo(() => new Set(crossedDates), [crossedDates]);
  const n = days.length;
  const width = n * (COL.width + COL.gap);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => {
      io.disconnect();
      document.body.style.cursor = "";
    };
  }, []);

  const sel = selected >= 0 ? days[selected] : null;
  const tip = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const labelIdx = days.map((_, i) => i).filter((i) => i % 5 === 0);
  const pxPerPct = useRef(40);
  const drag = useRef<{ y: number; start: number } | null>(null);
  const upTag = useRef<HTMLDivElement>(null);
  const downTag = useRef<HTMLDivElement>(null);
  const tagX = width / 2 + 0.45;
  const items: ProjectedItem[] = [
    { el: upTag, at: (v) => v.set(tagX, threshold * COL.unitsPerPct, 0), clamp: true },
    { el: downTag, at: (v) => v.set(tagX, -threshold * COL.unitsPerPct, 0), clamp: true },
    {
      el: tip,
      at: (v) => (sel ? v.set(colX(selected, n), sel.direction === "down" ? -colHeight(sel) - 0.25 : colHeight(sel) + 0.3, 0) : null),
    },
    ...labelIdx.map((i, k) => ({
      el: { get current() { return labelRefs.current[k] ?? null; } } as React.RefObject<HTMLElement | null>,
      at: (v: THREE.Vector3) => v.set(colX(i, n), 0, 0.62),
    })),
  ];

  return (
    <div ref={wrap} className="relative h-full w-full" aria-hidden="true">
      <Canvas
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 32, position: [0, 2, 8] }}
        frameloop={visible ? "always" : "never"}
        onDoubleClick={() => controls.current?.reset()}
        onPointerMissed={() => onSelect(-1)}
      >
        <Fit width={width} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[-3, 6, 4]} intensity={1} />
        {/* centre plane */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]}>
          <planeGeometry args={[width + 0.4, 0.9]} />
          <meshBasicMaterial color={palette.rule} transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {days.map((d, i) => (
          <Column
            key={d.date}
            day={d}
            x={colX(i, n)}
            crossed={crossed.has(d.date)}
            selected={i === selected}
            palette={palette}
            instant={instant}
            onSelect={() => onSelect(i)}
          />
        ))}
        <Level target={threshold * COL.unitsPerPct} sign={1} width={width + 0.4} palette={palette} instant={instant} />
        <Level target={threshold * COL.unitsPerPct} sign={-1} width={width + 0.4} palette={palette} instant={instant} />
        <PxPerPct out={pxPerPct} x={tagX} />
        <Projector items={items} />
        <OrbitControls
          ref={controls}
          enableZoom={false}
          enablePan={false}
          minPolarAngle={(55 * Math.PI) / 180}
          maxPolarAngle={(80 * Math.PI) / 180}
          minAzimuthAngle={FIELD_YAW - (35 * Math.PI) / 180}
          maxAzimuthAngle={FIELD_YAW + (35 * Math.PI) / 180}
          enableDamping
          makeDefault
        />
      </Canvas>
      {labelIdx.map((i, k) => (
        <span
          key={k}
          ref={(e) => {
            labelRefs.current[k] = e;
          }}
          className="pointer-events-none absolute top-0 left-0 whitespace-nowrap text-[11px] leading-none text-ink-soft"
          style={{ visibility: "hidden" }}
        >
          {days[i].date_display.slice(0, 6)}
        </span>
      ))}
      {/* Draggable price tags. The slider beside the chart is the keyboard equivalent. */}
      {([1, -1] as const).map((sign) => (
        <div
          key={sign}
          ref={sign > 0 ? upTag : downTag}
          title="Drag up or down to change the threshold"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { y: e.clientY, start: threshold };
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const t = drag.current.start + (sign * (drag.current.y - e.clientY)) / pxPerPct.current;
            onThreshold(Math.round(Math.min(max, Math.max(0.1, t)) * 10) / 10);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          className="absolute top-0 left-0 z-10 flex min-h-8 cursor-ns-resize touch-none items-center gap-1 rounded-md bg-stamp px-2 text-[12px] font-semibold whitespace-nowrap text-stamp-ink tabular-nums select-none"
          style={{ visibility: "hidden" }}
        >
          <GripHorizontal size={13} strokeWidth={2} />
          {sign > 0 ? "+" : "−"}
          {threshold.toFixed(1)}%
        </div>
      ))}
      <div
        ref={tip}
        className="pointer-events-none absolute top-0 left-0 z-10 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12px] leading-4 text-sheet shadow-float"
        style={{ visibility: "hidden" }}
      >
        {sel ? dayLabel(sel) : ""}
      </div>
    </div>
  );
}
