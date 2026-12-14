"use client";

/**
 * The NAV skyline as a place the camera can travel through. The same five rows of columns as the
 * dashboard hero; the landing page tells it which chapter is showing and the scene glides there.
 * Indexed values only place geometry; every figure shown is a backend display string.
 */
import { Line } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { SnapshotFund } from "@/lib/snapshot";

const WIDTH = 7.4;
const ROW = 0.82;
const ease = (p: number) => 1 - Math.pow(1 - p, 3);

/** Chapter 0 is the opening, 1 the overview, 2 to 6 one fund each, 7 the finish. */
function pose(chapter: number, rows: number, narrow: boolean) {
  const focus = chapter >= 2 && chapter < 2 + rows ? chapter - 2 : -1;
  const z = focus < 0 ? 0 : (focus - (rows - 1) / 2) * ROW;
  if (chapter === 0) return { focus, x: 0, y: narrow ? -1.45 : -2.5, z: 0, ry: -0.36, scale: narrow ? 1.05 : 0.82, camY: 3.8, camZ: 10 };
  if (focus >= 0) return { focus, x: narrow ? 0 : 1.1, y: narrow ? -1.5 : -0.9, z: -z, ry: -0.1, scale: narrow ? 0.82 : 0.73, camY: 2.5, camZ: 8.6 };
  return { focus, x: 0, y: narrow ? -1.6 : -1.15, z: 0, ry: chapter === 1 ? -0.32 : 0.42, scale: 1.04, camY: 5.6, camZ: 9.6 };
}

function Column({ x, z, h, delay, colour, latest, row, focus, instant }: {
  x: number; z: number; h: number; delay: number; colour: string; latest: boolean; row: number; focus: React.RefObject<number>; instant: boolean;
}) {
  const body = useRef<THREE.Mesh>(null);
  const mirror = useRef<THREE.Mesh>(null);
  const mirrorMat = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.MeshBasicMaterial>(null);
  const cap = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const capMat = useRef<THREE.MeshBasicMaterial>(null);
  const born = useRef<number | null>(null);
  const rise = useRef(1);
  useFrame(({ clock }, dt) => {
    born.current ??= clock.elapsedTime;
    const t = instant ? 1 : ease(THREE.MathUtils.clamp((clock.elapsedTime - born.current - delay) / 1.1, 0, 1));
    const on = focus.current === row;
    const dim = focus.current >= 0 && !on;
    // Every other fund lies down, so the chosen one stands alone.
    const k = instant ? 1 : 1 - Math.exp(-dt * 4);
    rise.current = THREE.MathUtils.lerp(rise.current, dim ? 0.05 : on ? 1.12 : 1, k);
    const height = Math.max(0.001, h * t * rise.current);
    if (body.current) {
      body.current.scale.y = height;
      body.current.position.y = height / 2;
    }
    if (cap.current) cap.current.position.y = height + 0.015;
    if (mirror.current) {
      mirror.current.scale.y = height * 0.6;
      mirror.current.position.y = -height * 0.3 - 0.02;
    }
    if (mirrorMat.current) mirrorMat.current.opacity = THREE.MathUtils.lerp(mirrorMat.current.opacity, dim ? 0.02 : 0.16, k);
    if (beam.current) beam.current.opacity = dim ? 0 : t * (0.12 + Math.sin(clock.elapsedTime * 2 + row) * 0.05);
    if (mat.current) {
      mat.current.opacity = THREE.MathUtils.lerp(mat.current.opacity, dim ? 0.22 : 0.94, k);
      mat.current.emissiveIntensity = THREE.MathUtils.lerp(mat.current.emissiveIntensity, on ? 0.42 : latest ? 0.45 : 0.14, k);
    }
    if (capMat.current) capMat.current.opacity = THREE.MathUtils.lerp(capMat.current.opacity, dim ? 0.18 : 1, k);
  });
  return (
    <group position={[x, 0, z]}>
      <mesh ref={body}>
        <boxGeometry args={[0.23, 1, 0.32]} />
        <meshStandardMaterial ref={mat} color={colour} emissive={colour} transparent opacity={0.92} roughness={0.35} metalness={0.35} />
      </mesh>
      <mesh ref={mirror}>
        <boxGeometry args={[0.23, 1, 0.32]} />
        <meshBasicMaterial ref={mirrorMat} color={colour} transparent opacity={0.16} depthWrite={false} />
      </mesh>
      {latest && (
        <mesh position={[0, h + 0.4, 0]}>
          <cylinderGeometry args={[0.01, 0.07, 0.8, 12, 1, true]} />
          <meshBasicMaterial ref={beam} color="#F1D9A8" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      )}
      <mesh ref={cap}>
        <boxGeometry args={[0.23, 0.045, 0.32]} />
        <meshBasicMaterial ref={capMat} color={latest ? "#F1D9A8" : "#D4B98C"} transparent />
      </mesh>
    </group>
  );
}

function Scene({ funds, chapter, instant }: { funds: SnapshotFund[]; chapter: number; instant: boolean }) {
  const group = useRef<THREE.Group>(null);
  const focus = useRef(-1);
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: 1 - (e.clientY / window.innerHeight) * 2 };
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  // The floor grid is pale on the light design and deep on the dark one.
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.dataset.theme === "night");
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  const { size, camera } = useThree();
  const aspect = size.width / size.height;
  const narrow = aspect < 1;
  const fit = THREE.MathUtils.clamp(aspect / 1.6, 0.4, 1.05);

  const rows = useMemo(() => {
    const all = funds.flatMap((f) => f.indexed_series.map((p) => Number(p.indexed)));
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    return funds.map((f, r) => {
      const n = f.indexed_series.length;
      return {
        fund: f,
        z: (r - (funds.length - 1) / 2) * ROW,
        cols: f.indexed_series.map((p, i) => ({
          x: n < 2 ? 0 : -WIDTH / 2 + (WIDTH * i) / (n - 1),
          h: 0.3 + ((Number(p.indexed) - lo) / Math.max(0.01, hi - lo)) * 2.2,
        })),
      };
    });
  }, [funds]);

  useFrame(({ clock }, dt) => {
    const g = group.current;
    if (!g) return;
    const to = pose(chapter, funds.length, narrow);
    focus.current = to.focus;
    const k = instant ? 1 : 1 - Math.exp(-dt * (clock.elapsedTime < 3.5 ? 1.5 : 3.2));
    const mouse = pointer.current;
    const sway = instant ? 0 : Math.sin(clock.elapsedTime * 0.25) * 0.08 + mouse.x * 0.2;
    const s = THREE.MathUtils.lerp(g.scale.x, to.scale * fit, k);
    g.scale.setScalar(s);
    g.position.x = THREE.MathUtils.lerp(g.position.x, to.x * fit, k);
    g.position.y = THREE.MathUtils.lerp(g.position.y, to.y, k);
    g.position.z = THREE.MathUtils.lerp(g.position.z, to.z * s, k);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, to.ry + sway, k);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, to.camY - (instant ? 0 : mouse.y * 0.45), k);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, to.camZ, k);
    camera.lookAt(0, 0.45, 0);
  });

  return (
    <>
      <ambientLight intensity={1.1} />
      <directionalLight position={[4, 8, 5]} intensity={1.7} />
      <pointLight position={[-6, 3, 2]} intensity={24} color="#F5E6C8" />
      <pointLight position={[6, 2, -3]} intensity={18} color="#B69B72" />
      <group ref={group} position={[0, -2.25, 0]} rotation={[0, -1.5, 0]} scale={0.45}>
        <gridHelper key={String(dark)} args={[16, 32, dark ? "#8a744f" : "#B69B72", dark ? "#4a4234" : "#D8CFC0"]} position={[0, -0.01, 0]} />
        {rows.map((row, r) => (
          <group key={row.fund.scheme_code}>
            {row.cols.map((c, i) => (
              <Column key={i} x={c.x} z={row.z} h={c.h} delay={0.25 + i * 0.05 + r * 0.14} colour={row.fund.colour} latest={i === row.cols.length - 1} row={r} focus={focus} instant={instant} />
            ))}
            {row.cols.length > 1 && (
              <Line
                points={row.cols.map((c) => [c.x, c.h + 0.1, row.z] as [number, number, number])}
                color={row.fund.colour}
                lineWidth={2.2}
                transparent
                opacity={chapter >= 2 && chapter < 2 + funds.length && chapter - 2 !== r ? 0 : 0.95}
              />
            )}
          </group>
        ))}
      </group>
    </>
  );
}

export default function NavFlight({ funds, chapter, instant }: { funds: SnapshotFund[]; chapter: number; instant: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={wrap} className="h-full w-full">
      <Canvas dpr={[1, 1.75]} camera={{ position: [0, 9.5, 14], fov: 36 }} frameloop={visible ? "always" : "never"} gl={{ antialias: true, alpha: true }}>
        <Scene funds={funds} chapter={chapter} instant={instant} />
      </Canvas>
    </div>
  );
}
