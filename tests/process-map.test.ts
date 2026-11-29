import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv, type RawEvent } from "../src/model/clean.ts";
import { checkDraft, parseDraft, toEventMap, type MapDraft } from "../src/model/process-map.ts";

const row = (record_id: string, event: string): RawEvent => ({ record_id, order_id: "A", event, occurred_at: "", note: "" });
const pairs = [
  ["payment", "start"], ["payment", "done"], ["stock", "start"], ["stock", "done"],
  ["proof", "start"], ["proof", "sent"], ["proof", "approved"], ["proof", "changes"],
  ["pack", "start"], ["pack", "done"], ["handoff", "collected"],
] as const;
const rows = pairs.map(([s, t], i) => row(`R${i}`, `${s} ${t}`));
const good = (): MapDraft => ({
  mapping: pairs.map(([step, type], i) => ({ event: `${step} ${type}`, step, type, evidence: [`R${i}`], confidence: "high" as const })),
  notes: [],
});
const problems = (d: MapDraft, r = rows) => checkDraft(d, r).map((f) => f.problem);

describe("checkDraft", () => {
  it("accepts a complete, supported map", () => {
    expect(checkDraft(good(), rows)).toEqual([]);
  });
  it("flags evidence that does not exist or says something else", () => {
    const d = good();
    d.mapping[0]!.evidence = ["R99"];
    d.mapping[1]!.evidence = ["R0"];
    d.mapping[2]!.evidence = [];
    expect(problems(d)).toEqual([expect.stringContaining("does not exist"), expect.stringContaining('says "payment start"'), "cites no records"]);
  });
  it("flags a name mapped twice and a type the step cannot have", () => {
    const d = good();
    d.mapping.push({ ...d.mapping[0]!, step: "stock" });
    d.mapping[10] = { ...d.mapping[10]!, type: "done" };
    expect(problems(d)).toEqual(expect.arrayContaining(["mapped more than once", "handoff cannot have the type done", "nothing is mapped to handoff collected"]));
  });
  it("flags names left out and steps left empty", () => {
    const d = good();
    d.mapping.splice(8, 1);
    expect(problems(d)).toEqual(["not mapped", "nothing is mapped to pack start"]);
  });
});

describe("parseDraft", () => {
  it("rejects anything that is not the agreed shape", () => {
    expect(() => parseDraft("no json")).toThrow();
    expect(() => parseDraft('{"mapping":[{"event":"x","step":"shipping","type":"done","evidence":[],"confidence":"high"}],"notes":[]}')).toThrow();
  });
});

describe("the saved replay", () => {
  const saved = JSON.parse(readFileSync(new URL("../data/replay/process-map-draft.json", import.meta.url), "utf8")) as Record<string, string>;
  const log = parseCsv(readFileSync(new URL("../data/dev/events.csv", import.meta.url), "utf8")) as RawEvent[];
  it("records the prompt, model and date", () => {
    expect(saved.model).toMatch(/^claude-/);
    expect(saved.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(saved.prompt!.length).toBeGreaterThan(1000);
  });
  it("covers every event name in the log", () => {
    const map = toEventMap(parseDraft(saved.rawOutput!));
    for (const r of log) expect(map[r.event]).toBeDefined();
  });
});
