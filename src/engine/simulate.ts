import { automatedMinutes, type Automation } from "./automation.ts";
import { nextCutoff, toClock, toWork, type Calendar } from "./calendar.ts";
import { remainingLognormal, uniformAt } from "./random.ts";

export const STEP_IDS = ["payment", "stock", "proof", "pack", "handoff"] as const;
export type StepId = (typeof STEP_IDS)[number];
export type StaffedStep = Exclude<StepId, "handoff">;

/** The proof step has two stages: staff send it, then the customer approves it. */
export const STAGES = ["payment", "stock", "proof", "wait", "pack"] as const;
export const STAGE_COUNT = STAGES.length;
const PROOF = 2;
const WAIT = 3;

export type Duration = { meanMin: number; sigma: number };

export type Model = {
  calendar: Calendar;
  cutoffMin: number;
  /** People per pool. */
  staff: readonly number[];
  poolOf: Readonly<Record<StaffedStep, number>>;
  work: Readonly<Record<StaffedStep, Duration>>;
  customerWait: Duration;
  /** Chance that a customer answers with changes instead of approval, per proof sent. */
  changesRate: number;
};

export type SimOrder = {
  placedAtMin: number;
  promisedByMin: number;
  /** Where the order is when the simulation begins; stage 0 for a new order. */
  start: {
    stage: number;
    readyAtMin: number;
    /** Customer wait already spent, for an order that was with the customer. */
    elapsedMin?: number;
  };
};

export type RunResult = {
  handoffAtMin: Float64Array;
  /** Five stage ends per order, in stage order. NaN where the order began later. */
  stageEndMin: Float64Array;
  stageEndWork: Float64Array;
  stageWorkMin: Float64Array;
  staffMinutes: number;
};

const SLOTS_PER_ROUND = 16;
const SLOT_COVERAGE = 10;
const SLOT_FAILURE = 11;
const SLOT_CHANGES = 12;
const MAX_ROUNDS = 20;

/** Binary heap on typed arrays, ordered by work minute, then clock, then code. Reused across pops to avoid allocation. */
class EventHeap {
  work: Float64Array;
  clock: Float64Array;
  code: Int32Array;
  size = 0;
  topWork = 0;
  topClock = 0;
  topCode = 0;

  constructor(capacity: number) {
    this.work = new Float64Array(capacity);
    this.clock = new Float64Array(capacity);
    this.code = new Int32Array(capacity);
  }

  private grow(): void {
    const next = this.work.length * 2;
    const w = new Float64Array(next);
    const c = new Float64Array(next);
    const k = new Int32Array(next);
    w.set(this.work);
    c.set(this.clock);
    k.set(this.code);
    this.work = w;
    this.clock = c;
    this.code = k;
  }

  push(work: number, clock: number, code: number): void {
    if (this.size === this.code.length) this.grow();
    const { work: W, clock: C, code: K } = this;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pw = W[p]!;
      if (pw < work || (pw === work && (C[p]! < clock || (C[p]! === clock && K[p]! < code)))) break;
      W[i] = pw;
      C[i] = C[p]!;
      K[i] = K[p]!;
      i = p;
    }
    W[i] = work;
    C[i] = clock;
    K[i] = code;
  }

  topIsBefore(work: number, clock: number, code: number): boolean {
    const w = this.work[0]!;
    const c = this.clock[0]!;
    return w < work || (w === work && (c < clock || (c === clock && this.code[0]! < code)));
  }

  pop(): void {
    const { work: W, clock: C, code: K } = this;
    this.topWork = W[0]!;
    this.topClock = C[0]!;
    this.topCode = K[0]!;
    const n = --this.size;
    if (n === 0) return;
    const w = W[n]!;
    const c = C[n]!;
    const k = K[n]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      const right = child + 1;
      if (
        right < n &&
        (W[right]! < W[child]! ||
          (W[right]! === W[child]! && (C[right]! < C[child]! || (C[right]! === C[child]! && K[right]! < K[child]!))))
      ) {
        child = right;
      }
      const cw = W[child]!;
      const cc = C[child]!;
      if (w < cw || (w === cw && (c < cc || (c === cc && k <= K[child]!)))) break;
      W[i] = cw;
      C[i] = cc;
      K[i] = K[child]!;
      i = child;
    }
    W[i] = w;
    C[i] = c;
    K[i] = k;
  }
}

/**
 * One run. Events are ordered on the working-minute axis, where staff never pause;
 * the customer wait runs on the clock and is converted back when it ends.
 */
export function simulateRun(
  model: Model,
  orders: readonly SimOrder[],
  automation: Automation | null,
  seed: number,
  run: number,
): RunResult {
  const { calendar, staff } = model;
  for (const step of ["payment", "stock", "proof", "pack"] as const) {
    if (!((staff[model.poolOf[step]] ?? 0) >= 1)) throw new Error(`no staff in the pool for ${step}`);
  }
  const n = orders.length;
  const handoffAtMin = new Float64Array(n).fill(Number.NaN);
  const stageEndMin = new Float64Array(n * STAGE_COUNT).fill(Number.NaN);
  const stageEndWork = new Float64Array(n * STAGE_COUNT).fill(Number.NaN);
  const stageWorkMin = new Float64Array(n * STAGE_COUNT);
  const round = new Int32Array(n);
  let staffMinutes = 0;

  const free = Float64Array.from(staff);
  const queues: { order: number[]; stage: number[]; head: number }[] = staff.map(() => ({ order: [], stage: [], head: 0 }));
  const poolOfStage = STAGES.map((s) => (s === "wait" ? -1 : model.poolOf[s]));
  const heap = new EventHeap(1024);

  // Event code: order * 12 + stage * 2 + (1 if the stage is ending, 0 if becoming ready).
  const code = (order: number, stage: number, ending: 0 | 1): number => order * 12 + stage * 2 + ending;

  const luck = (order: number, slot: number): number => uniformAt(seed, run, order, round[order]! * SLOTS_PER_ROUND + slot);

  const draw = (order: number, stage: number): number => {
    const name = STAGES[stage]!;
    const d = name === "wait" ? model.customerWait : model.work[name];
    const elapsed = name === "wait" && round[order] === 0 ? (orders[order]!.start.elapsedMin ?? 0) : 0;
    const normal = remainingLognormal(luck(order, stage), d.meanMin, d.sigma, elapsed);
    if (!automation) return normal;
    const hit = automation.target === "wait" ? name === "wait" : name === automation.step;
    if (!hit) return normal;
    return automatedMinutes(automation, normal, luck(order, SLOT_COVERAGE), luck(order, SLOT_FAILURE));
  };

  const serve = (pool: number, nowWork: number): void => {
    const q = queues[pool]!;
    while (free[pool]! > 0 && q.head < q.order.length) {
      const order = q.order[q.head]!;
      const stage = q.stage[q.head]!;
      q.head++;
      free[pool]!--;
      const minutes = draw(order, stage);
      stageWorkMin[order * STAGE_COUNT + stage] = minutes;
      staffMinutes += minutes;
      const endWork = nowWork + minutes;
      heap.push(endWork, toClock(calendar, endWork), code(order, stage, 1));
    }
  };

  const finish = (order: number, stage: number, work: number, clock: number): void => {
    stageEndMin[order * STAGE_COUNT + stage] = clock;
    stageEndWork[order * STAGE_COUNT + stage] = work;
    if (stage === WAIT && round[order]! + 1 < MAX_ROUNDS && luck(order, SLOT_CHANGES) < model.changesRate) {
      round[order]!++;
      heap.push(work, clock, code(order, PROOF, 0));
    } else if (stage + 1 < STAGE_COUNT) heap.push(work, clock, code(order, stage + 1, 0));
    else handoffAtMin[order] = nextCutoff(calendar, clock, model.cutoffMin);
  };

  // Arrivals are a sorted stream beside the heap, which then only holds work in flight.
  const arrivalWork = new Float64Array(n);
  let sorted = true;
  for (let i = 0; i < n; i++) {
    arrivalWork[i] = toWork(calendar, orders[i]!.start.readyAtMin);
    if (i > 0 && arrivesBefore(i, i - 1)) sorted = false;
  }
  function arrivesBefore(a: number, b: number): boolean {
    const dw = arrivalWork[a]! - arrivalWork[b]!;
    if (dw !== 0) return dw < 0;
    const dc = orders[a]!.start.readyAtMin - orders[b]!.start.readyAtMin;
    return dc !== 0 ? dc < 0 : a < b;
  }
  const arrivals = Int32Array.from({ length: n }, (_, i) => i);
  if (!sorted) arrivals.sort((a, b) => (a === b ? 0 : arrivesBefore(a, b) ? -1 : 1));
  let nextArrival = 0;

  while (heap.size > 0 || nextArrival < n) {
    let eventWork: number;
    let eventClock: number;
    let eventCode: number;
    const i = nextArrival < n ? arrivals[nextArrival]! : -1;
    if (i >= 0 && (heap.size === 0 || !heap.topIsBefore(arrivalWork[i]!, orders[i]!.start.readyAtMin, code(i, orders[i]!.start.stage, 0)))) {
      nextArrival++;
      eventWork = arrivalWork[i]!;
      eventClock = orders[i]!.start.readyAtMin;
      eventCode = code(i, orders[i]!.start.stage, 0);
    } else {
      heap.pop();
      eventWork = heap.topWork;
      eventClock = heap.topClock;
      eventCode = heap.topCode;
    }
    const order = Math.floor(eventCode / 12);
    const stage = (eventCode % 12) >> 1;
    const ending = eventCode & 1;
    const pool = poolOfStage[stage]!;
    if (ending) {
      if (pool >= 0) free[pool]!++;
      finish(order, stage, eventWork, eventClock);
      if (pool >= 0) serve(pool, eventWork);
    } else if (stage === WAIT) {
      const minutes = draw(order, stage);
      stageWorkMin[order * STAGE_COUNT + stage] = minutes;
      const end = eventClock + minutes;
      heap.push(toWork(calendar, end), end, code(order, stage, 1));
    } else {
      const q = queues[pool]!;
      q.order.push(order);
      q.stage.push(stage);
      serve(pool, eventWork);
    }
  }
  return { handoffAtMin, stageEndMin, stageEndWork, stageWorkMin, staffMinutes };
}
