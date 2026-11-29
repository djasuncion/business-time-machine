import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { MISSED, OPEN } from "../playwright.config.ts";

/** Records console problems, outside requests and every message sent to a worker. */
async function watch(page: Page, origin: string) {
  const problems: string[] = [];
  const outside: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.context().on("request", (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) outside.push(r.url());
  });
  await page.addInitScript(() => {
    const w = window as unknown as { workerMessages: number };
    w.workerMessages = 0;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      w.workerMessages++;
      return (send as (...a: unknown[]) => void).apply(this, args);
    };
  });
  return { problems, outside };
}

const workerMessages = (page: Page) => page.evaluate(() => (window as unknown as { workerMessages: number }).workerMessages);
const confirm = (page: Page) => page.getByRole("button", { name: "Confirm this map" }).click();
const results = (page: Page) => page.getByTestId("results");

test("nothing about what-ifs exists until the map is confirmed, then the whole flow works", async ({ page }) => {
  const seen = await watch(page, OPEN);
  await page.goto(OPEN);
  await expect(page.getByText("Demo data: invented company", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved replay of one claude", { exact: false })).toBeVisible();
  await expect(results(page)).toHaveCount(0);
  await expect(page.getByText("What it would be worth")).toHaveCount(0);
  await expect(page.getByText("PASS", { exact: false })).toHaveCount(0);
  expect(await workerMessages(page)).toBe(0);

  await confirm(page);
  await expect(page.getByText("All six marks pass", { exact: false })).toBeVisible();
  await expect(results(page)).toBeVisible();
  await expect(results(page)).toContainText("Results are estimates.");
  await expect(results(page)).toContainText("Simulated baseline");
  await expect(results(page)).not.toContainText("not checked against");
  expect(await workerMessages(page)).toBeGreaterThan(0);

  await expect(page.getByTestId("day")).toHaveText("DAY 1");
  await page.getByRole("button", { name: "Forward one day" }).click();
  await expect(page.getByTestId("day")).toHaveText("DAY 2");
  await page.getByRole("button", { name: "Back one day" }).click();
  await expect(page.getByTestId("day")).toHaveText("DAY 1");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("day")).not.toHaveText("DAY 1");
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("slider", { name: "Day of the month" }).fill(String(12 * 1440 + 720));
  await expect(page.getByTestId("day")).toHaveText("DAY 13");
  await expect(page.getByTestId("lane")).toHaveCount(2);

  for (const name of ["Proof reminders", "Label and slip printing", "Payment auto-check"]) {
    await page.getByText(name, { exact: true }).first().click();
    await expect(results(page)).toContainText(name);
  }
  expect(seen.problems).toEqual([]);
  expect(seen.outside).toEqual([]);
});

test("every assumption can be edited and reset, and only process edits are marked unchecked", async ({ page }) => {
  await page.goto(OPEN);
  await confirm(page);
  await expect(results(page)).toBeVisible();
  await page.getByText("Every assumption, editable").click();

  const fields = page.locator("#worth input[type=number]");
  const count = await fields.count();
  expect(count).toBeGreaterThan(20);
  const original = await fields.evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value));

  const text = () => results(page).innerText();
  const before = await text();
  const monthly = page.getByRole("spinbutton", { name: /Monthly cost/ });
  await monthly.fill("999");
  await monthly.blur();
  await expect(results(page)).toContainText("$999");
  expect(await text()).not.toBe(before);
  await expect(results(page)).not.toContainText("not checked against");

  const pay = page.getByRole("spinbutton", { name: /Payment time/ });
  await pay.fill("14");
  await pay.press("Enter");
  await expect(results(page)).toContainText("Your assumptions, not checked against weeks 3 and 4");

  for (let i = 0; i < count; i++) {
    const field = fields.nth(i);
    const max = Number(await field.getAttribute("max"));
    const old = Number(await field.inputValue());
    const next = old + 1 <= max ? old + 1 : old / 2;
    await field.fill(String(next));
    await field.blur();
    await expect(fields.nth(i)).toHaveValue(String(Number(next.toFixed(4))));
  }
  await page.getByRole("button", { name: "Reset Payment time" }).click();
  await expect(pay).toHaveValue("11.3106");
  await page.getByRole("button", { name: "Reset every assumption" }).click();
  await expect(results(page)).not.toContainText("not checked against");
  expect(await fields.evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value))).toEqual(original);
  await expect.poll(text).toBe(before);

  await pay.fill("-3");
  await pay.blur();
  await expect(pay).toHaveValue(original[await fields.evaluateAll((all) => all.findIndex((e) => e.parentElement!.textContent!.includes("Payment time")))]!);
});

test("a changed map has to be confirmed again and is marked unchecked", async ({ page }) => {
  await page.goto(OPEN);
  await confirm(page);
  await expect(results(page)).toBeVisible();
  await page.getByText("4 Pack", { exact: false }).first().click();
  await page.getByLabel("Step for Packed", { exact: true }).selectOption("pack start");
  await expect(results(page)).toHaveCount(0);
  await confirm(page);
  await expect(results(page)).toContainText("Your assumptions, not checked against weeks 3 and 4");
  await page.getByRole("button", { name: "Back to the AI draft" }).click();
  await expect(results(page)).toHaveCount(0);
  await confirm(page);
  await expect(results(page)).not.toContainText("not checked against");
});

test("a missed mark keeps everything locked, whatever the viewer edits", async ({ page }) => {
  await page.goto(MISSED);
  await confirm(page);
  await expect(page.getByRole("status").filter({ hasText: "Locked." })).toContainText("missed a mark");
  await expect(page.getByText("MISS", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("off by 20.0 points", { exact: false })).toBeVisible();
  await expect(page.getByText("What it would be worth")).toHaveCount(0);
  await page.getByText("4 Pack", { exact: false }).first().click();
  await page.getByLabel("Step for Packed", { exact: true }).selectOption("pack start");
  await confirm(page);
  await expect(results(page)).toHaveCount(0);
  await expect(page.getByTestId("lane")).toHaveCount(0);
});

test("the watcher sees no worker traffic on a locked site", async ({ page }) => {
  const seen = await watch(page, MISSED);
  await page.goto(MISSED);
  await confirm(page);
  await expect(page.getByRole("status").filter({ hasText: "Locked." })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await workerMessages(page)).toBe(0);
  expect(seen.problems).toEqual([]);
  expect(seen.outside).toEqual([]);
});

test("works with the network disconnected after the page has loaded", async ({ page, context }) => {
  await page.goto(OPEN, { waitUntil: "networkidle" });
  await context.setOffline(true);
  await confirm(page);
  await expect(results(page)).toBeVisible();
  await page.getByText("Proof reminders", { exact: true }).first().click();
  await expect(results(page)).toContainText("Proof reminders");
});

test("1,000 runs of one scenario take 3 seconds or less and the page stays responsive", async ({ page }) => {
  await page.goto(OPEN);
  await confirm(page);
  await expect(results(page)).toBeVisible();
  const timing = await page.evaluate(async () => {
    const label = [...document.querySelectorAll("label")].find((l) => l.textContent?.includes("Proof reminders"))!;
    let longest = 0;
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
    }, 10);
    const start = performance.now();
    label.click();
    while (!document.querySelector("[data-testid=results]")?.textContent?.includes("Proof reminders")) {
      await new Promise((r) => setTimeout(r, 10));
    }
    clearInterval(tick);
    return { ms: performance.now() - start, longest };
  });
  console.log(`one scenario, 1,000 runs: ${Math.round(timing.ms)} ms; longest main-thread gap ${Math.round(timing.longest)} ms`);
  expect(timing.ms).toBeLessThanOrEqual(3000);
  expect(timing.longest).toBeLessThan(500);
});

test("keyboard alone can confirm, pick an automation and play", async ({ page }) => {
  await page.goto(OPEN);
  const tabTo = async (name: string) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return el.getAttribute("aria-label") ?? el.closest("label")?.textContent ?? el.textContent ?? "";
      });
      if (label.trim() === name) return;
    }
    throw new Error(`could not reach ${name} with Tab`);
  };
  await tabTo("Confirm this map");
  await page.keyboard.press("Enter");
  await expect(results(page)).toBeVisible();
  await tabTo("Payment auto-check");
  await page.keyboard.press("ArrowRight");
  await expect(results(page)).toContainText("Proof reminders");
  await tabTo("Play");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("day")).not.toHaveText("DAY 1");
});

for (const width of [390, 1440]) {
  test(`no axe serious or critical issues and no sideways scroll at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(OPEN);
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    };
    await check();
    await confirm(page);
    await expect(results(page)).toBeVisible();
    await page.getByText("Every assumption, editable").click();
    await page.getByText("3 Proof", { exact: false }).first().click();
    await page.getByRole("slider", { name: "Day of the month" }).fill(String(10 * 1440 + 720));
    await check();
    await page.screenshot({ path: info.outputPath(`full-${width}.png`), fullPage: true });
  });
}

test("reduced motion steps the replay a day at a time", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(OPEN);
  await confirm(page);
  await expect(results(page)).toBeVisible();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByTestId("day")).toHaveText("DAY 2", { timeout: 3000 });
});
