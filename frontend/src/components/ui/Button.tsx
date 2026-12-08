import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/** Button (spec 9.1): primary ink fill, secondary outline, or text link. */
type Variant = "primary" | "secondary" | "text";

const base =
  "inline-flex items-center justify-center gap-2 font-medium transition-colors duration-[120ms] active:translate-y-px disabled:opacity-50 disabled:pointer-events-none";
const variants: Record<Variant, string> = {
  primary: "h-10 px-4 rounded-[6px] bg-ink text-sheet hover:bg-[color-mix(in_srgb,var(--ink)_88%,var(--stamp))]",
  secondary: "h-10 px-4 rounded-[6px] border border-ink text-ink bg-transparent hover:bg-sheet",
  text: "text-ink underline decoration-1 underline-offset-[3px] hover:decoration-2 rounded-[2px]",
};

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `${base} ${variants[variant]} ${extra}`;
}

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string; variant?: Variant; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass(variant, className)} {...props}>
      {children}
    </Link>
  );
}
