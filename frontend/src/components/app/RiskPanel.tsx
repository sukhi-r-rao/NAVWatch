"use client";

import { Info } from "lucide-react";
import type { ReactNode } from "react";
import type { Risk } from "@/lib/api-types";
import { Tooltip } from "@/components/ui/Tooltip";
import { DateRangeCaption } from "@/components/ui/Text";

function Row({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-start justify-between gap-4 border-b border-rule py-3">
      <dt className="inline-flex items-center gap-1.5 text-small text-ink-soft">
        {label}
        {info && (
          <Tooltip content={`${label}: ${info.charAt(0).toLowerCase()}${info.slice(1)}`}>
            <button type="button" aria-label={`About ${label}`} className="inline-flex size-6 items-center justify-center rounded-full hover:text-ink">
              <Info size={14} strokeWidth={1.5} aria-hidden />
            </button>
          </Tooltip>
        )}
      </dt>
      <dd className="text-right text-small font-medium tabular-nums">{children}</dd>
    </div>
  );
}

/** "Past 30 days" panel (spec 7.2): the main spec's risk figures as a ruled list. */
export function RiskPanel({ risk }: { risk: Risk }) {
  return (
    <section aria-labelledby="risk-title" className="flex flex-col gap-2">
      <h2 id="risk-title" className="text-[20px] leading-7 font-bold">
        {risk.label}
      </h2>
      {!risk.enough_data ? (
        <p className="text-small text-ink-soft">Not enough saved entries yet to work out these figures.</p>
      ) : (
        <dl className="border-t border-rule">
          <Row label="Volatility" info={risk.info.volatility}>
            {risk.volatility_display}
          </Row>
          <Row label="Max drawdown" info={risk.info.max_drawdown}>
            <span className="flex flex-col items-end">
              {risk.max_drawdown_display}
              {risk.drawdown_dates_display && <span className="text-caption font-normal text-ink-soft">{risk.drawdown_dates_display}</span>}
            </span>
          </Row>
          <Row label="Best day" info={risk.info.best_day}>
            {risk.best_day ? (
              <span className="flex flex-col items-end">
                <span className="text-gain">{risk.best_day.pct_display}</span>
                <span className="text-caption font-normal text-ink-soft">{risk.best_day.date_display}</span>
              </span>
            ) : (
              "–"
            )}
          </Row>
          <Row label="Worst day" info={risk.info.worst_day}>
            {risk.worst_day ? (
              <span className="flex flex-col items-end">
                <span className="text-loss">{risk.worst_day.pct_display}</span>
                <span className="text-caption font-normal text-ink-soft">{risk.worst_day.date_display}</span>
              </span>
            ) : (
              "–"
            )}
          </Row>
          <Row label="Up and down days" info={risk.info.up_down}>
            {risk.up_down_display}
          </Row>
        </dl>
      )}
      <DateRangeCaption range={risk.date_range} />
    </section>
  );
}
