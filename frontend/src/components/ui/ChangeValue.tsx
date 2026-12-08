import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { NumberTicker } from "./NumberTicker";

/**
 * Change value (spec 9.3): the backend's display string (real minus sign, 2 decimals),
 * an arrow icon and gain/loss colour. 0.00% is ink-soft with no icon. Never computes.
 */
export function ChangeValue({
  display,
  direction,
  className = "",
  iconSize = 16,
  animate = false,
}: {
  /** Roll the digits to each new value (spec 9.4), e.g. when a period switch changes it. */
  animate?: boolean;
  display: string | null | undefined;
  direction: "up" | "down" | "flat";
  className?: string;
  iconSize?: number;
}) {
  if (!display) return <span className={`text-ink-soft ${className}`}>Not enough data</span>;
  const tone = direction === "up" ? "text-gain" : direction === "down" ? "text-loss" : "text-ink-soft";
  const Icon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : null;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${tone} ${className}`}>
      {Icon && <Icon aria-hidden size={iconSize} strokeWidth={1.5} />}
      {animate ? <NumberTicker value={display} /> : <span>{display}</span>}
    </span>
  );
}
