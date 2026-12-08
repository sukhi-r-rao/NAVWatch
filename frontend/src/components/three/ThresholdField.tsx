"use client";

/**
 * Scene B: the threshold field (frontend spec 6.2). Loaded with next/dynamic({ ssr: false }).
 * One column per trading day; which columns cross comes from `crossed` (the backend's lookup).
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Projector, type ProjectedItem } from "./Projector";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { COL, FIELD_PITCH, FIELD_YAW, colHeight, colX, dayLabel, type FieldDay } from "./thresholdLayout";

type Palette = { gain: string; loss: string; stamp: string; rule: string; inkSoft: string };
function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  return { gain: v("--gain", "#16765A"), loss: v("--loss", "#B03A2E"), stamp: v("--stamp", "#5B3E99"), rule: v("--rule", "#C7D3E3"), inkSoft: v("--ink-soft", "#4A5A73") };
}

/** Threshold plane that springs to its height (stiffness 170, damping 22). */
function Plane({ target, width, sign, palette, instant }: { target: number; width: number; sign: 1 | -1; palette: Palette; instant: boolean }) {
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
  const edge = useMemo(() => {
    const w = width / 2, d = 0.4;
    return new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-w, 0, -d), new THREE.Vector3(w, 0, -d), new THREE.Vector3(w, 0, d), new THREE.Vector3(-w, 0, d), new THREE.Vector3(-w, 0, -d),
    ]);
  }, [width]);
  return (
    <group ref={g}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
        <planeGeometry args={[width, 0.8]} />
        <meshBasicMaterial color={palette.stamp} transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <lineLoop geometry={edge}>
        <lineBasicMaterial color={palette.stamp} transparent opacity={0.8} />
      </lineLoop>
    </group>
  );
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
    const needW = width + 1.2;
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
  instant = false,
}: {
  days: FieldDay[];
  crossedDates: string[];
  threshold: number;
  selected: number;
  onSelect: (i: number) => void;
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
  const items: ProjectedItem[] = [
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
        <Plane target={threshold * COL.unitsPerPct} sign={1} width={width + 0.4} palette={palette} instant={instant} />
        <Plane target={threshold * COL.unitsPerPct} sign={-1} width={width + 0.4} palette={palette} instant={instant} />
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
      <div
        ref={tip}
        className="pointer-events-none absolute top-0 left-0 z-10 whitespace-nowrap rounded-[3px] bg-ink px-2.5 py-1.5 text-[12px] leading-4 text-sheet shadow-float"
        style={{ visibility: "hidden" }}
      >
        {sel ? dayLabel(sel) : ""}
      </div>
    </div>
  );
}
