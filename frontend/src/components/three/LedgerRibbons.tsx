"use client";

/**
 * Scene A: the ledger ribbons (frontend spec 6.1). Loaded with next/dynamic({ ssr: false }).
 * Every height comes from the backend's indexed_series; nothing here calculates a NAV figure.
 */
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Line } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { SnapshotFund } from "@/lib/snapshot";
import { easeOutCubic } from "@/lib/motion";
import { Projector } from "./Projector";
import { DRAW, GROUP_PITCH, GROUP_YAW, PAGE, RIBBON, ribbonLabel, ribbonPoints } from "./ledgerLayout";

const TUBE_SEGMENTS = 200;
const RADIAL = 8;

type Palette = { sheet: string; rule: string; ruleFaint: string; ink: string; stamp: string };

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  return {
    sheet: v("--sheet", "#FFFFFF"),
    rule: v("--rule", "#C7D3E3"),
    ruleFaint: v("--rule-faint", "#DDE4EE"),
    ink: v("--ink", "#13243F"),
    stamp: v("--stamp", "#5B3E99"),
  };
}

/** The ruled page: a flat sheet on the floor with rules every 0.25 units and a margin line. */
function LedgerPage({ palette }: { palette: Palette }) {
  const hw = PAGE.width / 2;
  const hd = PAGE.depth / 2;
  const rules = useMemo(() => {
    const out: number[] = [];
    for (let z = -hd + 0.25; z < hd - 0.01; z += PAGE.ruleStep) out.push(z);
    return out;
  }, [hd]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[PAGE.width, PAGE.depth]} />
        <meshBasicMaterial color={palette.sheet} toneMapped={false} />
      </mesh>
      {rules.map((z) => (
        <Line key={z} points={[[-hw, 0.002, z], [hw, 0.002, z]]} color={palette.rule} lineWidth={1} transparent opacity={0.7} />
      ))}
      <Line points={[[PAGE.marginX, 0.003, -hd], [PAGE.marginX, 0.003, hd]]} color={palette.rule} lineWidth={1} />
      <ContactShadows position={[0, 0.001, 0]} scale={[PAGE.width, PAGE.depth]} opacity={0.25} blur={2.5} far={1.5} />
    </group>
  );
}

/** A vertical curtain from the ribbon down to the page, triangles ordered left to right so draw range works. */
function curtainGeometry(curve: THREE.CatmullRomCurve3, z: number) {
  const pts = curve.getSpacedPoints(TUBE_SEGMENTS);
  const pos: number[] = [];
  for (const p of pts) pos.push(p.x, p.y, z, p.x, 0.004, z);
  const idx: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

function Ribbon({
  fund,
  index,
  palette,
  startAt,
  instant,
  active,
  onHover,
  onOpen,
  anchors,
}: {
  anchors: React.RefObject<(THREE.Object3D | null)[]>;
  fund: SnapshotFund;
  index: number;
  palette: Palette;
  startAt: number;
  instant: boolean;
  active: number;
  onHover: (i: number) => void;
  onOpen: (code: number) => void;
}) {
  const { curve, tube, curtain, shadow, end, z } = useMemo(() => {
    const pts = ribbonPoints(fund, index).map((p) => new THREE.Vector3(...p));
    const c = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5);
    const zz = pts[0]?.z ?? 0;
    return {
      curve: c,
      tube: new THREE.TubeGeometry(c, TUBE_SEGMENTS, RIBBON.radius, RADIAL, false),
      curtain: curtainGeometry(c, zz),
      shadow: c.getSpacedPoints(80).map((p) => [p.x, 0.006, zz + 0.05] as [number, number, number]),
      end: pts[pts.length - 1],
      z: zz,
    };
  }, [fund, index]);

  const tubeMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const curtainMat = useRef<THREE.MeshBasicMaterial>(null);
  const dot = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const shadowRef = useRef<{ material: { opacity: number } } | null>(null);
  const delay = DRAW.startDelay + index * DRAW.stagger;
  const total = tube.index!.count;
  const totalCurtain = curtain.index!.count;
  const dim = active >= 0 && active !== index;

  useEffect(() => () => {
    tube.dispose();
    curtain.dispose();
  }, [tube, curtain]);

  useFrame((state) => {
    const t = instant ? 1e6 : state.clock.elapsedTime - startAt - delay;
    const p = Math.min(1, Math.max(0, t / DRAW.duration));
    const e = easeOutCubic(p);
    // Draw left to right; keep whole triangles (multiples of 6 indices for tubes / curtains).
    tube.setDrawRange(0, Math.floor((total * e) / 6) * 6);
    curtain.setDrawRange(0, Math.floor((totalCurtain * e) / 6) * 6);
    const target = dim ? 0.25 : 1;
    if (tubeMat.current) tubeMat.current.opacity += (target - tubeMat.current.opacity) * 0.2;
    if (curtainMat.current) curtainMat.current.opacity = 0.09 * (tubeMat.current?.opacity ?? 1);
    if (shadowRef.current) shadowRef.current.material.opacity = 0.16 * e * (tubeMat.current?.opacity ?? 1);
    // Tonight's entry: violet dot, then one expanding ring (400 ms).
    const r = instant ? 1 : Math.min(1, Math.max(0, (t - DRAW.duration) / DRAW.ring));
    if (dot.current) dot.current.scale.setScalar(t >= DRAW.duration ? Math.min(1, 0.4 + r * 3) : 0.0001);
    if (ring.current && ringMat.current) {
      ring.current.scale.setScalar(1 + r * 2.4);
      ringMat.current.opacity = instant || r >= 1 || t < DRAW.duration ? 0 : 0.9 * (1 - r);
    }
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(index);
    document.body.style.cursor = "pointer";
  };
  const out = () => {
    onHover(-1);
    document.body.style.cursor = "";
  };

  return (
    <group renderOrder={10 - index}>
      <mesh geometry={curtain} renderOrder={1}>
        <meshBasicMaterial ref={curtainMat} color={fund.colour} transparent opacity={0.09} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <Line
        ref={shadowRef as never}
        points={shadow}
        color={palette.ink}
        lineWidth={2}
        transparent
        opacity={0}
        depthWrite={false}
      />
      <mesh
        geometry={tube}
        castShadow
        onPointerOver={over}
        onPointerOut={out}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(fund.scheme_code);
        }}
      >
        <meshPhysicalMaterial ref={tubeMat} color={fund.colour} roughness={0.45} clearcoat={0.6} transparent opacity={1} />
      </mesh>
      <mesh ref={dot} position={end} scale={0.0001}>
        <sphereGeometry args={[0.06, 20, 16]} />
        <meshBasicMaterial color={palette.stamp} transparent opacity={dim ? 0.3 : 1} />
      </mesh>
      <mesh ref={ring} position={end}>
        <ringGeometry args={[0.07, 0.085, 40]} />
        <meshBasicMaterial ref={ringMat} color={palette.stamp} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <object3D ref={(o: THREE.Object3D | null) => { anchors.current[index] = o; }} position={[end.x, end.y + 0.35, z]} />
      {/* keep the curve referenced so it is not garbage collected while the tube exists */}
      <group userData={{ curve }} />
    </group>
  );
}

function Rig({ tilt, children }: { tilt: boolean; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const { camera, size } = useThree();
  // Fit the 8-unit page to the canvas: visible width at the camera's distance, with a margin.
  const persp = camera as THREE.PerspectiveCamera;
  const dist = persp.position.length();
  const visH = 2 * dist * Math.tan(((persp.fov ?? 32) * Math.PI) / 360);
  const visW = visH * (size.width / size.height);
  const fit = Math.min(1.1, visW / 9.4, visH / 4.4);
  useFrame((state) => {
    if (!g.current) return;
    const ty = GROUP_YAW + (tilt ? state.pointer.x * 0.12 : 0);
    const tx = GROUP_PITCH + (tilt ? -state.pointer.y * 0.05 : 0);
    g.current.rotation.y += (ty - g.current.rotation.y) * 0.08;
    g.current.rotation.x += (tx - g.current.rotation.x) * 0.08;
  });
  return (
    <group ref={g} rotation={[GROUP_PITCH, GROUP_YAW, 0]} position={[-0.35 * fit, -0.45 * fit, 0]} scale={fit}>
      {children}
    </group>
  );
}

function Scene({
  funds,
  instant,
  tilt,
  active,
  onHover,
  onOpen,
  onReady,
  label,
}: {
  label: React.RefObject<HTMLDivElement | null>;
  funds: SnapshotFund[];
  instant: boolean;
  tilt: boolean;
  active: number;
  onHover: (i: number) => void;
  onOpen: (code: number) => void;
  onReady: () => void;
}) {
  const [palette] = useState(readPalette);
  const startAt = useRef<number | null>(null);
  const anchors = useRef<(THREE.Object3D | null)[]>([]);
  useFrame((state) => {
    if (startAt.current === null) {
      startAt.current = state.clock.elapsedTime;
      onReady();
    }
  });
  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[-4, 6, 3]} intensity={1.1} />
      <Rig tilt={tilt}>
        <LedgerPage palette={palette} />
        {/* back to front: highest z index (nearest) last */}
        {funds.map((f, i) => (
          <Ribbon
            key={f.scheme_code}
            fund={f}
            index={i}
            palette={palette}
            startAt={startAt.current ?? 0}
            instant={instant}
            active={active}
            onHover={onHover}
            onOpen={onOpen}
            anchors={anchors}
          />
        ))}
      </Rig>
      <Projector items={[{ el: label, at: (v) => (active >= 0 ? anchors.current[active]?.getWorldPosition(v) ?? null : null) }]} />
    </>
  );
}

export default function LedgerRibbons({
  funds,
  instant = false,
  tilt = true,
  dprMax = 1.75,
  onReady,
  onOpen,
}: {
  funds: SnapshotFund[];
  instant?: boolean;
  tilt?: boolean;
  dprMax?: number;
  onReady?: () => void;
  onOpen: (code: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [active, setActive] = useState(-1);
  const label = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && !document.hidden));
    io.observe(el);
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      document.body.style.cursor = "";
    };
  }, []);

  return (
    <div ref={wrap} className="relative h-full w-full" aria-hidden="true">
      <Canvas
        dpr={[1, dprMax]}
        gl={{ antialias: true, alpha: true }}
        camera={{ fov: 32, position: [0, 2.2, 7.5] }}
        frameloop={visible ? "always" : "never"}
        onPointerMissed={() => setActive(-1)}
        onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
      >
        <Scene funds={funds} instant={instant} tilt={tilt} active={active} onHover={setActive} onOpen={onOpen} onReady={() => onReady?.()} label={label} />
      </Canvas>
      <div
        ref={label}
        className="pointer-events-none absolute top-0 left-0 z-10 whitespace-nowrap rounded-[6px] bg-ink px-2.5 py-1.5 text-[12px] leading-4 text-sheet shadow-float"
        style={{ visibility: "hidden" }}
      >
        {active >= 0 ? ribbonLabel(funds[active]) : ""}
      </div>
    </div>
  );
}
