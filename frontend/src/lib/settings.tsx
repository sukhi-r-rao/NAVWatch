"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** App settings kept in localStorage: theme, "Reduce 3D" and the shared alert threshold (spec 7.0, 7.1). */
export type ThemeChoice = "day" | "night" | "system";

const KEYS = { theme: "navwatch-theme", reduce3d: "navwatch-reduce-3d", threshold: "navwatch-threshold" } as const;
export const THRESHOLD_MIN = 0.1;
export const THRESHOLD_MAX = 10;
export const DEFAULT_THRESHOLD = 1;

type Settings = {
  theme: ThemeChoice;
  resolvedTheme: "day" | "night";
  setTheme: (t: ThemeChoice) => void;
  reduce3d: boolean;
  setReduce3d: (v: boolean) => void;
  threshold: number;
  setThreshold: (v: number) => void;
};

const Ctx = createContext<Settings | null>(null);

const clampThreshold = (v: number) => Math.round(Math.min(THRESHOLD_MAX, Math.max(THRESHOLD_MIN, v)) * 10) / 10;

/** Inline script for <head>: applies the saved theme before first paint so the app never flashes. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEYS.theme}")||"day";if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"night":"day";document.documentElement.dataset.theme=t}catch(e){}`;

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>("day");
  const [systemDark, setSystemDark] = useState(false);
  const [reduce3d, setReduce3dState] = useState(false);
  const [threshold, setThresholdState] = useState(DEFAULT_THRESHOLD);

  useEffect(() => {
    const t = localStorage.getItem(KEYS.theme);
    if (t === "day" || t === "night" || t === "system") setThemeState(t);
    setReduce3dState(localStorage.getItem(KEYS.reduce3d) === "1");
    const saved = Number(localStorage.getItem(KEYS.threshold));
    if (saved) setThresholdState(clampThreshold(saved));
    const mq = matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const resolvedTheme = theme === "system" ? (systemDark ? "night" : "day") : theme;

  // The app owns the theme only while it is mounted; the landing page is always Day ledger.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);
  useEffect(() => () => void delete document.documentElement.dataset.theme, []);

  const setTheme = useCallback((t: ThemeChoice) => {
    setThemeState(t);
    localStorage.setItem(KEYS.theme, t);
  }, []);
  const setReduce3d = useCallback((v: boolean) => {
    setReduce3dState(v);
    localStorage.setItem(KEYS.reduce3d, v ? "1" : "0");
  }, []);
  const setThreshold = useCallback((v: number) => {
    const c = clampThreshold(v);
    setThresholdState(c);
    localStorage.setItem(KEYS.threshold, String(c));
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, reduce3d, setReduce3d, threshold, setThreshold }),
    [theme, resolvedTheme, setTheme, reduce3d, setReduce3d, threshold, setThreshold],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSettings must be used inside SettingsProvider");
  return v;
}
