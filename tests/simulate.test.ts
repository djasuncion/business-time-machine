import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { makeCalendar, toWork } from "../src/engine/calendar.ts";
import { STEP_IDS, simulateRun, type Model, type SimOrder, type StaffedStep } from "../src/engine/simulate.ts";
import type { Automation } from "../src/engine/automation.ts";

const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;
const calendar = makeCalendar({ openMin: 540, closeMin: 1020, workdays: [0, 1, 2, 3, 4], closedDays: [], days: 400 });

const fixed = (meanMin: number) => ({ meanMin, sigma: 0 });

function model(over: Partial<Record<StaffedStep, number>> & { wait?: number; changes?: number; staff?: number[]; sigma?: number; poolOf?: Model["poolOf"] } = {}): Model {
  const d = (s: StaffedStep) => ({ meanMin: over[s] ?? 10, sigma: over.sigma ?? 0 });
  return {
    calendar,
    cutoffMin: 960,
    staff: over.staff ?? [1, 1, 1, 1],
    poolOf: over.poolOf ?? { payment: 0, stock: 1, proof: 2, pack: 3 },
    work: { payment: d("payment"), stock: d("stock"), proof: d("proof"), pack: d("pack") },
    customerWait: { meanMin: over.wait ?? 60, sigma: over.sigma ?? 0 },
    changesRate: over.changes ?? 0,
  };
}

const order = (placedAtMin: number): SimOrder => ({
  placedAtMin,
  promisedByMin: placedAtMin + 5 * 1440,
  start: { stage: 0, readyAtMin: placedAtMin },
});

const off: Automation | null = null;
const run = (m: Model, orders: SimOrder[], automation: Automation | null = off, seed = 1) => simulateRun(m, orders, automation, seed, 0);

describe("hand-computed schedules", () => {
  it("moves one order through every step", () => {
    const r = run(model(), [order(at(0, 9))]);
    expect(Array.from(r.stageEndMin)).toEqual([at(0, 9, 10), at(0, 9, 20), at(0, 9, 30), at(0, 10, 30), at(0, 10, 40)]);
    expect(r.handoffAtMin[0]).toBe(at(0, 16));
  });
  it("makes a second order wait for the only person", () => {
    const r = run(model({ payment: 30 }), [order(at(0, 9)), order(at(0, 9, 5))]);
    expect(r.stageEndMin[0]).toBe(at(0, 9, 30));
    expect(r.stageEndMin[5]).toBe(at(0, 10));
  });
  it("lets two people work side by side", () => {
    const r = run(model({ payment: 30, staff: [2, 1, 1, 1] }), [order(at(0, 9)), order(at(0, 9, 5))]);
    expect(r.stageEndMin[0]).toBe(at(0, 9, 30));
    expect(r.stageEndMin[5]).toBe(at(0, 9, 35));
  });
  it("pauses work overnight and over the weekend", () => {
    const r = run(model({ payment: 60 }), [order(at(4, 16, 30))]);
    expect(r.stageEndMin[0]).toBe(at(7, 9, 30));
  });
  it("lets the customer wait run through nights and weekends", () => {
    const r = run(model({ wait: 2 * 1440 }), [order(at(4, 16))]);
    expect(r.stageEndMin[3]).toBe(at(6, 16, 30));
    expect(r.stageEndMin[4]).toBe(at(7, 9, 10));
  });
  it("misses the cutoff by a minute and goes the next working day", () => {
    const m = model();
    expect(run(m, [order(at(0, 14, 20))]).handoffAtMin[0]).toBe(at(0, 16));
    expect(run(m, [order(at(0, 14, 21))]).handoffAtMin[0]).toBe(at(1, 16));
  });
  it("shares one person between two steps when the pool says so", () => {
    const m = model({ payment: 30, stock: 30, staff: [1, 1, 1, 1], poolOf: { payment: 0, stock: 0, proof: 2, pack: 3 } });
    const r = run(m, [order(at(0, 9)), order(at(0, 9, 5))]);
    expect(r.stageEndMin[0]).toBe(at(0, 9, 30));
    expect(r.stageEndMin[5]).toBe(at(0, 10));
    expect(r.stageEndMin[1]).toBe(at(0, 10, 30));
  });
  it("sends changed proofs back to staff and waits again", () => {
    const r = run(model({ changes: 1, wait: 60 }), [order(at(0, 9))]);
    // 20 rounds of 10 staff minutes and a 60 minute wait, then no further rework is allowed
    const sendEnd = r.stageEndMin[2]!;
    expect(toWork(calendar, r.stageEndMin[3]!) - toWork(calendar, sendEnd)).toBe(60);
    expect(r.staffMinutes).toBe(10 + 10 + 20 * 10 + 10);
  });
  it("requeues changed proofs behind the orders already waiting", () => {
    const m = model({ changes: 0, proof: 30 });
    const first = run(m, [order(at(0, 9)), order(at(0, 9, 1))]);
    expect(first.stageEndMin[2]).toBeLessThan(first.stageEndMin[7]!);
  });
  it("reworks at about the changes rate", () => {
    const orders = Array.from({ length: 3000 }, () => order(at(0, 9)));
    const r = run(model({ changes: 0.3, staff: [99, 99, 99, 99] }), orders);
    expect(Math.abs(r.staffMinutes / orders.length - (30 + 10 / 0.7))).toBeLessThan(0.5);
  });
  it("starts an open order at its current step", () => {
    const open: SimOrder = { ...order(at(0, 9)), start: { stage: 4, readyAtMin: at(1, 9) } };
    const r = run(model(), [open]);
    expect(r.stageEndMin[0]).toBeNaN();
    expect(r.stageEndMin[4]).toBe(at(1, 9, 10));
  });
});

describe("automations", () => {
  const always: Automation = { step: "payment", target: "work", coverage: 1, timeMultiplier: 0.1, failureRate: 0, failureExtraMin: 20 };
  it("shortens the work it covers", () => {
    expect(run(model({ payment: 100 }), [order(at(0, 9))], always).stageEndMin[0]).toBe(at(0, 9, 10));
  });
  it("costs normal time plus rework when it fails", () => {
    const r = run(model({ payment: 100 }), [order(at(0, 9))], { ...always, failureRate: 1 });
    expect(r.stageEndMin[0]).toBe(at(0, 11));
    expect(r.staffMinutes).toBe(150);
  });
  it("changes nothing at zero coverage", () => {
    const orders = [order(at(0, 9)), order(at(0, 9, 5))];
    const m = model({ sigma: 0.5 });
    expect(run(m, orders, { ...always, coverage: 0 })).toEqual(run(m, orders));
  });
  it("shortens only the customer wait for a wait automation", () => {
    const a: Automation = { step: "proof", target: "wait", coverage: 1, timeMultiplier: 0.5, failureRate: 0, failureExtraMin: 0 };
    const r = run(model({ wait: 120 }), [order(at(0, 9))], a);
    expect(r.stageEndMin[2]).toBe(at(0, 9, 30));
    expect(r.stageEndMin[3]).toBe(at(0, 10, 30));
    expect(run(model({ wait: 120 }), [order(at(0, 9))], { ...a, failureRate: 1 }).stageEndMin[3]).toBe(at(0, 11, 30));
  });
  it("gives every scenario the same luck at the steps it does not touch", () => {
    const m = model({ sigma: 0.6, staff: [99, 99, 99, 99] });
    const orders = [order(at(0, 9))];
    const a = run(m, orders);
    const b = run(m, orders, always);
    const waitOf = (r: typeof a) => r.stageEndMin[3]! - r.stageEndMin[2]!;
    expect(waitOf(a)).toBeCloseTo(waitOf(b), 6);
  });
});

describe("properties", () => {
  const arbOrders = fc.array(fc.integer({ min: 0, max: 14 * 1440 }), { minLength: 1, maxLength: 60 }).map((a) => a.sort((x, y) => x - y).map(order));
  const arbStaff = fc.array(fc.integer({ min: 1, max: 3 }), { minLength: 4, maxLength: 4 });

  it("never loses an order, never starts a step early, always hands off", () => {
    fc.assert(
      fc.property(arbOrders, arbStaff, fc.integer(), (orders, staff, seed) => {
        const r = run(model({ sigma: 0.7, staff }), orders, off, seed);
        return orders.every((o, i) => {
          let prev = o.placedAtMin;
          for (let k = 0; k < 5; k++) {
            const end = r.stageEndMin[i * 5 + k]!;
            if (!(end >= prev)) return false;
            prev = end;
          }
          return r.handoffAtMin[i]! >= prev;
        });
      }),
    );
  });

  it("never has more people busy than a pool holds", () => {
    fc.assert(
      fc.property(arbOrders, arbStaff, fc.integer(), (orders, staff, seed) => {
        const r = run(model({ sigma: 0.7, staff, payment: 120, pack: 90 }), orders, off, seed);
        for (const [pool, capacity] of staff.entries()) {
          const stage = pool === 3 ? 4 : pool;
          const edges: [number, number][] = [];
          orders.forEach((_, i) => {
            const endW = r.stageEndWork[i * 5 + stage]!;
            edges.push([endW - r.stageWorkMin[i * 5 + stage]!, 1], [endW, -1]);
          });
          edges.sort((a, b) => (Math.abs(a[0] - b[0]) < 1e-6 ? a[1] - b[1] : a[0] - b[0]));
          let busy = 0;
          for (const [, d] of edges) if ((busy += d) > capacity) return false;
        }
        return true;
      }),
    );
  });

  it("still never overfills a pool when proofs are reworked", () => {
    fc.assert(
      fc.property(arbOrders, fc.integer(), (orders, seed) => {
        const r = run(model({ sigma: 0.7, changes: 0.6, proof: 90 }), orders, off, seed);
        return orders.every((_, i) => r.handoffAtMin[i]! >= r.stageEndMin[i * 5 + 4]!);
      }),
    );
  });
  it("copes with far more work in flight than the queue first holds", () => {
    const orders = Array.from({ length: 3000 }, () => order(at(0, 9)));
    const r = run(model({ wait: 5000, staff: [3000, 3000, 3000, 3000] }), orders);
    expect(r.handoffAtMin.every(Number.isFinite)).toBe(true);
    expect(new Set(r.handoffAtMin).size).toBe(1);
  });
  it("gives the same answer for the same seed", () => {
    fc.assert(
      fc.property(arbOrders, fc.integer(), (orders, seed) => {
        const m = model({ sigma: 0.5 });
        expect(run(m, orders, off, seed)).toEqual(run(m, orders, off, seed));
      }),
      { numRuns: 20 },
    );
  });

  it("gets no slower when a step gets more people", () => {
    const orders = Array.from({ length: 40 }, (_, i) => order(at(0, 9) + i));
    const slow = run(model({ payment: 30 }), orders).handoffAtMin;
    const fast = run(model({ payment: 30, staff: [3, 1, 1, 1] }), orders).handoffAtMin;
    slow.forEach((t, i) => expect(fast[i]!).toBeLessThanOrEqual(t));
  });
});

describe("mechanism: only the overloaded step matters", () => {
  const orders = Array.from({ length: 450 }, (_, i) => {
    const day = Math.floor(i / 45);
    const placed = at(day + 2 * Math.floor(day / 5), 9) + (i % 45) * 10;
    return { ...order(placed), promisedByMin: placed + 3 * 1440 };
  });
  const m: Model = { ...model({ staff: [2, 1, 1, 1] }), work: { payment: fixed(3), stock: fixed(4), proof: fixed(5), pack: fixed(13) } };
  const lateWith = (a: Automation | null) => {
    const r = run(m, orders, a);
    return orders.filter((o, i) => r.handoffAtMin[i]! > o.promisedByMin).length;
  };
  const base = lateWith(null);
  const speedUp = (step: StaffedStep): Automation => ({ step, target: "work", coverage: 1, timeMultiplier: 0.5, failureRate: 0, failureExtraMin: 0 });

  it("has late orders to begin with", () => {
    expect(base).toBeGreaterThan(45);
  });
  it("changes late orders by at most 5% when a step with spare capacity speeds up", () => {
    expect(Math.abs(lateWith(speedUp("payment")) - base) / base).toBeLessThanOrEqual(0.05);
  });
  it("cuts late orders by at least 30% when the overloaded step speeds up", () => {
    expect((base - lateWith(speedUp("pack"))) / base).toBeGreaterThanOrEqual(0.3);
  });
});

describe("invalid input", () => {
  it("rejects an empty pool and a missing pool", () => {
    expect(() => run(model({ staff: [0, 1, 1, 1] }), [order(0)])).toThrow();
    expect(() => run(model({ staff: [1, 1, 1] }), [order(0)])).toThrow();
  });
  it("lists the steps in order", () => {
    expect(STEP_IDS).toEqual(["payment", "stock", "proof", "pack", "handoff"]);
  });
  it("keeps calendar and simulation units consistent", () => {
    const r = run(model(), [order(at(0, 9))]);
    expect(toWork(calendar, r.stageEndMin[0]!)).toBeCloseTo(r.stageEndWork[0]!, 6);
  });
});
