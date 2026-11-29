import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { computeFreeze, fitProject, freeze, loadProject, runScore, writeJson } from "../scripts/project.ts";
import { gateState } from "../src/model/gate.ts";
import { buildHoldoutScenario, parseExpected, parseInputs, scoreHoldout } from "../src/model/holdout.ts";

const repo = fileURLToPath(new URL("..", import.meta.url));
const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((r) => rmSync(r, { recursive: true, force: true })));

function copy(): string {
  const root = mkdtempSync(join(tmpdir(), "btm-"));
  roots.push(root);
  for (const p of ["src/engine", "src/model", "data/dev", "data/replay", "scripts"]) cpSync(join(repo, p), join(root, p), { recursive: true });
  for (const p of ["data/model", "eval/holdout"]) mkdirSync(join(root, p), { recursive: true });
  writeJson(root, "data/model/fitted.json", fitProject(loadProject(root)));
  return root;
}

// Made-up orders, not the real holdout.
const arrivals = Array.from({ length: 12 }, (_, i) => ({
  orderId: `T-${i}`,
  placedAt: "2026-03-16T08:00:00-07:00",
  promisedShipDate: i < 3 ? "2026-03-16" : "2026-03-20",
}));
const open = (orderId: string, placedAt: string, step: string, stepState: string) => ({ orderId, placedAt, promisedShipDate: "2026-03-18", step, stepState });
const inputs = {
  cutoffAt: "2026-03-16T00:00:00-07:00",
  openOrders: [
    open("O-1", "2026-03-13T10:00:00-07:00", "handoff", "queued"),
    open("O-2", "2026-03-13T10:00:00-07:00", "proof", "with_customer"),
    open("O-3", "2026-03-13T11:00:00-07:00", "pack", "in_progress"),
  ],
  arrivals,
};
const expectedFor = (handoffAt: string, lateCount: number, hours: number) => ({
  scoredOrders: 12,
  lateCount,
  lateRate: lateCount / 12,
  medianCycleHours: hours,
  orders: arrivals.map((a) => ({ orderId: a.orderId, handoffAt })),
  events: [],
});
const sameDay = expectedFor("2026-03-16T16:30:00-07:00", 0, 8.5);
const veryLate = expectedFor("2026-04-20T16:30:00-07:00", 12, 848.5);
const put = (root: string, expected: unknown) => {
  writeJson(root, "eval/holdout/inputs.json", inputs);
  writeJson(root, "eval/holdout/expected.json", expected);
};

describe("before the freeze", () => {
  it("never opens the holdout, even a broken one", () => {
    const root = copy();
    writeFileSync(join(root, "eval/holdout/inputs.json"), "not json");
    writeFileSync(join(root, "eval/holdout/expected.json"), "not json");
    const r = runScore(root, 20);
    expect(r).toMatchObject({ ok: true, score: null });
    expect(r.lines.at(-1)).toBe("HOLDOUT NOT SCORED");
  });
});

describe("freezing", () => {
  it("refuses a stale fit, a second freeze, and a project that was already scored", () => {
    const root = copy();
    writeJson(root, "data/model/fitted.json", {});
    expect(() => freeze(root)).toThrow(/stale/);
    writeJson(root, "data/model/fitted.json", fitProject(loadProject(root)));
    writeJson(root, "eval/score.json", {});
    expect(() => freeze(root)).toThrow(/already scored/);
    rmSync(join(root, "eval/score.json"));
    freeze(root);
    expect(() => freeze(root)).toThrow(/already frozen/);
  });
  it("ignores line endings, so Windows and Linux agree", () => {
    const root = copy();
    const before = computeFreeze(root).hash;
    const path = join(root, "src/model/gate.ts");
    writeFileSync(path, readFileSync(path, "utf8").replaceAll("\r\n", "\n").replaceAll("\n", "\r\n"));
    expect(computeFreeze(root).hash).toBe(before);
  });
  it.each([
    "src/model/gate.ts",
    "src/engine/simulate.ts",
    "data/dev/events.csv",
    "data/replay/process-map-draft.json",
    "data/model/fitted.json",
    "scripts/project.ts",
    "scripts/score.ts",
  ])("covers %s, and does not open the holdout after it changes", (file) => {
    const root = copy();
    freeze(root);
    writeFileSync(join(root, "eval/holdout/inputs.json"), "not json");
    writeFileSync(join(root, file), readFileSync(join(root, file), "utf8") + (file.endsWith(".json") ? " " : "\n"));
    const r = runScore(root, 5);
    expect(r).toMatchObject({ ok: false, score: null });
    expect(r.lines).toContain(`  ${file}`);
  });
});

describe("after the freeze", () => {
  it("fails on a miss, and the saved score keeps the gate shut", () => {
    const root = copy();
    put(root, veryLate);
    const { hash } = freeze(root);
    const r = runScore(root, 20);
    expect(r.ok).toBe(false);
    expect(r.lines.at(-1)).toBe("MISSED");
    expect(gateState(r.score, hash)).toMatchObject({ open: false, reason: "missed" });
  });
  it("gives the same score twice", () => {
    const root = copy();
    put(root, sameDay);
    freeze(root);
    expect(runScore(root, 20).score).toEqual(runScore(root, 20).score);
  });
  it("scores totals that were rounded, from the per-order times", () => {
    const root = copy();
    // 3 of 12 late, handed off 32.5 hours after placement: a rate rounded to 2 places and a median to whole hours.
    put(root, { ...expectedFor("2026-03-17T16:30:00-07:00", 3, 33), lateRate: 0.25 });
    freeze(root);
    expect(runScore(root, 5).score!.actual).toEqual({ lateRate: 0.25, medianCycleMin: 1950 });
  });
  it("fails, without opening the holdout, if the freeze is deleted after a score", () => {
    const root = copy();
    writeFileSync(join(root, "eval/holdout/inputs.json"), "not json");
    writeJson(root, "eval/score.json", {});
    expect(runScore(root, 5)).toMatchObject({ ok: false, score: null });
  });
  it("refuses a late count that is off by one", () => {
    const root = copy();
    put(root, { ...sameDay, lateCount: 1 });
    freeze(root);
    expect(() => runScore(root, 5)).toThrow(/does not agree/);
  });
  it("refuses expected results that disagree with their own orders", () => {
    const root = copy();
    put(root, { ...sameDay, lateRate: 0.5 });
    freeze(root);
    expect(() => runScore(root, 5)).toThrow(/does not agree/);
    put(root, { ...sameDay, orders: sameDay.orders.slice(1) });
    expect(() => runScore(root, 5)).toThrow(/no handoff/);
  });
});

describe("holdout scenario", () => {
  const dev = loadProject(repo);
  it("starts open orders at their step, work in progress first, and drops those only waiting for the carrier", () => {
    const s = buildHoldoutScenario(dev, parseInputs(inputs));
    expect(s.ids.slice(0, 2)).toEqual(["O-3", "O-2"]);
    expect(s.orders.slice(0, 2).map((o) => o.start.stage)).toEqual([4, 3]);
    expect(s.orders[1]!.start.elapsedMin).toBeGreaterThan(0);
    expect(s.scored).toEqual([false, false, ...arrivals.map(() => true)]);
  });
  it("predicts without looking at the answers", () => {
    const fit = fitProject(dev);
    const a = scoreHoldout(dev, fit, parseInputs(inputs), parseExpected(sameDay), 10, 1);
    const b = scoreHoldout(dev, fit, parseInputs(inputs), parseExpected(veryLate), 10, 1);
    expect(a.prediction).toEqual(b.prediction);
    expect(a.actual).not.toEqual(b.actual);
  });
});
