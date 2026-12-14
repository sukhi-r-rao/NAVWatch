"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Menu, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { WordmarkStamp } from "@/components/ui/StampMark";

const LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#threshold", label: "Try the threshold" },
  { href: "/methodology", label: "Methodology" },
];

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 rounded-md font-display text-[22px] leading-none font-bold">
      <WordmarkStamp size={32} />
      NAVWatch
    </Link>
  );
}

/** Light or dark for the whole site; the dashboard reads the same saved choice. */
function ThemeButton() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "night"), []);
  const flip = () => {
    const next = dark ? "day" : "night";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("navwatch-theme", next);
    setDark(!dark);
  };
  return (
    <button type="button" onClick={flip} aria-label={dark ? "Switch to light" : "Switch to dark"} className="inline-flex size-11 items-center justify-center rounded-lg text-ink-soft hover:text-ink">
      {dark ? <Sun size={20} strokeWidth={1.5} aria-hidden /> : <Moon size={20} strokeWidth={1.5} aria-hidden />}
    </button>
  );
}

/** Landing header (spec 5.1): sticky 64 px, transparent over the hero, sheet + rule after 24 px of scroll. */
export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={`sticky top-0 z-30 h-16 border-b transition-colors duration-200 ${
        scrolled ? "border-rule bg-paper/75 backdrop-blur-xl" : "border-transparent bg-transparent"
      }`}
    >
      <div className="page-grid flex h-full items-center justify-between">
        <Wordmark />
        <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-md text-small font-medium text-ink-soft hover:text-ink">
              {l.label}
            </a>
          ))}
          <ThemeButton />
          <ButtonLink href="/app">Open the dashboard</ButtonLink>
        </nav>

        <div className="ml-auto md:hidden">
          <ThemeButton />
        </div>

        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <button type="button" aria-label="Open menu" className="-mr-2 inline-flex size-11 items-center justify-center rounded-lg md:hidden">
              <Menu size={20} strokeWidth={1.5} aria-hidden />
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
            <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[min(88vw,360px)] flex-col gap-2 bg-sheet px-5 pt-3 pb-8 shadow-float">
              <div className="flex h-12 items-center justify-between">
                <Dialog.Title className="text-small font-medium text-ink-soft">Menu</Dialog.Title>
                <Dialog.Close asChild>
                  <button type="button" aria-label="Close menu" className="-mr-2 inline-flex size-11 items-center justify-center rounded-lg">
                    <X size={20} strokeWidth={1.5} aria-hidden />
                  </button>
                </Dialog.Close>
              </div>
              <Dialog.Description className="sr-only">Site links</Dialog.Description>
              {LINKS.map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="flex min-h-12 items-center border-b border-rule text-body font-medium">
                  {l.label}
                </a>
              ))}
              <ButtonLink href="/app" className="mt-6 w-full justify-center">
                Open the dashboard
              </ButtonLink>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </header>
  );
}
