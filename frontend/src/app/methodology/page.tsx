import katex from "katex";
import type { Metadata } from "next";
import Link from "next/link";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { Methodology } from "@/components/methodology/Methodology";
import { FORMULAS, type FormulaKey } from "@/components/methodology/formulas";
import { Disclaimer } from "@/components/ui/Text";
import { snapshot } from "@/lib/snapshot";

export const metadata: Metadata = {
  title: "Methodology – NAVWatch",
  description: "Where NAVWatch's data comes from, when it updates, and how every change, alert and risk figure is calculated.",
};

/** Methodology (spec 8.1): a long-form reading page; worked examples use the latest saved NAVs. */
/** The fixed formulas are rendered here, on the server, so the page ships no KaTeX code for them. */
const RENDERED = Object.fromEntries(
  Object.entries(FORMULAS).map(([k, tex]) => [k, katex.renderToString(tex, { throwOnError: false, displayMode: true, output: "html" })]),
) as Record<FormulaKey, string>;

export default function MethodologyPage() {
  return (
    <>
      <LandingHeader />
      <main id="main" className="bg-paper text-ink">
        <Methodology initial={snapshot} formulas={RENDERED} />
      </main>
      <footer className="border-t border-rule bg-paper">
        <div className="page-grid flex flex-col gap-2 py-8 text-small text-ink-soft sm:flex-row sm:items-center sm:gap-4">
          <Disclaimer />
          <p>NAVWatch is not investment advice.</p>
          <Link href="/app" className="font-medium text-ink underline underline-offset-[3px] sm:ml-auto">
            Open the dashboard
          </Link>
        </div>
      </footer>
    </>
  );
}
