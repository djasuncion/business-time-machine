import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { freeze } from "./project.ts";

mkdirSync(new URL("../eval", import.meta.url), { recursive: true });
console.log("frozen", freeze(fileURLToPath(new URL("..", import.meta.url))).hash);
