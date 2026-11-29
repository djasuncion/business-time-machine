// Runs Claude Code once on data/dev and saves the process-map draft as a replay. Run by hand, never in CI.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { parseCsv } from "../src/model/clean.ts";

const MODEL = "claude-opus-5-5";
const out = new URL("../data/replay/process-map-draft.json", import.meta.url);
if (existsSync(out)) throw new Error("the draft is a single saved run and already exists");

const rows = parseCsv(readFileSync(new URL("../data/dev/events.csv", import.meta.url), "utf8"));
const firstOrders = [...new Set(rows.map((r) => r.order_id!))].slice(0, 40);
const sample = rows.filter((r) => firstOrders.includes(r.order_id!));
const counts = new Map<string, number>();
for (const r of rows) counts.set(r.event!, (counts.get(r.event!) ?? 0) + 1);
// Every name needs at least one citable row, even if the 40-order sample misses it.
const extra = [...counts.keys()].filter((n) => !sample.some((r) => r.event === n)).flatMap((n) => rows.filter((r) => r.event === n).slice(0, 2));

const prompt = [
  "You are drafting a process map for an invented online store from its messy event log. A person will check your draft.",
  "The store has five steps, in this order: payment, stock, proof, pack, handoff. At proof, staff send a personalization proof and the customer then approves it or asks for changes.",
  "Map every event name to exactly one step and one type. Allowed types: payment, stock and pack use start or done; proof uses start, sent, approved or changes; handoff uses collected.",
  "For each event name cite 1 to 3 record ids, copied exactly, whose event is that name. Use your judgment from the order of events; do not invent names or ids.",
  'Reply with JSON only, no code fence: {"mapping":[{"event":"...","step":"...","type":"...","evidence":["R000001"],"confidence":"high|medium|low"}],"notes":["short observations about the mess, if any"]}',
  "",
  "Event names and how often each appears:",
  ...[...counts].map(([n, c]) => `${n}: ${c}`),
  "",
  "Records (record_id,order_id,event,occurred_at,note):",
  ...[...sample, ...extra].map((r) => [r.record_id, r.order_id, r.event, r.occurred_at, r.note].join(",")),
].join("\n");

// One fixed string, because npm installs a .cmd shim on Windows. The prompt goes in on stdin.
const command = `claude -p --model ${MODEL} --output-format json --tools "" --safe-mode --no-session-persistence`;
const run = spawnSync(command, {
  shell: true,
  input: prompt,
  cwd: tmpdir(),
  encoding: "utf8",
  maxBuffer: 1e8,
});
if (run.status !== 0) throw new Error(`claude exited ${run.status}: ${run.error?.message ?? run.stderr.slice(0, 500)}`);
const reply = JSON.parse(run.stdout) as { result: string; is_error?: boolean; modelUsage?: Record<string, unknown> };
if (reply.is_error) throw new Error("claude reported an error");
mkdirSync(new URL("../data/replay/", import.meta.url), { recursive: true });
writeFileSync(
  out,
  JSON.stringify(
    {
      label: "Saved replay of one Claude Code run. Not edited.",
      tool: "Claude Code (claude -p, no tools)",
      model: MODEL,
      modelsReported: Object.keys(reply.modelUsage ?? {}),
      date: new Date().toISOString().slice(0, 10),
      prompt,
      rawOutput: reply.result,
    },
    null,
    2,
  ) + "\n",
);
console.log("saved data/replay/process-map-draft.json,", reply.result.length, "characters of output");
