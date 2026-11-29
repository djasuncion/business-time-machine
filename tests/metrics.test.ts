import { describe, expect, it } from "vitest";
import { median, percentile, summarizeLate } from "../src/model/metrics.ts";

const order = (handoffAtMin: number) => ({ placedAtMin: 0, promisedByMin: 100, handoffAtMin });

describe("summarizeLate", () => {
  it("counts only handoffs after the promise", () => {
    expect(summarizeLate([order(99), order(100), order(101), order(500)])).toEqual({ lateCount: 2, lateRate: 0.5 });
  });
  it("rejects an empty list", () => {
    expect(() => summarizeLate([])).toThrow();
  });
});

describe("percentile", () => {
  it("interpolates between neighbours", () => {
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2.5);
    expect(percentile([0, 100], 0.05)).toBe(5);
    expect(median([7])).toBe(7);
  });
  it("reaches both ends", () => {
    expect(percentile([3, 1, 2], 0)).toBe(1);
    expect(percentile([3, 1, 2], 1)).toBe(3);
  });
  it("rejects values that are not finite", () => {
    expect(() => percentile([1, Infinity], 0.5)).toThrow();
    expect(() => percentile([1, Number.NaN], 0.5)).toThrow();
    expect(() => summarizeLate([order(Number.NaN)])).toThrow();
  });
  it("rejects empty input and an out-of-range p", () => {
    expect(() => percentile([], 0.5)).toThrow();
    expect(() => percentile([1], 1.1)).toThrow();
    expect(() => percentile([1], -0.1)).toThrow();
    expect(() => percentile([1], Number.NaN)).toThrow();
  });
});
