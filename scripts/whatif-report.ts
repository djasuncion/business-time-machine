// Prints what the page shows for each automation with the starting values. Not part of the score.
import { fileURLToPath } from "node:url";
import type { AutomationId } from "../src/engine/automation.ts";
import type { Interval } from "../src/model/gate.ts";
import { parseExpected, parseInputs } from "../src/model/holdout.ts";
import { simulateMany } from "../src/model/predict.ts";
import { placedOrder, scheduleOf } from "../src/model/store.ts";
import { compare, monthScenario } from "../src/model/whatif.ts";
import { AUTOMATION_NAMES, chosen, defaultAssumptions, storeFor } from "../src/site/site.ts";
import { loadProject, readJson, RUNS, runScore, SEED } from "./project.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
if (!runScore(root).ok) throw new Error("the score does not pass, so there are no what-if results to report");

const dev = loadProject(root);
const inputs = parseInputs(readJson(root, "eval/holdout/inputs.json"));
parseExpected(readJson(root, "eval/holdout/expected.json"));
const later = inputs.arrivals.map((a) => placedOrder(a.orderId, a.placedAt, a.promisedShipDate, dev.week1StartMin));
const orders = [...dev.orders, ...later].sort((a, b) => a.placedAtMin - b.placedAtMin);
const assumptions = defaultAssumptions(readJson(root, "data/model/fitted.json") as Parameters<typeof defaultAssumptions>[0], dev.store.staff, scheduleOf(dev.company));
const store = storeFor(scheduleOf(dev.company), assumptions);
const run = (automation: Parameters<typeof simulateMany>[3]["automation"]) =>
  simulateMany(store, assumptions.fit, monthScenario(orders), { runs: RUNS, seed: SEED, automation });
const baseline = run(null);

const show = (i: Interval, digits = 0): string => `${i.median.toFixed(digits)} (${i.p5.toFixed(digits)} to ${i.p95.toFixed(digits)})`;
console.log(`Month: ${orders.length} orders, ${RUNS} runs, seed ${SEED}. Median (90% range).`);
for (const id of Object.keys(AUTOMATION_NAMES) as AutomationId[]) {
  const { automation, costs } = chosen(assumptions, id);
  const w = compare(baseline, run(automation), orders.length, costs);
  const share = (w.baseline.lateCount.median - w.automated.lateCount.median) / w.baseline.lateCount.median;
  console.log(`\n${AUTOMATION_NAMES[id]}`);
  console.log(`  late orders: ${show(w.baseline.lateCount)} -> ${show(w.automated.lateCount)}; median cut ${(share * 100).toFixed(1)}%`);
  console.log(`  late orders avoided, paired: ${show(w.lateAvoided)}; ${w.clearEffect ? "clear effect" : "NO CLEAR EFFECT"}`);
  console.log(`  median cycle hours: ${(w.baseline.medianCycleMin.median / 60).toFixed(1)} -> ${(w.automated.medianCycleMin.median / 60).toFixed(1)}`);
  console.log(`  staff hours saved: ${show(w.staffHoursSaved)}`);
  console.log(`  value of late avoided $: ${show(w.valueOfLateAvoided)}; value of staff hours $: ${show(w.valueOfStaffSaved)}`);
  console.log(`  net month $: ${show(w.netMonth)}; after setup $: ${show(w.netAfterSetup)}`);
}
