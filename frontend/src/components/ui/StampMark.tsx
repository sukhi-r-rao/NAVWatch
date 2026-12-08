/** Status label: flat mono caps with a 1 px accent border (replaces the old tilted ink stamp). */
export function StampMark({
  label = "Not answered",
  className = "",
  style,
}: {
  label?: "Not answered" | "Tonight's entry";
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden
      className={`text-label inline-flex items-center gap-1.5 rounded-[2px] border border-stamp bg-sheet px-2 py-1 text-stamp ${className}`}
      style={style}
    >
      <span className="inline-block size-1.5 rounded-full bg-stamp" />
      {label}
    </span>
  );
}

/** Wordmark mark (dealt: "arc"): a quarter arc over a baseline, in the accent. */
export function WordmarkStamp({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 16 16">
      <path d="M2 14 A12 12 0 0 1 14 2" fill="none" stroke="var(--stamp)" strokeWidth={2.5} strokeLinecap="square" />
      <path d="M2 14 H14" stroke="var(--stamp)" strokeWidth={2.5} />
    </svg>
  );
}
