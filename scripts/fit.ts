import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fitProject, loadProject, writeJson } from "./project.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
mkdirSync(new URL("../data/model", import.meta.url), { recursive: true });
const dev = loadProject(root);
const fit = fitProject(dev);
writeJson(root, "data/model/fitted.json", fit);
console.log(dev.report, fit);
