"use client";

import type { PointerEvent, ReactNode } from "react";

/** A card with a soft light that follows the pointer. */
export function Spotlight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  return (
    <div onPointerMove={move} className={`card card-hover group relative overflow-hidden ${className}`}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(320px circle at var(--x, 50%) var(--y, 0%), color-mix(in srgb, var(--stamp) 14%, transparent), transparent 70%)" }}
      />
      <div className="relative flex h-full flex-col">{children}</div>
    </div>
  );
}
