import { CloudDownload, Database, Landmark, RotateCcw } from "lucide-react";
import { Reveal } from "@/components/fx/Reveal";

const STEPS = [
  { time: "21:00–23:00", icon: Landmark, title: "AMFI publishes", body: "Fund houses report each scheme's NAV after markets close." },
  { time: "23:30", icon: CloudDownload, title: "NAVWatch fetches", body: "One request per fund to MFapi, which serves AMFI's figures." },
  { time: "23:31", icon: Database, title: "Cleaned and stored", body: "Each NAV is checked, kept as an exact entry and indexed. Saved dates are skipped." },
  { time: "09:00", icon: RotateCcw, title: "Catch-up run", body: "Anything published late, or missed by a failed run, is filled in." },
];

/** How a night works (spec 5.3): four steps on a timeline. */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="border-y border-rule bg-sheet/50">
      <div className="page-grid py-16 lg:py-28">
        <Reveal className="mb-12 flex max-w-2xl flex-col gap-3">
          <p className="text-label text-stamp">Every night</p>
          <h2 id="how-title" className="text-section">
            The same four steps, whether or not you are watching
          </h2>
        </Reveal>
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.time}>
              <Reveal delay={i * 120} className="h-full">
                <div className="card card-hover relative h-full p-5">
                  <div className="mb-6 flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-surface text-stamp">
                      <s.icon size={20} strokeWidth={1.75} aria-hidden />
                    </span>
                    <span className="text-label text-ink-soft">{s.time}</span>
                  </div>
                  <h3 className="text-[17px] font-semibold">{s.title}</h3>
                  <p className="mt-2 text-small text-ink-soft">{s.body}</p>
                  <span aria-hidden className="absolute inset-x-5 bottom-0 h-px bg-gradient-to-r from-transparent via-stamp to-transparent opacity-60" />
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
