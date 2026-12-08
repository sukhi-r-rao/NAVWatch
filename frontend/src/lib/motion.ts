/** Timing tokens (frontend spec section 10). No app transition is longer than `slow`. */
export const duration = { fast: 0.12, base: 0.2, slow: 0.4 } as const;
export const durationMs = { fast: 120, base: 200, slow: 400 } as const;
export const ease = {
  standard: [0.2, 0, 0, 1] as [number, number, number, number],
  exit: [0.4, 0, 1, 1] as [number, number, number, number],
};
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
