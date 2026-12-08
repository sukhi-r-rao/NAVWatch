"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import * as THREE from "three";

export type ProjectedItem = {
  /** A DOM element in an overlay laid exactly over the canvas. */
  el: RefObject<HTMLElement | null>;
  /** World position to pin it to, or null to hide it. */
  at: (out: THREE.Vector3) => THREE.Vector3 | null;
  /** Keep it inside the canvas, e.g. a drag handle that must stay reachable. */
  clamp?: boolean;
};

/**
 * Pins plain DOM labels to 3D points each frame. Used instead of drei <Html>, whose per-label
 * React roots get unmounted mid-render under React 19 and log race-condition errors.
 */
export function Projector({ items }: { items: ProjectedItem[] }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const it of items) {
      const el = it.el.current;
      if (!el) continue;
      const p = it.at(v);
      if (!p) {
        el.style.visibility = "hidden";
        continue;
      }
      p.project(camera);
      let x = ((p.x + 1) / 2) * size.width;
      let y = ((1 - p.y) / 2) * size.height;
      if (it.clamp) {
        x = Math.min(size.width - 36, Math.max(36, x));
        y = Math.min(size.height - 18, Math.max(18, y));
      }
      el.style.visibility = p.z < 1 ? "visible" : "hidden";
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
