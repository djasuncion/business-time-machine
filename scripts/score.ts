import { existsSync } from "node:fs";

if (existsSync(new URL("../eval/freeze.json", import.meta.url))) {
  throw new Error("eval/freeze.json exists but holdout scoring is not built yet");
}
console.log("Development backtest: not built yet");
console.log("HOLDOUT NOT SCORED");
