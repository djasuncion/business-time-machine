import type { AutomationId } from "@/engine/automation";
import type { StaffedStep } from "@/engine/simulate";
import { AUTOMATION_NAMES, type Assumptions } from "@/site/site";
import { Button, NumberField } from "./ui/controls";

const STEPS: readonly StaffedStep[] = ["payment", "stock", "proof", "pack"];
const name = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

export function AssumptionsPanel({
  value,
  original,
  id,
  onChange,
  onReset,
}: {
  value: Assumptions;
  original: Assumptions;
  id: AutomationId;
  onChange: (next: Assumptions) => void;
  onReset: () => void;
}) {
  const set = (edit: (a: Assumptions) => void): void => {
    const next = structuredClone(value);
    edit(next);
    onChange(next);
  };
  const a = value.automations[id];
  const field = (label: string, unit: string, get: (x: Assumptions) => number, put: (x: Assumptions, v: number) => void, source: string, min: number, max: number, step: number) => (
    <NumberField
      key={label}
      label={label}
      unit={unit}
      value={get(value)}
      source={source}
      edited={get(value) !== get(original)}
      onReset={() => set((x) => put(x, get(original)))}
      min={min}
      max={max}
      step={step}
      onChange={(v) => set((x) => put(x, v))}
      whole={unit === "people"}
    />
  );
  const records = "From the records of weeks 1 and 2";
  const company = "From the company file";
  const auto = "Automation default";
  const cost = "Cost default";
  return (
    <details className="docket p-4">
      <summary className="cursor-pointer py-2 font-head text-2xl font-semibold">Every assumption, editable</summary>
      <div className="mt-3 grid gap-x-8 gap-y-6 lg:grid-cols-3">
        <fieldset>
          <legend className="font-head text-xl font-semibold">{AUTOMATION_NAMES[id]}</legend>
          {field("Orders covered", "share, 0 to 1", (x) => x.automations[id].coverage, (x, v) => (x.automations[id].coverage = v), auto, 0, 1, 0.01)}
          {field("Time on covered orders", "share of normal", (x) => x.automations[id].timeMultiplier, (x, v) => (x.automations[id].timeMultiplier = v), auto, 0.01, 2, 0.01)}
          {field("Failure rate", "share, 0 to 1", (x) => x.automations[id].failureRate, (x, v) => (x.automations[id].failureRate = v), auto, 0, 1, 0.01)}
          {a.target === "work" &&
            field("Extra work when it fails", "staff minutes", (x) => x.automations[id].failureExtraMin, (x, v) => (x.automations[id].failureExtraMin = v), auto, 0, 480, 1)}
          {field("Setup cost", "$", (x) => x.costs[id].setup, (x, v) => (x.costs[id].setup = v), cost, 0, 100000, 1)}
          {field("Monthly cost", "$", (x) => x.costs[id].monthly, (x, v) => (x.costs[id].monthly = v), cost, 0, 100000, 1)}
          {field("Staff hour", "$", (x) => x.staffHour, (x, v) => (x.staffHour = v), cost, 0, 1000, 1)}
          {field("Late order", "$", (x) => x.lateOrder, (x, v) => (x.lateOrder = v), cost, 0, 10000, 1)}
        </fieldset>
        <fieldset>
          <legend className="font-head text-xl font-semibold">Work per order</legend>
          {STEPS.map((s) => field(`${name(s)} time`, "mean minutes", (x) => x.fit.work[s].meanMin, (x, v) => (x.fit.work[s].meanMin = v), records, 0.1, 480, 0.1))}
          {STEPS.map((s) => field(`${name(s)} spread`, "log scale", (x) => x.fit.work[s].sigma, (x, v) => (x.fit.work[s].sigma = v), records, 0, 2, 0.01))}
        </fieldset>
        <fieldset>
          <legend className="font-head text-xl font-semibold">Customer and staff</legend>
          {field("Customer reply time", "mean minutes", (x) => x.fit.customerWait.meanMin, (x, v) => (x.fit.customerWait.meanMin = v), records, 1, 20000, 1)}
          {field("Customer reply spread", "log scale", (x) => x.fit.customerWait.sigma, (x, v) => (x.fit.customerWait.sigma = v), records, 0, 2, 0.01)}
          {field("Customers asking for changes", "share, 0 to 1", (x) => x.fit.changesRate, (x, v) => (x.fit.changesRate = v), records, 0, 0.9, 0.01)}
          {STEPS.map((s, i) => field(`${name(s)} staff`, "people", (x) => x.staff[i]!, (x, v) => (x.staff[i] = Math.max(1, Math.round(v))), company, 1, 20, 1))}
          {field("Opening time", "hour of day", (x) => x.hours.openHour, (x, v) => (x.hours.openHour = v), company, 5, 11, 0.25)}
          {field("Closing time", "hour of day", (x) => x.hours.closeHour, (x, v) => (x.hours.closeHour = v), company, 12, 22, 0.25)}
          {field("Carrier collection", "hour of day", (x) => x.hours.cutoffHour, (x, v) => (x.hours.cutoffHour = v), company, 12, 23, 0.25)}
        </fieldset>
      </div>
      <Button className="mt-5" onClick={onReset}>
        Reset every assumption
      </Button>
    </details>
  );
}
