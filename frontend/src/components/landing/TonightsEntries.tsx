import type { SnapshotFund } from "@/lib/snapshot";
import { ChangeValue } from "@/components/ui/ChangeValue";
import { FundDot } from "@/components/ui/FundChip";
import { DateRangeCaption } from "@/components/ui/Text";

const PER_CHAR_MS = 60;
const STAGGER_MS = 90;

/** NAV digits written left to right like ink (spec 5.2): 60 ms per character, about 900 ms in all. */
function Inked({ text, play, index }: { text: string; play: boolean; index: number }) {
  const chars = Array.from(text).length;
  return (
    <span className="relative inline-block">
      <span className="sr-only">{text}</span>
      <span
        aria-hidden
        className="ink-write"
        data-play={play}
        style={
          {
            "--ink-duration": `${chars * PER_CHAR_MS}ms`,
            "--ink-steps": chars,
            animationDelay: `${index * STAGGER_MS}ms`,
          } as React.CSSProperties
        }
      >
        {text}
      </span>
    </span>
  );
}

/**
 * "Tonight's entries" (spec 5.2 and 15.1): a ruled table of the 5 funds under the hero.
 * Every value is a display string from snapshot.json. Phones get 2-line ledger rows.
 */
export function TonightsEntries({ funds, play, dateRange }: { funds: SnapshotFund[]; play: boolean; dateRange: string | null }) {
  return (
    <section aria-labelledby="tonights-entries" className="flex flex-col gap-3">
      <h2 id="tonights-entries" className="text-small font-medium text-ink-soft">
        Tonight&apos;s entries
      </h2>

      {/* Desktop and tablet: ruled table */}
      <div className="hidden overflow-x-auto border-t-2 border-ink bg-sheet sm:block">
        <table className="w-full border-collapse text-small">
          <caption className="sr-only">Latest NAV for each fund</caption>
          <thead>
            <tr className="border-b border-rule">
              {["Fund", "NAV date", "NAV", "Since previous entry", "Over 30 days"].map((h, i) => (
                <th key={h} scope="col" className={`h-11 px-4 font-medium text-ink-soft ${i < 2 ? "text-left" : "text-right"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {funds.map((f, i) => (
              <tr key={f.scheme_code} className="h-14 border-b border-rule last:border-b-0">
                <th scope="row" className="px-4 text-left font-medium">
                  <a href={`/app/fund/${f.scheme_code}`} className="inline-flex items-center gap-2 rounded-[2px] hover:underline">
                    <FundDot colour={f.colour} />
                    {f.short_name}
                  </a>
                </th>
                <td className="px-4 text-left text-ink-soft">{f.latest.date_display}</td>
                <td className="px-4 text-right text-[16px] font-bold">
                  <Inked text={f.latest.nav_display} play={play} index={i} />
                </td>
                <td className="px-4 text-right">
                  <ChangeValue display={f.latest.change_display} direction={f.latest.direction} />
                </td>
                <td className="px-4 text-right">
                  <ChangeValue display={f.change_30?.pct_display} direction={f.change_30?.direction ?? "flat"} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: 2-line ledger entries (fund and NAV; date and change) */}
      <ul className="border-t-2 border-ink bg-sheet sm:hidden">
        {funds.map((f, i) => (
          <li key={f.scheme_code} className="border-b border-rule last:border-b-0">
            <a href={`/app/fund/${f.scheme_code}`} className="flex min-h-16 flex-col justify-center gap-1 px-4 py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="inline-flex items-center gap-2 font-medium">
                  <FundDot colour={f.colour} />
                  {f.short_name}
                </span>
                <span className="font-bold tabular-nums">
                  <Inked text={f.latest.nav_display} play={play} index={i} />
                </span>
              </span>
              <span className="flex items-baseline justify-between gap-3 text-small text-ink-soft">
                <span>{f.latest.date_display}</span>
                <ChangeValue display={f.latest.change_display} direction={f.latest.direction} iconSize={14} />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <DateRangeCaption range={dateRange} prefix="30-day date range: " />
    </section>
  );
}
