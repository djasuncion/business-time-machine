import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { makeCalendar, nextCutoff, toClock, toWork } from "../src/engine/calendar.ts";

const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;
const week = [0, 1, 2, 3, 4];
const cal = makeCalendar({ openMin: 540, closeMin: 1020, workdays: week, closedDays: [], days: 70 });

describe("working calendar", () => {
  it("counts only open minutes and skips nights and weekends", () => {
    expect(toWork(cal, -5)).toBe(0);
    expect(toWork(cal, at(0, 8))).toBe(0);
    expect(toWork(cal, at(0, 10, 30))).toBe(90);
    expect(toWork(cal, at(0, 23))).toBe(480);
    expect(toWork(cal, at(5, 12))).toBe(480 * 5);
    expect(toWork(cal, at(7, 9, 30))).toBe(480 * 5 + 30);
  });
  it("places work that ends at closing on that day, not the next morning", () => {
    expect(toClock(cal, 480)).toBe(at(0, 17));
    expect(toClock(cal, 481)).toBe(at(1, 9, 1));
    expect(toClock(cal, 480 * 5)).toBe(at(4, 17));
    expect(toClock(cal, 480 * 5 + 1)).toBe(at(7, 9, 1));
  });
  it("honours closed days", () => {
    const c = makeCalendar({ openMin: 540, closeMin: 1020, workdays: week, closedDays: [1], days: 14 });
    expect(toClock(c, 481)).toBe(at(2, 9, 1));
  });
  it("round-trips any amount of work", () => {
    fc.assert(
      fc.property(fc.double({ min: 0.001, max: 480 * 40, noNaN: true }), (w) => Math.abs(toWork(cal, toClock(cal, w)) - w) < 1e-6),
    );
  });
  it("refuses impossible times and calendars", () => {
    expect(() => toClock(cal, 480 * 60)).toThrow();
    expect(() => toWork(cal, at(70, 9))).toThrow();
    expect(() => makeCalendar({ openMin: 600, closeMin: 600, workdays: [0], closedDays: [], days: 7 })).toThrow();
  });
});

describe("carrier cutoff", () => {
  it("uses today at or before the cutoff, otherwise the next working day", () => {
    expect(nextCutoff(cal, at(0, 15), 960)).toBe(at(0, 16));
    expect(nextCutoff(cal, at(0, 16), 960)).toBe(at(0, 16));
    expect(nextCutoff(cal, at(0, 16, 1), 960)).toBe(at(1, 16));
    expect(nextCutoff(cal, at(4, 16, 30), 960)).toBe(at(7, 16));
    expect(nextCutoff(cal, at(6, 3), 960)).toBe(at(7, 16));
  });
  it("fails loudly when the calendar runs out", () => {
    expect(() => nextCutoff(cal, at(69, 23), 960)).toThrow();
  });
});
