"use client";

import * as RT from "@radix-ui/react-tooltip";
import { useState, type ReactNode } from "react";

/** Tooltip (spec 9.12): ink background, sheet text, 12 px, 6 px radius, 300 ms hover delay. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RT.Provider delayDuration={300}>{children}</RT.Provider>;
}

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <RT.Root open={open} onOpenChange={setOpen}>
      {/* A click or tap shows it too: touch screens have no hover, and Radix would otherwise close it. */}
      <RT.Trigger
        asChild
        onClick={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </RT.Trigger>
      <RT.Portal>
        <RT.Content
          sideOffset={6}
          className="z-50 max-w-[260px] rounded-lg bg-ink px-2.5 py-1.5 text-[12px] leading-4 text-sheet shadow-float"
        >
          {content}
          <RT.Arrow className="fill-ink" />
        </RT.Content>
      </RT.Portal>
    </RT.Root>
  );
}
