import { AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";

/** Banner (spec 9.13): tinted full-width strip, 20 px icon, one sentence, optional action. No coloured left border. */
export function Banner({ tone = "info", children, action }: { tone?: "info" | "warning"; children: ReactNode; action?: ReactNode }) {
  const bg = tone === "info" ? "bg-[color-mix(in_srgb,var(--stamp)_8%,transparent)]" : "bg-[color-mix(in_srgb,var(--loss)_8%,transparent)]";
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <div role={tone === "warning" ? "alert" : "status"} className={`w-full ${bg}`}>
      <div className="page-grid flex min-h-10 flex-wrap items-center gap-3 py-2 text-small text-ink">
        <Icon aria-hidden size={20} strokeWidth={1.5} className={tone === "info" ? "text-stamp" : "text-loss"} />
        <span className="min-w-0 flex-1">{children}</span>
        {action}
      </div>
    </div>
  );
}
