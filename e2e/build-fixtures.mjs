// Builds the two test sites, then restores the real site data.
import { execSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";

const sh = (command) => execSync(command, { stdio: "inherit" });
for (const kind of ["open", "missed"]) {
  sh(`node scripts/site-data.ts --fixture=${kind}`);
  sh("npx next build");
  rmSync(`.sites/${kind}`, { recursive: true, force: true });
  cpSync("out", `.sites/${kind}`, { recursive: true });
}
sh("npm run build");
