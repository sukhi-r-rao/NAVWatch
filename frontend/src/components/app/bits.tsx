"use client";

import { Database } from "lucide-react";
import type { Source } from "@/lib/server";

/** Shown wherever a page is drawing from last night's snapshot instead of the live API (spec 7.7). */
export function SnapshotLabel({ source }: { source: Source }) {
  if (source !== "snapshot") return null;
  return (
    <p className="inline-flex items-center gap-1.5 text-caption text-ink-soft">
      <Database size={14} strokeWidth={1.5} aria-hidden />
      From last night&apos;s snapshot
    </p>
  );
}

/** Error with no snapshot to fall back on. */
export function LoadError({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-[10px] border border-dashed border-rule bg-paper p-6 text-body text-ink-soft">
      {message}
    </div>
  );
}
