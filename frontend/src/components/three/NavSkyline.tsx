"use client";

/**
 * Hero scene: the five funds' 30-day indexed series as rows of glowing columns ("NAV skyline").
 * Heights come from the backend's indexed values (used only to place geometry); every label is a
 * backend display string. Loaded with next/dynamic({ ssr: false }).
 */
import { Line } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { SnapshotFund } from "@/lib/snapshot";

type Tip = { x: number; y: number; title: string; body: string } | null;

const WIDTH = 7.4;
const ROW = 0.82;
const ease = (p: number) => 1 - Math.pow(1 - p, 3);

function Column({ x, z, h, delay, colour, dim, latest, instant, onHover, onLeave, onOpen }: {
  x: number; z: number; h: number; delay: number; colour: string; dim: boolean; latest: boolean; instant: boolean;
  onHover: (px: number, py: number) => void; onLeave: () => void; onOpen: () => void;
}) {
  const body = useRef<THREE.Mesh>(null);
  const cap = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const [hot, setHot] = useState(false);
  const born = useRef<number | null>(null);
  useFrame(({ clock }) => {
    born.current ??= clock.elapsedTime;
    const p = instant ? 1 : ease(THREE.MathUtils.clamp((clock.elapsedTime - born.current - delay) / 0.9, 0, 1));
    const height = Math.max(0.001, h * p);
    if (body.current) {
      body.current.scale.y = height;
      body.current.position.y = height / 2;
    }
    if (cap.current) cap.current.position.y = height + 0.015;
    if (mat.current) {
      mat.current.opacity = THREE.MathUtils.lerp(mat.current.opacity, dim ? 0.12 : 0.82, 0.15);
      mat.current.emissiveIntensity = THREE.MathUtils.lerp(mat.current.emissiveIntensity, hot ? 0.55 : latest ? 0.28 : 0.06, 0.2);
    }
  });
  return (
    <group position={[x, 0, z]}>
      <mesh
        ref={body}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHot(true);
          onHover(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
        }}
        onPointerOut={() => {
          setHot(false);
          onLeave();
        }}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        <boxGeometry args={[0.22, 1, 0.3]} />
        <meshStandardMaterial ref={mat} color={colour} emissive={colour} transparent opacity={0.82} roughness={0.55} metalness={0.15} />
      </mesh>
      <mesh ref={cap}>
        <boxGeometry args={[0.22, 0.03, 0.3]} />
        <meshBasicMaterial color={latest || hot ? "#D4B98C" : colour} transparent opacity={dim ? 0.15 : 1} />
      </mesh>
    </group>
  );
}

/** Slow drifting points behind the columns. Positions are deterministic. */
function Dust({ instant }: { instant: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const rand = (i: number) => (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1;
    const pos = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      pos[i * 3] = (rand(i) - 0.5) * 14;
      pos[i * 3 + 1] = rand(i + 500) * 5;
      pos[i * 3 + 2] = (rand(i + 900) - 0.5) * 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame((_, dt) => {
    if (ref.current && !instant) ref.current.rotation.y += dt * 0.02;
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial color="#B69B72" size={0.025} transparent opacity={0.55} sizeAttenuation />
    </points>
  );
}

function Scene({ funds, active, instant, onTip, onActive, onOpen }: {
  funds: SnapshotFund[]; active: number; instant: boolean;
  onTip: (t: Tip) => void; onActive: (i: number) => void; onOpen: (code: number) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const { size, camera } = useThree();
  useEffect(() => camera.lookAt(0, 0.7, 0), [camera]);

  const rows = useMemo(() => {
    const all = funds.flatMap((f) => f.indexed_series.map((p) => Number(p.indexed)));
    const lo = Math.min(...all), hi = Math.max(...all);
    return funds.map((f, r) => {
      const byDate = new Map(f.daily.map((d) => [d.date, d]));
      const n = f.indexed_series.length;
      const z = (r - (funds.length - 1) / 2) * ROW;
      const cols = f.indexed_series.map((p, i) => ({
        x: n < 2 ? 0 : -WIDTH / 2 + (WIDTH * i) / (n - 1),
        h: 0.28 + ((Number(p.indexed) - lo) / Math.max(0.01, hi - lo)) * 2.1,
        date: byDate.get(p.date)?.date_display ?? p.date,
        value: byDate.get(p.date)?.nav_display ?? `Indexed ${p.indexed_display}`,
      }));
      return { fund: f, z, cols };
    });
  }, [funds]);

  useFrame(({ pointer, clock }) => {
    const g = group.current;
    if (!g) return;
    const sway = instant ? 0 : Math.sin(clock.elapsedTime * 0.22) * 0.08;
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, -0.5 + sway + (instant ? 0 : pointer.x * 0.22), 0.06);
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, instant ? 0 : -pointer.y * 0.07, 0.06);
    g.scale.setScalar(Math.min(1.06, Math.max(0.55, size.width / size.height / 1.3)));
  });

  return (
    <>
      <ambientLight intensity={1.15} />
      <directionalLight position={[4, 8, 5]} intensity={1.5} />
      <pointLight position={[-6, 3, 2]} intensity={18} color="#F5E6C8" />
      <pointLight position={[6, 2, -3]} intensity={14} color="#B69B72" />
      <Dust instant={instant} />
      <group ref={group} rotation={[0, -0.5, 0]}>
        <gridHelper args={[10, 20, "#B69B72", "#D8CFC0"]} position={[0, -0.01, 0]} />
        {rows.map((row, r) => {
          const dim = active >= 0 && active !== r;
          return (
            <group key={row.fund.scheme_code}>
              {row.cols.map((c, i) => (
                <Column
                  key={i}
                  x={c.x}
                  z={row.z}
                  h={c.h}
                  delay={0.15 + i * 0.045 + r * 0.1}
                  colour={row.fund.colour}
                  dim={dim}
                  latest={i === row.cols.length - 1}
                  instant={instant}
                  onHover={(px, py) => {
                    onActive(r);
                    onTip({ x: px, y: py, title: row.fund.short_name, body: `${c.date}: ${c.value}` });
                  }}
                  onLeave={() => {
                    onActive(-1);
                    onTip(null);
                  }}
                  onOpen={() => onOpen(row.fund.scheme_code)}
                />
              ))}
              {row.cols.length > 1 && (
                <Line points={row.cols.map((c) => [c.x, c.h + 0.07, row.z] as [number, number, number])} color={row.fund.colour} lineWidth={1.6} transparent opacity={dim ? 0.1 : 0.9} />
              )}
            </group>
          );
        })}
      </group>
    </>
  );
}

export default function NavSkyline({ funds, active, onActive, instant, onOpen }: {
  funds: SnapshotFund[]; active: number; onActive: (i: number) => void; instant: boolean; onOpen: (code: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [tip, setTip] = useState<Tip>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={wrap} className="relative h-full w-full cursor-grab">
      <Canvas dpr={[1, 1.75]} camera={{ position: [0, 4.6, 9.4], fov: 36 }} frameloop={visible ? "always" : "never"} gl={{ antialias: true, alpha: true }}>
        <Scene funds={funds} active={active} instant={instant} onTip={setTip} onActive={onActive} onOpen={onOpen} />
      </Canvas>
      {tip && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-lg border border-rule bg-sheet px-3 py-2 whitespace-nowrap shadow-float" style={{ left: tip.x, top: tip.y }}>
          <p className="text-caption font-semibold">{tip.title}</p>
          <p className="text-caption text-ink-soft tabular-nums">{tip.body}</p>
        </div>
      )}
    </div>
  );
}
