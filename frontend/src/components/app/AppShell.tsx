"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Activity, AlertTriangle, Check, LayoutList, LineChart, MessageSquareText, Moon, Search, Settings2, Sun } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/landing/LandingHeader";
import { Banner } from "@/components/ui/Banner";
import { Button } from "@/components/ui/Button";
import { Disclaimer } from "@/components/ui/Text";
import { useRetryAll, useServerState, useStatus } from "@/lib/server";
import { useSettings, type ThemeChoice } from "@/lib/settings";
import { CommandLayer, useCommands } from "./CommandLayer";

const TABS = [
  { href: "/app", label: "Overview", icon: LayoutList, match: (p: string) => p === "/app" || p.startsWith("/app/fund") },
  { href: "/app/compare", label: "Compare", icon: LineChart, match: (p: string) => p.startsWith("/app/compare") },
  { href: "/app/ask", label: "Ask", icon: MessageSquareText, match: (p: string) => p.startsWith("/app/ask") },
  { href: "/app/status", label: "Status", icon: Activity, match: (p: string) => p.startsWith("/app/status") },
];

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useSettings();
  const night = resolvedTheme === "night";
  return (
    <button
      type="button"
      onClick={() => setTheme(night ? "day" : "night")}
      aria-label={night ? "Switch to Day ledger" : "Switch to Night ledger"}
      className="inline-flex size-10 items-center justify-center rounded-[6px] text-ink-soft hover:bg-sheet hover:text-ink"
    >
      {night ? <Sun size={20} strokeWidth={1.5} aria-hidden /> : <Moon size={20} strokeWidth={1.5} aria-hidden />}
    </button>
  );
}

function SettingsMenu() {
  const { theme, setTheme, reduce3d, setReduce3d } = useSettings();
  const item =
    "flex h-9 cursor-pointer items-center gap-2 rounded-[6px] px-2 text-small outline-none data-[highlighted]:bg-paper";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label="Settings" className="inline-flex size-10 items-center justify-center rounded-[6px] text-ink-soft hover:bg-sheet hover:text-ink">
          <Settings2 size={20} strokeWidth={1.5} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-52 rounded-[10px] border border-rule bg-sheet p-1.5 text-ink shadow-float">
          <DropdownMenu.Label className="px-2 pt-1 pb-1 text-caption text-ink-soft">Theme</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeChoice)}>
            {(["day", "night", "system"] as const).map((t) => (
              <DropdownMenu.RadioItem key={t} value={t} className={item}>
                <span className="inline-flex w-4">
                  <DropdownMenu.ItemIndicator>
                    <Check size={16} strokeWidth={1.5} aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </span>
                {t === "day" ? "Day" : t === "night" ? "Night" : "System"}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-rule" />
          <DropdownMenu.CheckboxItem checked={reduce3d} onCheckedChange={(v) => setReduce3d(v === true)} className={item}>
            <span className="inline-flex w-4">
              <DropdownMenu.ItemIndicator>
                <Check size={16} strokeWidth={1.5} aria-hidden />
              </DropdownMenu.ItemIndicator>
            </span>
            Reduce 3D
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function TopBar() {
  const path = usePathname();
  const { openPalette } = useCommands();
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-sheet">
      <div className="page-grid flex h-14 items-center gap-6">
        <Wordmark />
        <nav aria-label="App" className="hidden h-full items-stretch gap-1 md:flex">
          {TABS.map((t) => {
            const on = t.match(path);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`relative flex items-center px-3 text-small font-medium transition-colors duration-[120ms] ${on ? "text-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {t.label}
                {on && (
                  <m.span
                    layoutId="app-tab"
                    className="absolute inset-x-3 bottom-0 h-0.5 bg-stamp"
                    transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                  />
                )}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={openPalette}
            className="hidden h-9 items-center gap-2 rounded-[6px] border border-rule bg-paper px-3 text-small text-ink-soft hover:border-ink-soft sm:inline-flex"
          >
            <Search size={16} strokeWidth={1.5} aria-hidden />
            Ask or jump to…
            <kbd className="ml-3 rounded-[4px] border border-rule px-1 text-caption">⌘K</kbd>
          </button>
          <button type="button" onClick={openPalette} aria-label="Ask or jump to" className="inline-flex size-10 items-center justify-center rounded-[6px] text-ink-soft hover:text-ink sm:hidden">
            <Search size={20} strokeWidth={1.5} aria-hidden />
          </button>
          <ThemeToggle />
          <SettingsMenu />
        </div>
      </div>
    </header>
  );
}

function FreshnessLine() {
  const { data } = useStatus();
  const f = data?.freshness;
  if (f?.stale) {
    return (
      <div role="alert" className="bg-[color-mix(in_srgb,var(--loss)_8%,transparent)]">
        <p className="page-grid flex min-h-8 items-center gap-2 py-1 text-small text-ink">
          <AlertTriangle size={16} strokeWidth={1.5} aria-hidden className="text-loss" />
          {f.line}
        </p>
      </div>
    );
  }
  return <p className="page-grid flex min-h-8 items-center py-1 text-small text-ink-soft">{f?.line ?? " "}</p>;
}

function ServerBanner() {
  const { state } = useServerState();
  const retry = useRetryAll();
  const snapDate = useStatus().data?.freshness.as_of_display;
  if (state === "waking") {
    return (
      <div className="relative">
        <Banner>Waking the data server. On the free plan this can take up to a minute.</Banner>
        <div aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-stamp" style={{ animation: "waking-fill 60s linear forwards" }} />
      </div>
    );
  }
  if (state === "down") {
    return (
      <Banner
        tone="warning"
        action={
          <Button variant="secondary" className="h-9" onClick={retry}>
            Try again
          </Button>
        }
      >
        Couldn&apos;t reach the data server. Showing last night&apos;s snapshot{snapDate ? ` from ${snapDate}` : ""}. Questions are unavailable until it&apos;s
        back.
      </Banner>
    );
  }
  return null;
}

function BottomTabs() {
  const path = usePathname();
  return (
    <nav aria-label="App" className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-4">
        {TABS.map((t) => {
          const on = t.match(path);
          const Icon = t.icon;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-caption ${on ? "text-stamp" : "text-ink-soft"}`}
              >
                <Icon size={20} strokeWidth={1.5} aria-hidden />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** App shell (spec 7.0): top bar, freshness line, server banner, footer, mobile bottom tabs. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <CommandLayer>
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <TopBar />
      <FreshnessLine />
      <ServerBanner />
      <main id="main" className="min-h-[calc(100vh-56px)] flex-1 pb-8">
        {children}
      </main>
      <footer className="border-t border-rule pb-16 md:pb-0">
        <div className="page-grid flex flex-col gap-1 py-6 text-small text-ink-soft sm:flex-row sm:gap-3">
          <Disclaimer className="text-small" />
          <p>Not investment advice.</p>
        </div>
      </footer>
      <BottomTabs />
    </div>
    </CommandLayer>
  );
}
