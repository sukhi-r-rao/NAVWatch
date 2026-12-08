import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { snapshot } from "@/lib/snapshot";
import { smooth } from "@/components/three/ledgerLayout";

export const alt = "NAVWatch – A passbook for five HDFC funds that fills itself in every night.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Open Graph image (spec 5.9): headline on the left, the 5 ribbons as 2D paths from the snapshot on the right. */
export default function OpengraphImage() {
  const logo = `data:image/png;base64,${readFileSync(join(process.cwd(), "public/logo.png")).toString("base64")}`;
  const W = 560, H = 420;
  const all = snapshot.funds.flatMap((f) => f.indexed_series.map((p) => Number(p.indexed)));
  const lo = Math.min(...all, 100), hi = Math.max(...all, 100);
  const paths = snapshot.funds.map((f, k) => {
    const n = f.indexed_series.length;
    const pts = f.indexed_series.map((p, i) => {
      const x = 20 + (i / Math.max(1, n - 1)) * (W - 60);
      const y = 40 + k * 18 + (1 - (Number(p.indexed) - lo) / Math.max(0.01, hi - lo)) * (H - 160);
      return [x, y] as [number, number];
    });
    const sm = smooth(pts, 6);
    return { d: sm.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" "), colour: f.colour, end: sm[sm.length - 1] };
  });

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#F5F1E9", color: "#242320", padding: 64 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 520 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 30, fontWeight: 800 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={52} height={52} alt="" />
            NAVWatch
          </div>
          <div style={{ fontSize: 60, lineHeight: 1.05, fontWeight: 800, letterSpacing: -1.8 }}>
            A passbook for five HDFC funds that fills itself in every night.
          </div>
          <div style={{ display: "flex", fontSize: 22, color: "#57534A" }}>{`Last entry: ${snapshot.freshness.as_of_display ?? "–"}`}</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
            {Array.from({ length: 14 }, (_, i) => (
              <line key={i} x1={0} x2={W} y1={30 + i * 28} y2={30 + i * 28} stroke="#D8CFC0" strokeWidth={1} />
            ))}
            {paths.map((p) => (
              <path key={p.colour} d={p.d} fill="none" stroke={p.colour} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {paths.map((p) => (
              <circle key={`d${p.colour}`} cx={p.end[0]} cy={p.end[1]} r={7} fill="#B69B72" />
            ))}
          </svg>
        </div>
      </div>
    ),
    size,
  );
}
