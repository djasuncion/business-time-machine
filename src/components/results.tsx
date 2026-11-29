import type { Interval } from "@/model/gate";
import type { WhatIf } from "@/model/whatif";
import { hours, percent } from "./prediction";

const money = (v: number): string => `${v < 0 ? "-" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const count = (v: number): string => Math.round(v).toLocaleString("en-US");
const range = (i: Interval, show: (v: number) => string): string => `${show(i.p5)} to ${show(i.p95)}`;

function Row({ label, base, auto, show }: { label: string; base: Interval; auto: Interval; show: (v: number) => string }) {
  return (
    <tr className="border-b border-rule align-top">
      <th scope="row" className="py-2 pr-3 text-left font-normal">
        {label}
      </th>
      {[base, auto].map((i, k) => (
        <td key={k} className="py-2 pr-3 text-right">
          <span className="font-semibold">{show(i.median)}</span>
          <span className="block text-sm text-faded">{range(i, show)}</span>
        </td>
      ))}
    </tr>
  );
}

export function Results({ result, name, edited, costs }: { result: WhatIf; name: string; edited: boolean; costs: { setup: number; monthly: number } }) {
  const { lateAvoided: avoided, baseline, automated } = result;
  const headline = !result.clearEffect
    ? "No clear effect"
    : avoided.median > 0
      ? `About ${count(avoided.median)} fewer late orders`
      : `About ${count(-avoided.median)} more late orders`;
  return (
    <div data-testid="results" className="docket p-4">
      {edited && <p className="mb-3 border-2 border-ink bg-paper p-2 font-semibold">Your assumptions, not checked against weeks 3 and 4</p>}
      <h3 className="text-3xl font-bold">{headline}</h3>
      <p className="mb-1">
        {name} over the month: {range(avoided, count)} late orders avoided out of {result.orders.toLocaleString("en-US")}, in 90% of{" "}
        {result.runs.toLocaleString("en-US")} runs.
      </p>
      <p className="mb-4 font-semibold">Results are estimates.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Operations, simulated">
          <table className="w-full">
            <caption className="text-left text-sm text-faded">Both columns are simulated, so they compare like with like. Ranges are 90%.</caption>
            <thead>
              <tr className="border-b-2 border-ink">
                <td />
                <th scope="col" className="py-1 pr-3 text-right">
                  Simulated baseline
                </th>
                <th scope="col" className="py-1 pr-3 text-right">
                  With automation
                </th>
              </tr>
            </thead>
            <tbody>
              <Row label="Late orders" base={baseline.lateCount} auto={automated.lateCount} show={count} />
              <Row label="Late rate" base={baseline.lateRate} auto={automated.lateRate} show={(v) => percent(v)} />
              <Row label="Median cycle time" base={baseline.medianCycleMin} auto={automated.medianCycleMin} show={hours} />
              <Row label="Staff hours worked" base={baseline.staffHours} auto={automated.staffHours} show={count} />
            </tbody>
          </table>
        </div>
        <dl className="grid grid-cols-[1fr_auto] content-start gap-y-2">
          {(
            [
              ["Value of late orders avoided", result.valueOfLateAvoided],
              ["Value of staff hours saved", result.valueOfStaffSaved],
              ["Net for the month, after the monthly cost", result.netMonth],
              ["Net after setup too, in the first month", result.netAfterSetup],
            ] as const
          ).map(([label, i]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="text-right">
                <span className="font-semibold">{money(i.median)}</span>
                <span className="block text-sm text-faded">{range(i, money)}</span>
              </dd>
            </div>
          ))}
          <dt>Staff hours saved</dt>
          <dd className="text-right">
            <span className="font-semibold">{count(result.staffHoursSaved.median)}</span>
            <span className="block text-sm text-faded">{range(result.staffHoursSaved, count)}</span>
          </dd>
          <dt>Setup cost</dt>
          <dd className="text-right">{money(costs.setup)}</dd>
          <dt>Monthly cost</dt>
          <dd className="text-right">{money(costs.monthly)}</dd>
          <dt className="col-span-2 text-sm text-faded">
            Failures and the extra work they cause are included in every run. Staff hours have a cash value only if the time is no longer paid for or goes to
            other work.
          </dt>
        </dl>
      </div>
    </div>
  );
}
