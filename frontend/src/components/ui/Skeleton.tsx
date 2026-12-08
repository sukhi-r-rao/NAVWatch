"use client";

import { useEffect, useState } from "react";

/** Skeleton (spec 9.14): ruled lines with a slowly filling rule-coloured bar. Appears after 300 ms. */
export function Skeleton({ rows = 3, label = "Loading" }: { rows?: number; label?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" aria-label={label} className="w-full">
      {show &&
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex h-14 items-center border-b border-rule">
            <div className="skeleton-bar h-2 rounded-full bg-rule" style={{ animationDelay: `${i * 120}ms` }} />
          </div>
        ))}
    </div>
  );
}
