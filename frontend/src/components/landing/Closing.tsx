import type { Snapshot } from "@/lib/snapshot";
import { ButtonLink } from "@/components/ui/Button";
import { Disclaimer } from "@/components/ui/Text";

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

/** Closing band and footer (spec 5.8). */
export function Closing({ snapshot }: { snapshot: Snapshot }) {
  return (
    <>
      <section aria-label="Open the dashboard" className="page-grid py-12 lg:py-20">
        <div className="obsidian card aurora flex flex-col items-center gap-6 overflow-hidden px-6 py-16 text-center lg:py-24">
          <p className="text-hero max-w-[18ch]">
            Tonight&apos;s entries land by <span className="text-gradient">23:30 IST.</span>
          </p>
          <p className="text-lead max-w-[46ch] text-ink-soft">Open the dashboard to see the five funds, compare them on one scale and ask your own questions.</p>
          <ButtonLink href="/app" className="h-12 px-7">
            Open the dashboard
          </ButtonLink>
        </div>
      </section>
      <footer className="border-t border-rule bg-sheet">
        <div className="page-grid grid gap-8 py-12 md:grid-cols-12">
          <div className="flex flex-col gap-3 md:col-span-7">
            <Disclaimer className="text-small font-medium" />
            <p className="text-small text-ink-soft">
              Data: AMFI NAVs via MFapi.in. NAVs are published on business days only. NAVWatch is not investment advice.
            </p>
            <p className="text-small text-ink-soft">Last updated {snapshot.freshness.saved_display}</p>
          </div>
          <nav aria-label="Footer" className="flex flex-col gap-2 text-small md:col-span-5">
            <a href="/methodology" className="self-start underline underline-offset-[3px]">
              Methodology
            </a>
            {REPO_URL && (
              <a href={REPO_URL} className="self-start underline underline-offset-[3px]">
                Source code on GitHub
              </a>
            )}
            <p className="mt-2 text-ink-soft">The five funds on Groww:</p>
            <ul className="flex flex-col gap-1">
              {snapshot.funds.map((f) => (
                <li key={f.scheme_code}>
                  <a href={f.groww_url} rel="noopener noreferrer" target="_blank" className="underline underline-offset-[3px]">
                    {f.short_name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </>
  );
}
