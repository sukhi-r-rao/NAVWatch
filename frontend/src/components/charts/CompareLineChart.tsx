"use client";

/** The Recharts part of the indexed compare chart; loaded lazily so Recharts isn't in the first load. */
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CompareFund, Identity } from "@/lib/api-types";

export type Row = { date: string; label: string } & Record<string, number | string>;

export default function CompareLineChart({
  funds,
  focus,
  rows,
  display,
  byCode,
}: {
  funds: CompareFund[];
  focus: number | null;
  rows: Row[];
  display: Map<string, string>;
  byCode: Map<number, Identity>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart accessibilityLayer={false} data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="var(--rule)" strokeOpacity={0.6} vertical={false} />
        <XAxis dataKey="label" tick={{ fill: "var(--ink-soft)", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--rule)" }} interval="preserveStartEnd" minTickGap={24} />
        <YAxis
          domain={[(min: number) => Math.floor(min), (max: number) => Math.ceil(max)]}
          allowDecimals={false}
          tick={{ fill: "var(--ink-soft)", fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={48}
        />
        <Tooltip
          cursor={{ stroke: "var(--ink-soft)", strokeDasharray: "3 3" }}
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <div className="rounded-[6px] bg-ink px-3 py-2 text-[12px] leading-5 text-sheet shadow-float">
                <p className="font-bold">{label}</p>
                {payload.map((p) => {
                  const code = Number(p.dataKey);
                  const id = byCode.get(code);
                  const row = p.payload as Row;
                  return (
                    <p key={code} className="flex items-center gap-2">
                      <span className="inline-block size-2 rounded-full" style={{ background: id?.colour }} />
                      {id?.short_name}: {display.get(`${row.date}|${code}`)}
                    </p>
                  );
                })}
              </div>
            ) : null
          }
        />
        {funds.map((cf) => (
          <Line
            key={cf.identity.scheme_code}
            type="monotone"
            dataKey={String(cf.identity.scheme_code)}
            stroke={cf.identity.colour}
            strokeWidth={2}
            strokeOpacity={focus === null || focus === cf.identity.scheme_code ? 1 : 0.2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--sheet)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
