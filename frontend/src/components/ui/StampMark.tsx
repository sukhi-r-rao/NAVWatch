import Image from "next/image";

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
      className={`text-label inline-flex items-center gap-1.5 rounded-md border border-stamp bg-sheet px-2 py-1 text-stamp ${className}`}
      style={style}
    >
      <span className="inline-block size-1.5 rounded-full bg-stamp" />
      {label}
    </span>
  );
}

/** The NAVWatch logo (the owner's artwork, public/logo.png). Decorative: the name sits beside it. */
export function WordmarkStamp({ size = 28 }: { size?: number }) {
  return <Image src="/logo.png" alt="" aria-hidden width={size} height={size} className="shrink-0" priority />;
}
