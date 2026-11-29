import { simulateMany } from "../model/predict.ts";
import { monthScenario } from "../model/whatif.ts";
import type { RunsRequest, RunsReply } from "./protocol.ts";

const post = (m: RunsReply): void => self.postMessage(m);

self.onmessage = ({ data }: MessageEvent<RunsRequest>): void => {
  try {
    const stats = simulateMany(data.store, data.fit, monthScenario(data.orders), {
      runs: data.runs,
      firstRun: data.firstRun,
      seed: data.seed,
      automation: data.automation,
    });
    post({ id: data.id, ok: true, stats });
  } catch (e) {
    post({ id: data.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
