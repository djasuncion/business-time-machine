// Checks the real build, with the real score, in installed Chrome. Run after `npm run build`, with `npm run preview` serving.
// Usage: node e2e/real-check.mjs <folder for screenshots>
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const url = "http://localhost:4102";
const shots = process.argv[2] ?? "test-results";
const browser = await chromium.launch({ channel: "chrome" });
let failed = false;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? `: ${detail}` : ""}`);
  if (!ok) failed = true;
};

for (const width of [1440, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  const outside = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  context.on("request", (r) => !r.url().startsWith(url) && !/^(data|blob):/.test(r.url()) && outside.push(r.url()));

  await page.goto(url, { waitUntil: "networkidle" });
  check(`${width}px: no test fixture banner`, (await page.getByText("Test fixture").count()) === 0);
  check(`${width}px: no what-if before confirm`, (await page.getByTestId("results").count()) === 0);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Confirm this map" }).click();
  await page.getByTestId("results").waitFor();
  check(`${width}px: gate open offline`, (await page.getByText("All six marks pass").count()) === 1);

  for (const name of ["Proof reminders", "Label and slip printing", "Payment auto-check"]) {
    const started = Date.now();
    await page.getByText(name, { exact: true }).first().click();
    await page.getByTestId("results").filter({ hasText: name }).waitFor();
    const ms = Date.now() - started;
    check(`${width}px: ${name} in 3 s or less`, ms <= 3000, `${ms} ms`);
    console.log("     " + (await page.getByTestId("results").locator("h3").innerText()));
  }

  const slider = page.getByRole("slider", { name: "Day of the month" });
  await slider.fill(await slider.getAttribute("max"));
  console.log("     lane totals at the end: " + (await page.getByTestId("lane").locator("h3 + p").allInnerTexts()).join(" | "));
  await slider.fill(String(10 * 1440 + 720));
  await page.locator("#replay").screenshot({ path: `${shots}/real-replay-${width}.png` });
  await page.locator("#check").screenshot({ path: `${shots}/real-check-${width}.png` });

  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
  check(`${width}px: no serious or critical axe issues`, serious.length === 0, serious.join(", "));
  check(`${width}px: no sideways scroll`, (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  check(`${width}px: no console errors or warnings`, problems.length === 0, problems.join(" / "));
  check(`${width}px: no outside requests`, outside.length === 0, outside.join(" "));
  await context.close();
}
await browser.close();
process.exitCode = failed ? 1 : 0;
