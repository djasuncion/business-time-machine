import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { weekTwoBacktest, type Backtest } from "../src/model/backtest.ts";
import { fitModel, type Fit } from "../src/model/fit.ts";
import type { Mark } from "../src/model/gate.ts";
import { parseExpected, parseInputs, scoreHoldout, type HoldoutScore } from "../src/model/holdout.ts";
import { parseDraft, toEventMap } from "../src/model/process-map.ts";
import { loadDev, type DevData } from "../src/model/store.ts";
import { buildTimelines } from "../src/model/timeline.ts";

export const RUNS = 1000;
export const SEED = 20261129;
const CUTOFF_MIN = 14 * 1440;

export type Freeze = { hash: string; runs: number; seed: number; files: Record<string, string> };
export type SavedScore = HoldoutScore & { freezeHash: string };

export const readText = (root: string, path: string): string => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");
export const readJson = (root: string, path: string): unknown => JSON.parse(readText(root, path));
export const has = (root: string, path: string): boolean => existsSync(join(root, path));
export const writeJson = (root: string, path: string, value: unknown): void => writeFileSync(join(root, path), JSON.stringify(value, null, 2) + "\n");

export function loadProject(root: string): DevData {
  const draft = readJson(root, "data/replay/process-map-draft.json") as { rawOutput: string };
  return loadDev(
    readJson(root, "data/dev/company.json"),
    readText(root, "data/dev/orders.csv"),
    readText(root, "data/dev/events.csv"),
    toEventMap(parseDraft(draft.rawOutput)),
  );
}

export const fitProject = (dev: DevData): Fit => fitModel(buildTimelines(dev.events, CUTOFF_MIN).values(), dev.store.calendar, CUTOFF_MIN);

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Everything that decides the score. */
export function frozenFiles(root: string): string[] {
  const under = (dir: string): string[] =>
    readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name).slice(join(root, "/").length).replaceAll("\\", "/"));
  return [
    ...under("src/engine"),
    ...under("src/model"),
    ...under("data/dev").filter((f) => !f.endsWith(".gitkeep")),
    "data/replay/process-map-draft.json",
    "data/model/fitted.json",
    "scripts/project.ts",
    "scripts/score.ts",
  ].sort();
}

export function computeFreeze(root: string): Freeze {
  const files = Object.fromEntries(frozenFiles(root).map((f) => [f, sha(readText(root, f))]));
  return { hash: sha(JSON.stringify([RUNS, SEED, files])), runs: RUNS, seed: SEED, files };
}

export function freeze(root: string): Freeze {
  if (has(root, "eval/freeze.json")) throw new Error("already frozen");
  if (has(root, "eval/score.json")) throw new Error("already scored; frozen files must not change");
  const fit = fitProject(loadProject(root));
  if (JSON.stringify(readJson(root, "data/model/fitted.json")) !== JSON.stringify(fit)) throw new Error("data/model/fitted.json is stale; run npm run fit");
  const f = computeFreeze(root);
  writeJson(root, "eval/freeze.json", f);
  return f;
}

const markLine = (m: Mark): string => `  ${m.pass ? "PASS" : "MISS"}  ${m.id.padEnd(12)} ${m.value.toFixed(4)} (limit ${m.limit})`;

export type ScoreOutcome = { ok: boolean; lines: string[]; backtest: Backtest; score: SavedScore | null };

export function runScore(root: string, runs = RUNS): ScoreOutcome {
  const dev = loadProject(root);
  const backtest = weekTwoBacktest(dev, runs, SEED);
  const lines = [`Development backtest: fit week 1, predict week 2 (${backtest.scoredOrders} orders, ${runs} runs)`, ...backtest.marks.map(markLine)];
  if (!has(root, "eval/freeze.json") && has(root, "eval/score.json")) {
    return { ok: false, lines: [...lines, "eval/score.json exists without eval/freeze.json, holdout not opened"], backtest, score: null };
  }
  if (!has(root, "eval/freeze.json")) return { ok: true, lines: [...lines, "HOLDOUT NOT SCORED"], backtest, score: null };

  const frozen = readJson(root, "eval/freeze.json") as Freeze;
  const now = computeFreeze(root);
  if (frozen.hash !== now.hash) {
    const changed = [...new Set([...Object.keys(frozen.files), ...Object.keys(now.files)])].filter((f) => frozen.files[f] !== now.files[f]);
    return { ok: false, lines: [...lines, "HASH MISMATCH, holdout not opened:", ...changed.map((f) => `  ${f}`)], backtest, score: null };
  }
  const fit = readJson(root, "data/model/fitted.json") as Fit;
  const inputs = parseInputs(readJson(root, "eval/holdout/inputs.json"));
  const expected = parseExpected(readJson(root, "eval/holdout/expected.json"));
  const score: SavedScore = { freezeHash: frozen.hash, ...scoreHoldout(dev, fit, inputs, expected, runs, SEED) };
  const ok = score.marks.every((m) => m.pass);
  return { ok, lines: [...lines, `Holdout: weeks 3 and 4 (${score.scoredOrders} orders, ${runs} runs)`, ...score.marks.map(markLine), ok ? "ALL MARKS PASS" : "MISSED"], backtest, score };
}
