import type { ComponentProps } from "react";

/** Fund chip (spec 9.2): fully rounded, 8 px dot in the fund colour plus the short name. */
export function FundDot({ colour, size = 8 }: { colour: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: colour }} />;
}

export function FundChip({
  name,
  colour,
  selected = false,
  as = "span",
  className = "",
  ...props
}: { name: string; colour: string; selected?: boolean; as?: "span" | "button" } & ComponentProps<"button">) {
  const cls = `inline-flex h-6 items-center gap-2 rounded-[3px] px-2.5 text-small whitespace-nowrap border ${
    selected ? "bg-sheet" : "border-transparent bg-transparent"
  } ${as === "button" ? "cursor-pointer hover:bg-sheet transition-colors duration-[120ms] min-h-11 md:min-h-6" : ""} ${className}`;
  const style = selected ? { borderColor: colour } : undefined;
  if (as === "button") {
    return (
      <button type="button" className={cls} style={style} {...props}>
        <FundDot colour={colour} />
        {name}
      </button>
    );
  }
  return (
    <span className={cls} style={style}>
      <FundDot colour={colour} />
      {name}
    </span>
  );
}
