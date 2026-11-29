import { describe, expect, it } from "vitest";
import { cleanEvents, parseCsv, parseTimestamp, type EventMap } from "../src/model/clean.ts";

// 2026-03-02 00:00 at UTC-07:00 is minute 0.
const base = Date.UTC(2026, 2, 2, 7) / 60000;
const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;

describe("parseTimestamp", () => {
  it("reads every format the log uses", () => {
    expect(parseTimestamp("2026-03-02T09:30:32-07:00", base)).toBeCloseTo(at(0, 9, 30) + 32 / 60, 6);
    expect(parseTimestamp("2026-03-02 09:30", base)).toBe(at(0, 9, 30));
    expect(parseTimestamp("03/02/2026 9:30 AM", base)).toBe(at(0, 9, 30));
    expect(parseTimestamp("03/02/2026 12:05 PM", base)).toBe(at(0, 12, 5));
    expect(parseTimestamp("03/02/2026 12:05 AM", base)).toBe(at(0, 0, 5));
    expect(parseTimestamp("02 Mar 2026 09:30", base)).toBe(at(0, 9, 30));
  });
  it("reads slash dates as month first", () => {
    expect(parseTimestamp("03/04/2026 1:00 PM", base)).toBe(at(2, 13));
    expect(parseTimestamp("12/31/2025 1:00 PM", base)).toBeLessThan(0);
  });
  it("uses the offset of an ISO time", () => {
    expect(parseTimestamp("2026-03-02T16:30:00+00:00", base)).toBe(at(0, 9, 30));
  });
  it("reads UTC and fractional seconds", () => {
    expect(parseTimestamp("2026-03-02T16:30:00Z", base)).toBe(at(0, 9, 30));
    expect(parseTimestamp("2026-03-02T09:30:00.250-07:00", base)).toBe(at(0, 9, 30));
  });
  it("returns null when there is nothing to read", () => {
    for (const bad of ["", "   ", "tomorrow", "02/30/2026 9:00 AM", "2026-02-30 09:00", "2026-03-02 25:00", "03/02/2026 13:00 PM", "02 Xxx 2026 09:00"]) {
      expect(parseTimestamp(bad, base)).toBeNull();
    }
  });
});

describe("parseCsv", () => {
  it("handles quotes, commas in quotes, doubled quotes, CRLF and blank lines", () => {
    expect(parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\r\n\r\n2,,z\n')).toEqual([
      { a: "1", b: "x, y", c: 'say "hi"' },
      { a: "2", b: "", c: "z" },
    ]);
  });
  it("reads a last row without a line break", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([{ a: "1", b: "2" }]);
  });
  it("rejects bad files", () => {
    expect(() => parseCsv("a,b\n1,2,3\n")).toThrow();
    expect(() => parseCsv("")).toThrow();
  });
});

const map: EventMap = {
  "Payment approved": { step: "payment", type: "done" },
  payment_ok: { step: "payment", type: "done" },
  "Proof sent": { step: "proof", type: "sent" },
  proof_out: { step: "proof", type: "sent" },
  "Proof started": { step: "proof", type: "start" },
};
const row = (record_id: string, order_id: string, event: string, occurred_at: string, note = "") => ({
  record_id,
  order_id,
  event,
  occurred_at,
  note,
});

describe("cleanEvents", () => {
  const run = (rows: ReturnType<typeof row>[]) => cleanEvents(rows, map, new Set(["A", "B"]), base);

  it("maps names to steps and types", () => {
    const r = run([row("R1", "A", "payment_ok", "2026-03-02 10:00")]);
    expect(r.events).toEqual([{ recordId: "R1", orderId: "A", step: "payment", type: "done", atMin: at(0, 10) }]);
    expect(r.report).toMatchObject({ rows: 1, kept: 1, duplicates: 0, untimed: 0 });
  });
  it("drops a repeat of the same event within a minute and keeps the first", () => {
    const r = run([row("R1", "A", "payment_ok", "2026-03-02 10:00"), row("R2", "A", "Payment approved", "2026-03-02T10:00:20-07:00")]);
    expect(r.events.map((e) => e.recordId)).toEqual(["R1"]);
    expect(r.report.duplicates).toBe(1);
  });
  it("keeps a real second send after changes", () => {
    expect(run([row("R1", "A", "proof_out", "2026-03-02 10:00"), row("R2", "A", "Proof sent", "2026-03-02 13:00")]).events).toHaveLength(2);
  });
  it("keeps a row with no time as untimed and drops its untimed copy", () => {
    const r = run([row("R1", "A", "Proof started", ""), row("R2", "A", "Proof started", "", "logged late"), row("R3", "B", "Proof started", "")]);
    expect(r.events.map((e) => [e.recordId, e.atMin])).toEqual([
      ["R1", null],
      ["R3", null],
    ]);
    expect(r.report).toMatchObject({ duplicates: 1, untimed: 2 });
  });
  it("lets a timed copy replace an untimed one, and drops an untimed copy of a timed one", () => {
    const a = run([row("R1", "A", "payment_ok", "2026-03-02 10:00"), row("R2", "A", "payment_ok", "")]);
    expect(a.events.map((e) => e.recordId)).toEqual(["R1"]);
    const b = run([row("R1", "A", "payment_ok", ""), row("R2", "A", "payment_ok", "2026-03-02 10:00")]);
    expect(b.events.map((e) => [e.recordId, e.atMin])).toEqual([["R2", at(0, 10)]]);
    expect(b.report).toMatchObject({ duplicates: 1, untimed: 0 });
  });
  it("reports unknown names, unknown orders and unreadable times instead of guessing", () => {
    const r = run([
      row("R1", "A", "Mystery step", "2026-03-02 10:00"),
      row("R2", "Z", "payment_ok", "2026-03-02 10:00"),
      row("R3", "A", "payment_ok", "not a date"),
    ]);
    expect(r.events).toEqual([]);
    expect(r.report).toMatchObject({ unmappedNames: { "Mystery step": 1 }, unknownOrders: 1, unreadableTimes: 1, kept: 0 });
  });
  it("accounts for every row", () => {
    const r = run([row("R1", "A", "?", ""), row("R2", "A", "payment_ok", ""), row("R3", "A", "payment_ok", ""), row("R4", "Q", "payment_ok", "")]).report;
    const unmapped = Object.values(r.unmappedNames).reduce((a, b) => a + b, 0);
    expect(r.kept + r.duplicates + r.unreadableTimes + r.unknownOrders + unmapped).toBe(r.rows);
  });
  it("keeps two proof rounds apart when the first has no time", () => {
    const r = run([row("R1", "A", "Proof started", ""), row("R2", "A", "Proof sent", "2026-03-02 10:00"), row("R3", "A", "Proof started", "2026-03-02 14:00")]);
    expect(r.events.map((e) => e.recordId).sort()).toEqual(["R1", "R2", "R3"]);
  });
  it("counts times it converted from another format", () => {
    const r = run([row("R1", "A", "payment_ok", "03/02/2026 9:00 AM"), row("R2", "B", "payment_ok", "2026-03-02T09:00:00-07:00")]);
    expect(r.report.reformatted).toBe(1);
  });
  it("sorts by time with untimed rows last", () => {
    const r = run([row("R1", "A", "Proof started", ""), row("R2", "A", "payment_ok", "2026-03-02 10:00")]);
    expect(r.events.map((e) => e.recordId)).toEqual(["R2", "R1"]);
  });
});
