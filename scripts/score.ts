import { fileURLToPath } from "node:url";
import { runScore, writeJson } from "./project.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const { ok, lines, score } = runScore(root);
console.log(lines.join("\n"));
if (score) writeJson(root, "eval/score.json", score);
if (!ok) process.exitCode = 1;
