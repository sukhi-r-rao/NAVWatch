"use client";

/** The Recharts part of the fund NAV chart; loaded lazily by FundChart so Recharts isn't in the first load. */
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Day } from "@/lib/api-types";

export type Point = Day & { y: number; label: string };

export default function FundLineChart({ data, ticks, colour }: { data: Point[]; ticks: string[]; colour: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart accessibilityLayer={false} data={data} margin={{ top: 12, right: 12, bottom: 0, left: 4 }}>
        <CartesianGrid stroke="var(--rule)" strokeOpacity={0.6} vertical={false} />
        <XAxis dataKey="label" ticks={ticks} tick={{ fill: "var(--ink-soft)", fontSize: 12 }} tickLine={false} axisLine={{ stroke: "var(--rule)" }} />
        <YAxis
          domain={["auto", "auto"]}
          tickCount={4}
          tick={{ fill: "var(--ink-soft)", fontSize: 12 }}
          tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}
          tickLine={false}
          axisLine={false}
          width={72}
        />
        <Tooltip
          cursor={{ stroke: "var(--ink-soft)", strokeDasharray: "3 3" }}
          content={({ active, payload }) => {
            const p = active && payload?.[0] ? (payload[0].payload as Point) : null;
            return p ? (
              <div className="rounded-[3px] bg-ink px-2.5 py-1.5 text-[12px] leading-4 text-sheet shadow-float">
                {p.date_display}, {p.nav_display}
                {p.pct_display ? `, ${p.pct_display}` : ""}
              </div>
            ) : null;
          }}
        />
        <Line
          type="monotone"
          dataKey="y"
          stroke={colour}
          strokeWidth={2}
          isAnimationActive={false}
          dot={(props: { cx?: number; cy?: number; payload?: Point; index?: number }) =>
            props.payload?.crossed ? (
              <circle key={props.index} cx={props.cx} cy={props.cy} r={3} fill="var(--stamp)" />
            ) : (
              <g key={props.index} />
            )
          }
          activeDot={{ r: 4, stroke: "var(--sheet)", strokeWidth: 2, fill: colour }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
