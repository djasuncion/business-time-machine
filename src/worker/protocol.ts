import type { Automation } from "../engine/automation.ts";
import type { Fit } from "../model/fit.ts";
import type { PlacedOrder, RunStats, Store } from "../model/predict.ts";
import { joinStats } from "../model/whatif.ts";

export type RunsRequest = {
  id: number;
  store: Store;
  fit: Fit;
  orders: readonly PlacedOrder[];
  automation: Automation | null;
  runs: number;
  firstRun: number;
  seed: number;
};
export type RunsReply = { id: number } & ({ ok: true; stats: RunStats } | { ok: false; error: string });

let pool: Worker[] = [];
let nextId = 0;

/**
 * Workers are created once, while the page loads, and kept. Creating one later would fetch its script,
 * which fails once the network is gone. Creating them sends them no work.
 */
export function warmWorkers(): Worker[] {
  if (pool.length === 0) {
    const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    pool = Array.from({ length: size }, () => new Worker(new URL("./runs.worker.ts", import.meta.url), { type: "module" }));
  }
  return pool;
}

function ask(worker: Worker, request: RunsRequest, signal: AbortSignal): Promise<RunStats> {
  return new Promise((resolve, reject) => {
    const done = new AbortController();
    const finish = (settle: () => void): void => {
      done.abort();
      settle();
    };
    worker.addEventListener(
      "message",
      ({ data }: MessageEvent<RunsReply>) => {
        if (data.id === request.id) finish(() => (data.ok ? resolve(data.stats) : reject(new Error(data.error))));
      },
      { signal: done.signal },
    );
    worker.addEventListener("error", (e) => finish(() => reject(new Error(e.message || "worker failed"))), { signal: done.signal });
    signal.addEventListener("abort", () => finish(() => reject(new DOMException("cancelled", "AbortError"))), { signal: done.signal });
    worker.postMessage(request);
  });
}

/** Small enough that an abandoned scenario stops within a fraction of a second. */
const CHUNK_RUNS = 25;

/** Hands the runs out in chunks, so only chunks already started outlive a cancel, and joins them in run order. */
export function runInWorkers(job: Omit<RunsRequest, "id" | "firstRun" | "runs">, runs: number, signal: AbortSignal): Promise<RunStats> {
  const parts: RunStats[] = new Array(Math.ceil(runs / CHUNK_RUNS));
  let next = 0;
  const drain = async (worker: Worker): Promise<void> => {
    while (next < parts.length) {
      if (signal.aborted) throw new DOMException("cancelled", "AbortError");
      const chunk = next++;
      const firstRun = chunk * CHUNK_RUNS;
      parts[chunk] = await ask(worker, { ...job, id: ++nextId, firstRun, runs: Math.min(CHUNK_RUNS, runs - firstRun) }, signal);
    }
  };
  return Promise.all(warmWorkers().map(drain)).then(() => joinStats(parts));
}
