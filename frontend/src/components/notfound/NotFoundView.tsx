import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { FundDot } from "@/components/ui/FundChip";

/** Small Scene A variant (spec 8.2): one slate ribbon across a ruled ledger page and off its right edge. */
function LostRibbon() {
  const rules = Array.from({ length: 9 }, (_, i) => 52 + i * 16);
  return (
    <svg viewBox="0 0 360 220" width="360" height="220" aria-hidden className="h-auto w-full max-w-[360px]">
      <defs>
        <clipPath id="nf-page">
          <path d="M40 40 L300 28 L320 196 L52 204 Z" />
        </clipPath>
      </defs>
      <path d="M40 40 L300 28 L320 196 L52 204 Z" fill="var(--sheet)" stroke="var(--rule)" />
      <g clipPath="url(#nf-page)">
        {rules.map((y, i) => (
          <line key={y} x1="30" x2="330" y1={y - i * 0.6} y2={y - 12 - i * 0.6} stroke="var(--rule)" strokeWidth="1" />
        ))}
        <line x1="78" x2="86" y1="30" y2="210" stroke="var(--loss)" strokeOpacity="0.35" />
      </g>
      <path
        d="M58 150 C 100 138, 120 160, 160 128 S 220 120, 250 96 S 310 80, 352 58"
        fill="none"
        stroke="var(--ink-soft)"
        strokeWidth="5"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset="1"
        style={{ animation: "draw-line 1.4s cubic-bezier(0.2,0,0,1) 0.2s forwards" }}
      />
    </svg>
  );
}

export type FundLink = { scheme_code: number; short_name: string; colour: string };

/** 404 page body (spec 8.2). With `code`, it explains that the fund isn't tracked and lists the five. */
export function NotFoundView({ code, funds }: { code?: string; funds?: FundLink[] }) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-6 bg-paper px-5 py-16 text-center text-ink">
      <LostRibbon />
      <h1 className="text-page-title">This page isn&apos;t in the ledger.</h1>
      {code ? (
        <>
          <p className="max-w-[48ch] text-lead text-ink-soft">NAVWatch tracks 5 funds, and {code} isn&apos;t one of them.</p>
          {funds && funds.length > 0 && (
            <ul className="flex flex-wrap justify-center gap-2">
              {funds.map((f) => (
                <li key={f.scheme_code}>
                  <Link href={`/app/fund/${f.scheme_code}`} className="inline-flex h-9 items-center gap-2 rounded-[3px] border border-rule bg-sheet px-3 text-small font-medium hover:border-ink-soft">
                    <FundDot colour={f.colour} />
                    {f.short_name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="max-w-[48ch] text-lead text-ink-soft">The address may be mistyped, or the page has moved.</p>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/app" className={buttonClass("primary")}>
          Go to the dashboard
        </Link>
        <Link href="/" className={buttonClass("secondary")}>
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
