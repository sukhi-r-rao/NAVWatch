"use client";

import "katex/dist/katex.min.css";
import { useEffect, useState } from "react";

let katexPromise: Promise<typeof import("katex")> | null = null;
const loadKatex = () => (katexPromise ??= import("katex"));

/**
 * A display formula rendered with KaTeX. KaTeX is loaded only when a formula is first shown
 * (e.g. "Show calculation" is opened), so it never weighs on a page's first load.
 * Pass `html` when the formula was already rendered on the server.
 */
export function Tex({ src, html, className = "" }: { src: string; html?: string; className?: string }) {
  const [out, setOut] = useState<string | null>(html ?? null);
  useEffect(() => {
    if (html) return;
    let live = true;
    void loadKatex().then((k) => {
      if (live) setOut(k.default.renderToString(src, { throwOnError: false, displayMode: true, output: "html" }));
    });
    return () => {
      live = false;
    };
  }, [src, html]);
  return out ? (
    <div className={`overflow-x-auto ${className}`} dangerouslySetInnerHTML={{ __html: out }} />
  ) : (
    // Same height as a rendered display formula, so nothing jumps when it arrives.
    <div aria-hidden className={`min-h-[3.2em] ${className}`} />
  );
}
