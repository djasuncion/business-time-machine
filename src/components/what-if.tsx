"use client";

import { useEffect, useMemo, useState } from "react";
import type { AutomationId } from "@/engine/automation";
import type { RunStats, Store } from "@/model/predict";
import { compare, type WhatIf as WhatIfNumbers } from "@/model/whatif";
import { actualTracks, AUTOMATION_NAMES, chosen, defaultAssumptions, isEdited, monthOrders, simulatedTracks, storeFor, type Assumptions, type Site, type SiteData, type Track } from "@/site/site";
import { runInWorkers } from "@/worker/protocol";
import { AssumptionsPanel } from "./assumptions";
import { Replay } from "./replay";
import { Results } from "./results";
import { Section } from "./ui/controls";

const IDS = Object.keys(AUTOMATION_NAMES) as AutomationId[];
type Shown = { key: string; result: WhatIfNumbers; tracks: Track[] };

/** Rendered only when the gate is open and the map is confirmed. */
export function WhatIf({ data, site, fit, mapChanged }: { data: SiteData; site: Site; fit: SiteData["fit"]; mapChanged: boolean }) {
  const original = useMemo(() => defaultAssumptions(fit, site.dev.store.staff, site.schedule), [fit, site]);
  const [assumptions, setAssumptions] = useState<Assumptions>(original);
  const [id, setId] = useState<AutomationId>("payment-check");
  const [shown, setShown] = useState<Shown | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [baselines] = useState(() => new Map<string, RunStats>());

  const orders = useMemo(() => monthOrders(site), [site]);
  const actual = useMemo(() => actualTracks(site), [site]);
  const store: Store = useMemo(
    () => storeFor(site.schedule, { hours: assumptions.hours, staff: assumptions.staff }),
    [site, assumptions.hours, assumptions.staff],
  );
  const { automation, costs } = chosen(assumptions, id);
  const processKey = JSON.stringify([assumptions.fit, assumptions.hours, assumptions.staff]);
  const key = JSON.stringify([processKey, id, automation, costs]);

  useEffect(() => {
    const stop = new AbortController();
    const base = { store, fit: assumptions.fit, orders, seed: data.seed };
    void (async () => {
      try {
        let baseline = baselines.get(processKey);
        if (!baseline) {
          baseline = await runInWorkers({ ...base, automation: null }, data.runs, stop.signal);
          baselines.set(processKey, baseline);
        }
        const automated = await runInWorkers({ ...base, automation }, data.runs, stop.signal);
        if (stop.signal.aborted) return;
        const result = compare(baseline, automated, orders.length, costs);
        setShown({ key, result, tracks: simulatedTracks(store, assumptions.fit, orders, automation, data.seed, result.medianRun) });
        setFailure(null);
      } catch (e) {
        if (!stop.signal.aborted) setFailure({ key, message: e instanceof Error ? e.message : "unknown error" });
      }
    })();
    return () => stop.abort();
    // key covers every input that changes the result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, data.seed, data.runs, orders]);

  const ready = shown?.key === key ? shown : null;
  const error = failure?.key === key ? failure.message : null;
  return (
    <>
      <Section id="replay" number={3} title="Choose one thing to change, then replay the month">
        <fieldset className="mb-5 flex flex-wrap gap-3">
          <legend className="mb-2">One automation at a time</legend>
          {IDS.map((option) => (
            <label
              key={option}
              className="flex min-h-11 cursor-pointer items-center gap-2 border-2 border-ink bg-docket px-4 font-head text-lg font-semibold has-checked:bg-ink has-checked:text-docket has-focus-visible:outline-3 has-focus-visible:outline-offset-2"
            >
              <input type="radio" name="automation" className="accent-paper" checked={id === option} onChange={() => setId(option)} />
              {AUTOMATION_NAMES[option]}
            </label>
          ))}
        </fieldset>
        <Replay actual={actual} simulated={ready?.tracks ?? null} name={AUTOMATION_NAMES[id]} />
      </Section>
      <Section id="worth" number={4} title="What it would be worth">
        <div aria-live="polite" className="mb-6">
          {error ? (
            <p className="docket p-4">The simulation stopped: {error}</p>
          ) : ready ? (
            <Results result={ready.result} name={AUTOMATION_NAMES[id]} edited={isEdited(assumptions, original, mapChanged)} costs={costs} />
          ) : (
            <p className="docket p-4">Running {data.runs.toLocaleString("en-US")} simulated months…</p>
          )}
        </div>
        <AssumptionsPanel value={assumptions} original={original} id={id} onChange={setAssumptions} onReset={() => setAssumptions(original)} />
      </Section>
    </>
  );
}
