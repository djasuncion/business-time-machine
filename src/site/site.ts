import { DEFAULT_AUTOMATIONS, type Automation, type AutomationId } from "../engine/automation.ts";
import { simulateRun, STAGE_COUNT, STEP_IDS } from "../engine/simulate.ts";
import { parseCsv, type EventMap, type RawEvent } from "../model/clean.ts";
import { fitModel, type Fit } from "../model/fit.ts";
import { evaluateMarks, gateState, type Actual, type GateState, type Prediction, type Score } from "../model/gate.ts";
import { parseExpected, parseInputs, type HoldoutExpected, type HoldoutInputs } from "../model/holdout.ts";
import { modelForRun, type PlacedOrder, type Store } from "../model/predict.ts";
import { ALLOWED_TYPES, checkDraft, parseDraft, toEventMap, type MapDraft, type MapFlag } from "../model/process-map.ts";
import { calendarFor, loadDev, minuteOf, parseCompany, placedOrder, scheduleOf, type DevData, type Schedule } from "../model/store.ts";
import { buildTimelines } from "../model/timeline.ts";
import { monthScenario, type Costs, type WhatIf } from "../model/whatif.ts";

export const DAY = 1440;
export const CUTOFF_MIN = 14 * DAY;
export const COLUMNS = ["Pay", "Stock", "Proof", "Pack", "Carrier"] as const;

export type SiteData = {
  fixture: boolean;
  company: unknown;
  ordersCsv: string;
  eventsCsv: string;
  draft: { label: string; model: string; date: string; prompt: string; rawOutput: string };
  fit: Fit;
  runs: number;
  seed: number;
  freezeHash: string | null;
  score: (Score & { prediction: Prediction; actual: Actual; runs: number; scoredOrders: number }) | null;
  holdout: { inputs: unknown; expected: unknown } | null;
};

/** When each order leaves each column. NaN means it never did within the records. */
export type Track = { placedAtMin: number; promisedByMin: number; ends: number[] };

export type Site = {
  schedule: Schedule;
  draft: MapDraft;
  flags: MapFlag[];
  dev: DevData;
  gate: GateState;
  holdout: { inputs: HoldoutInputs; expected: HoldoutExpected } | null;
};

/** The marks are worked out again from the saved prediction and result, so an edited pass flag opens nothing. */
function recheck(score: SiteData["score"]): Score | null {
  if (!score?.prediction || !score.actual) return null;
  const again = evaluateMarks(score.prediction, score.actual);
  return { freezeHash: score.freezeHash, marks: score.marks.map((m) => ({ ...m, pass: m.pass && (again.find((a) => a.id === m.id)?.pass ?? false) })) };
}

export function buildSite(data: SiteData, map?: EventMap): Site {
  const draft = parseDraft(data.draft.rawOutput);
  const dev = loadDev(data.company, data.ordersCsv, data.eventsCsv, map ?? toEventMap(draft));
  const holdout = data.holdout ? { inputs: parseInputs(data.holdout.inputs), expected: parseExpected(data.holdout.expected) } : null;
  const gate: GateState = holdout ? gateState(recheck(data.score), data.freezeHash) : { open: false, reason: "not-scored", missed: [] };
  return { draft, flags: checkDraft(draft, parseCsv(data.eventsCsv) as RawEvent[]), dev, gate, holdout, schedule: scheduleOf(parseCompany(data.company)) };
}

/** A viewer's map must still cover every step before it can be confirmed. */
export function mapProblems(map: EventMap): string[] {
  const used = new Set(Object.values(map).map((t) => `${t.step} ${t.type}`));
  return STEP_IDS.flatMap((step) => ALLOWED_TYPES[step].map((type) => `${step} ${type}`))
    .filter((target) => !used.has(target))
    .map((target) => `nothing is mapped to ${target}`);
}

/** Fits again from the records, for a map the viewer changed. */
export const refit = (dev: DevData): Fit => fitModel(buildTimelines(dev.events, CUTOFF_MIN).values(), dev.store.calendar, CUTOFF_MIN);

export function monthOrders(site: Site): PlacedOrder[] {
  if (!site.holdout) return [];
  const later = site.holdout.inputs.arrivals.map((a) => placedOrder(a.orderId, a.placedAt, a.promisedShipDate, site.dev.week1StartMin));
  return [...site.dev.orders, ...later].sort((a, b) => a.placedAtMin - b.placedAtMin);
}

const COLUMN_OF_EVENT: Record<string, number> = { "payment done": 0, "stock done": 1, "proof approved": 2, "pack done": 3, "handoff collected": 4 };

/** What the records say happened, for the top lane. */
export function actualTracks(site: Site): Track[] {
  const orders = monthOrders(site);
  const ends = new Map(orders.map((o) => [o.orderId, new Array<number>(5).fill(Number.NaN)]));
  const mark = (orderId: string, step: string, type: string, atMin: number | null): void => {
    const column = COLUMN_OF_EVENT[`${step} ${type}`];
    const row = ends.get(orderId);
    if (column !== undefined && row && atMin !== null) row[column] = atMin;
  };
  // A row logged without a time takes the time of the row logged before it.
  for (const line of buildTimelines(site.dev.events, CUTOFF_MIN).values()) {
    for (const e of line.events) mark(e.orderId, e.step, e.type, e.atMin);
  }
  if (site.holdout) {
    for (const e of site.holdout.expected.events) mark(e.orderId, e.step, e.type, minuteOf(e.at, site.dev.week1StartMin));
    for (const o of site.holdout.expected.orders) mark(o.orderId, "handoff", "collected", minuteOf(o.handoffAt, site.dev.week1StartMin));
  }
  return orders.map((o) => ({ placedAtMin: o.placedAtMin, promisedByMin: o.promisedByMin, ends: fillGaps(ends.get(o.orderId)!) }));
}

/** A lost timestamp takes the time of the next known step, so the order still moves in sequence. */
function fillGaps(ends: number[]): number[] {
  for (let i = ends.length - 2; i >= 0; i--) if (Number.isNaN(ends[i]!)) ends[i] = ends[i + 1]!;
  return ends;
}

/** One simulated month, for the bottom lane. */
export function simulatedTracks(store: Store, fit: Fit, orders: readonly PlacedOrder[], automation: Automation, seed: number, run: number): Track[] {
  const scenario = monthScenario(orders);
  const r = simulateRun(modelForRun(store, fit, seed, run), scenario.orders, automation, seed, run);
  const stageOf = [0, 1, 3, 4];
  return scenario.orders.map((o, i) => ({
    placedAtMin: o.placedAtMin,
    promisedByMin: o.promisedByMin,
    ends: [...stageOf.map((s) => r.stageEndMin[i * STAGE_COUNT + s]!), r.handoffAtMin[i]!],
  }));
}

export type LaneFrame = { columns: { total: number; late: number }[]; out: number; late: number };

/** An order counts as late from the moment its promise passes without a handoff. */
export function laneAt(tracks: readonly Track[], nowMin: number): LaneFrame {
  const columns = COLUMNS.map(() => ({ total: 0, late: 0 }));
  let out = 0;
  let late = 0;
  for (const t of tracks) {
    if (t.placedAtMin > nowMin) break;
    const handoff = t.ends[4]!;
    const gone = handoff <= nowMin;
    const isLate = gone ? handoff > t.promisedByMin : nowMin > t.promisedByMin;
    if (isLate) late++;
    if (gone) {
      out++;
      continue;
    }
    let column = 0;
    while (column < 4 && t.ends[column]! <= nowMin) column++;
    columns[column]!.total++;
    if (isLate) columns[column]!.late++;
  }
  return { columns, out, late };
}

export const lastMinute = (tracks: readonly Track[]): number => tracks.reduce((m, t) => (t.ends[4]! > m ? t.ends[4]! : m), 28 * DAY);

export type Hours = { openHour: number; closeHour: number; cutoffHour: number };
export type Assumptions = { fit: Fit; hours: Hours; staff: number[]; automations: Record<AutomationId, Automation>; costs: Record<AutomationId, Pick<Costs, "setup" | "monthly">>; staffHour: number; lateOrder: number };

export const AUTOMATION_NAMES: Record<AutomationId, string> = {
  "payment-check": "Payment auto-check",
  "proof-reminders": "Proof reminders",
  "label-printing": "Label and slip printing",
};

export const hoursOf = (s: Schedule): Hours => ({ openHour: s.openMin / 60, closeHour: s.closeMin / 60, cutoffHour: s.cutoffMin / 60 });

/** The store as the viewer's assumptions describe it. */
export function storeFor(schedule: Schedule, a: Pick<Assumptions, "hours" | "staff">): Store {
  const minutes = (h: number): number => Math.round(h * 60);
  const edited = { ...schedule, openMin: minutes(a.hours.openHour), closeMin: minutes(a.hours.closeHour), cutoffMin: minutes(a.hours.cutoffHour) };
  return { calendar: calendarFor(edited), cutoffMin: edited.cutoffMin, staff: a.staff };
}

export const defaultAssumptions = (fit: Fit, staff: readonly number[], schedule: Schedule): Assumptions => ({
  fit,
  hours: hoursOf(schedule),
  staff: [...staff],
  automations: structuredClone(DEFAULT_AUTOMATIONS),
  costs: { "payment-check": { setup: 300, monthly: 40 }, "proof-reminders": { setup: 500, monthly: 60 }, "label-printing": { setup: 400, monthly: 30 } },
  staffHour: 25,
  lateOrder: 15,
});

/** Editing a fitted value, the hours, the staffing or the map leaves the part that was checked against weeks 3 and 4. */
export const isEdited = (a: Assumptions, original: Assumptions, mapChanged: boolean): boolean =>
  mapChanged || JSON.stringify([a.fit, a.hours, a.staff]) !== JSON.stringify([original.fit, original.hours, original.staff]);

/** The automation and costs for the chosen option, from the viewer's current assumptions. */
export const chosen = (a: Assumptions, id: AutomationId): { automation: Automation; costs: Costs } => ({
  automation: a.automations[id],
  costs: { ...a.costs[id], staffHour: a.staffHour, lateOrder: a.lateOrder },
});

/** The only door to what-if numbers: a confirmed map and an open gate. */
export function mayRun(site: Site, confirmed: boolean): boolean {
  return confirmed && site.gate.open;
}

export type WhatIfResult = WhatIf & { automation: AutomationId };
