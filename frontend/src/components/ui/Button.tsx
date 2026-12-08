import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/** Button (spec 9.1): primary ink fill, secondary outline, or text link. */
type Variant = "primary" | "secondary" | "text";

const base =
  "inline-flex cursor-pointer items-center justify-center gap-2 font-semibold transition-all duration-200 active:translate-y-px disabled:opacity-50 disabled:pointer-events-none";
const variants: Record<Variant, string> = {
  primary: "h-10 px-4 rounded-[10px] bg-accent text-accent-ink hover:brightness-105 hover:shadow-[0_8px_26px_color-mix(in_srgb,var(--accent)_45%,transparent)]",
  secondary: "h-10 px-4 rounded-[10px] border border-rule bg-sheet/60 text-ink hover:border-stamp hover:bg-surface",
  text: "text-ink underline decoration-1 underline-offset-[3px] hover:decoration-2 rounded-md",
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
