import type { Actual, Mark, MarkId, Prediction } from "@/model/gate";
import type { Site, SiteData } from "@/site/site";
import { Section } from "./ui/controls";

export const percent = (v: number, digits = 1): string => `${(v * 100).toFixed(digits)}%`;
export const hours = (min: number): string => `${(min / 60).toFixed(1)} h`;

const MARK_TEXT: Record<MarkId, { label: string; show: (m: Mark) => string }> = {
  "late-error": { label: "Late rate is close", show: (m) => `off by ${(m.value * 100).toFixed(1)} points, limit ${m.limit * 100}` },
  "cycle-error": { label: "Cycle time is close", show: (m) => `off by ${percent(m.value)}, limit ${percent(m.limit, 0)}` },
  "late-range": { label: "Actual late rate is inside the range", show: (m) => (m.value > 0 ? `outside by ${(m.value * 100).toFixed(1)} points` : "inside") },
  "cycle-range": { label: "Actual cycle time is inside the range", show: (m) => (m.value > 0 ? `outside by ${hours(m.value)}` : "inside") },
  "late-width": { label: "Late rate range is narrow enough", show: (m) => `${(m.value * 100).toFixed(1)} points wide, limit ${m.limit * 100}` },
  "cycle-width": { label: "Cycle time range is narrow enough", show: (m) => `${percent(m.value)} wide, limit ${percent(m.limit, 0)}` },
};

const LOCK_REASONS = {
  "not-scored": "Weeks 3 and 4 have not been scored yet, so there is nothing to show.",
  "hash-mismatch": "The model changed after it was scored, so the score no longer counts.",
  incomplete: "The score is incomplete.",
  missed: "The prediction missed a mark set before the test, so no what-if result is shown.",
} as const;

function Bar({ label, low, mid, high, actual, show }: { label: string; low: number; mid: number; high: number; actual: number; show: (v: number) => string }) {
  const from = Math.min(low, actual) - (high - low) * 0.6;
  const to = Math.max(high, actual) + (high - low) * 0.6;
  const at = (v: number): string => `${((v - from) / (to - from)) * 100}%`;
  return (
    <div className="docket p-4">
      <h3 className="text-xl font-semibold">{label}</h3>
      <div aria-hidden="true" className="relative my-5 h-8">
        <div className="absolute top-1/2 h-0.5 w-full bg-rule" />
        <div className="absolute top-2 h-4 border-2 border-ink bg-paper" style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }} />
        <div className="absolute top-1 h-6 w-1 bg-ink" style={{ left: at(mid) }} />
        <div className="absolute -top-1 h-10 w-0.5 bg-ink" style={{ left: at(actual) }}>
          <span className="absolute -top-2 -left-1.5 h-3.5 w-3.5 rotate-45 border-2 border-ink bg-docket" />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4">
        <dt className="text-faded">Predicted</dt>
        <dd className="text-right font-semibold">{show(mid)}</dd>
        <dt className="text-faded">90% range</dt>
        <dd className="text-right">
          {show(low)} to {show(high)}
        </dd>
        <dt className="text-faded">What happened (diamond)</dt>
        <dd className="text-right font-semibold">{show(actual)}</dd>
      </dl>
    </div>
  );
}

export function PredictionCheck({ data, site, confirmed }: { data: SiteData; site: Site; confirmed: boolean }) {
  const score = data.score;
  const prediction = score?.prediction as Prediction | undefined;
  const actual = score?.actual as Actual | undefined;
  return (
    <Section id="check" number={2} title="Can it predict what already happened?">
      <p className="mb-5 max-w-prose">
        The simulator learned from weeks 1 and 2 only. It then predicted weeks 3 and 4, which were kept hidden while it was built. The six marks were fixed
        beforehand.
      </p>
      {!confirmed ? (
        <p className="docket p-4 text-lg">Confirm the process map above to see the check.</p>
      ) : (
        <>
          {score && prediction && actual ? (
            <>
              <div className="grid gap-6 md:grid-cols-2">
                <Bar label="Late orders" low={prediction.lateRate.p5} mid={prediction.lateRate.median} high={prediction.lateRate.p95} actual={actual.lateRate} show={(v) => percent(v)} />
                <Bar
                  label="Median cycle time"
                  low={prediction.medianCycleMin.p5}
                  mid={prediction.medianCycleMin.median}
                  high={prediction.medianCycleMin.p95}
                  actual={actual.medianCycleMin}
                  show={hours}
                />
              </div>
              <ul className="docket mt-6 divide-y divide-rule px-4">
                {score.marks.map((m) => (
                  <li key={m.id} className="grid gap-x-4 py-2 sm:grid-cols-[5rem_1fr_auto]">
                    <span className={`font-head text-lg font-bold ${m.pass ? "" : "text-late"}`}>{m.pass ? "✓ PASS" : "✕ MISS"}</span>
                    <span>{MARK_TEXT[m.id].label}</span>
                    <span className="text-faded">{MARK_TEXT[m.id].show(m)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-faded">
                {score.scoredOrders} orders, {score.runs.toLocaleString()} simulated runs.
              </p>
            </>
          ) : null}
          <p role="status" className="docket mt-6 p-4 text-lg font-semibold">
            {site.gate.open ? "All six marks pass. What-if results are unlocked." : `Locked. ${LOCK_REASONS[site.gate.reason]}`}
          </p>
        </>
      )}
    </Section>
  );
}
