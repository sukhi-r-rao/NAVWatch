/** Date range caption (spec 9.15): required under every chart, table and answer (main spec G2). */
export function DateRangeCaption({ range, prefix = "Date range: ", className = "" }: { range: string | null | undefined; prefix?: string; className?: string }) {
  if (!range) return null;
  return (
    <p className={`text-caption text-ink-soft ${className}`}>
      {prefix}
      <span className="nowrap">{range}</span>
    </p>
  );
}

export const DISCLAIMER = "Past performance doesn't guarantee future returns.";

/** Disclaimer (spec 9.16): one component so the wording can never drift. */
export function Disclaimer({ className = "", italic = false }: { className?: string; italic?: boolean }) {
  return <p className={`${italic ? "italic" : ""} ${className}`}>{DISCLAIMER}</p>;
}
