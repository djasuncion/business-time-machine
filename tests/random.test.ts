import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { lognormalFrom, normalInv, uniformAt } from "../src/engine/random.ts";

describe("uniformAt", () => {
  it("is a pure function of its keys", () => {
    expect(uniformAt(7, 3, 11, 2)).toBe(uniformAt(7, 3, 11, 2));
    expect(uniformAt(7, 3, 11, 2)).not.toBe(uniformAt(7, 3, 11, 3));
    expect(uniformAt(7, 3, 11, 2)).not.toBe(uniformAt(8, 3, 11, 2));
  });
  it("stays strictly inside 0 and 1", () => {
    fc.assert(
      fc.property(fc.integer(), fc.nat(5000), fc.nat(5000), fc.nat(31), (s, r, o, k) => {
        const u = uniformAt(s, r, o, k);
        return u > 0 && u < 1;
      }),
    );
  });
  it("is roughly even and uncorrelated across slots", () => {
    const n = 40_000;
    const bins = new Array<number>(10).fill(0);
    let cross = 0;
    for (let i = 0; i < n; i++) {
      const u = uniformAt(1, i % 200, Math.floor(i / 200), 0);
      const v = uniformAt(1, i % 200, Math.floor(i / 200), 1);
      bins[Math.floor(u * 10)]!++;
      cross += (u - 0.5) * (v - 0.5);
    }
    for (const b of bins) expect(Math.abs(b - n / 10)).toBeLessThan(n * 0.01);
    expect(Math.abs((cross / n) * 12)).toBeLessThan(0.03);
  });
});

describe("normalInv and lognormalFrom", () => {
  it("matches known normal quantiles", () => {
    expect(normalInv(0.5)).toBeCloseTo(0, 8);
    expect(normalInv(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalInv(0.001)).toBeCloseTo(-3.090232, 5);
    expect(normalInv(0.999)).toBeCloseTo(3.090232, 5);
  });
  it("uses the mean, not the median, of the lognormal", () => {
    let total = 0;
    const n = 100_000;
    for (let i = 0; i < n; i++) total += lognormalFrom(uniformAt(5, 0, i, 0), 30, 0.6);
    expect(Math.abs(total / n - 30)).toBeLessThan(0.5);
  });
});
