export type CompletedOrder = { placedAtMin: number; promisedByMin: number; handoffAtMin: number };
export type LateSummary = { lateCount: number; lateRate: number };

export function summarizeLate(orders: readonly CompletedOrder[]): LateSummary {
  if (orders.length === 0) throw new Error("summarizeLate needs at least one order");
  if (orders.some((o) => !Number.isFinite(o.handoffAtMin) || !Number.isFinite(o.promisedByMin))) throw new Error("summarizeLate needs finite times");
  const lateCount = orders.filter((o) => o.handoffAtMin > o.promisedByMin).length;
  return { lateCount, lateRate: lateCount / orders.length };
}

export function percentile(values: ArrayLike<number>, p: number): number {
  if (values.length === 0) throw new Error("percentile needs at least one value");
  if (!(p >= 0 && p <= 1)) throw new Error("percentile needs p between 0 and 1");
  const sorted = Float64Array.from(values).sort();
  if (!sorted.every(Number.isFinite)) throw new Error("percentile needs finite values");
  const at = p * (sorted.length - 1);
  const lo = Math.floor(at);
  const a = sorted[lo]!;
  const b = sorted[Math.ceil(at)]!;
  return a + (b - a) * (at - lo);
}

export const median = (values: ArrayLike<number>): number => percentile(values, 0.5);
