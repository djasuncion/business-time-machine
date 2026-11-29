# Spec: Business Time Machine (V1)

Status: Approved

Approved by the owner on 2026-11-29. Source: `docs/BRIEF.md`.

## Objective

A browser demo replays four weeks of orders at an invented online store. It first shows how well it predicted weeks 3 and 4 from weeks 1 and 2. Only if that check passes does it estimate what each of three automations would have changed.

**Viewer:** a small store owner or potential client who wants to know which automation is worth paying for. They should get the point in under a minute without instructions.

**Viewer flow**

1. See messy records beside the AI-drafted process map, labeled as a saved replay. Fix a mapping if needed, then press Confirm.
2. See predicted and actual results for weeks 3 and 4, with each pass mark.
3. If every mark passes, choose an automation and play both lanes day by day.
4. Read the estimated range, cost and assumptions, and change any of them.

## The invented store

A personalized-gift store. Its name must be invented, with no matching business found in a web search. Every page shows "Demo data: invented company".

| # | Step id | What happens |
|---|---|---|
| 1 | `payment` | Staff review the payment |
| 2 | `stock` | Staff confirm the items are available |
| 3 | `proof` | Staff send a personalization proof, then the customer approves it |
| 4 | `pack` | Staff pack and label the order |
| 5 | `handoff` | The carrier collects at a fixed daily cutoff |

Each order passes through all five steps in this order. An order is late when its handoff is after its promised ship date. Cycle time is elapsed hours from placement to handoff, nights and weekends included.

### Automations

These starting values are fixed here so nobody can tune them to create the wow moment. The viewer can edit all of them. Costs are invented.

| | Payment auto-check | Proof reminders | Label and slip printing |
|---|---|---|---|
| Step | `payment` | `proof`, customer wait only | `pack` |
| Orders covered | 80% | 70% | 90% |
| Time on covered orders | 10% of normal | 50% of normal | 70% of normal |
| Failure rate on covered orders | 3% | 5% | 4% |
| When it fails | Normal time plus 20 staff minutes | Normal wait | Normal time plus 15 staff minutes |
| Setup cost | $300 | $500 | $400 |
| Monthly cost | $40 | $60 | $30 |

Other starting values: staff hour $25, late order $15. One automation is on at a time.

## Data and holdout

A **data author** creates the data before the build: a fresh Claude session that never writes the app. Its brief is this section and "The invented store".

1. Write a generator and its hidden settings **outside this repo**. The builder must not look for or open them. The hidden process uses the five steps, limited staff, working hours and random durations. The data author picks which step is the bottleneck. Step names and the style sketch are not a hint.
2. Pick the random seed before looking at any result. Do not pick a lucky month.
3. Check the following over at least 500 hidden runs of fresh weeks 3 and 4. If one fails, change volume or process settings, never a limit in this spec, then pick a new seed and start over.
   - The true late rate averages 15% to 40%.
   - A model using the hidden settings meets all six pass marks in at least 75% of runs.
   - With the automation values above, one automation cuts late orders by at least 30% and at least one other cuts them by less than 5%.
4. Commit the records on a local branch `chore/demo-data` based on the branch holding this spec. CI cannot pass until `package.json` exists, so the builder starts its first branch from `chore/demo-data` without opening `eval/holdout/`. Include a `data/README.md` describing columns and stating that the data is invented. Do not describe the hidden settings or name the bottleneck.

| Path | Contents | Builder may read |
|---|---|---|
| `data/dev/company.json` | Staffing, working hours, carrier cutoff, calendar | Yes |
| `data/dev/orders.csv` | Orders placed in weeks 1 and 2, with promised ship dates | Yes |
| `data/dev/events.csv` | Messy event log, cut off at the end of week 2 | Yes |
| `eval/holdout/inputs.json` | Weeks 3 and 4 arrivals and promised dates, plus open orders and their step at the cutoff | No, until the freeze |
| `eval/holdout/expected.json` | True handoff time for each scored order, late rate, median cycle time, and the event log for the replay | No, until the freeze |
| `data/README.md` | Schemas, including the holdout schemas | Yes |

The event log contains inconsistent step names, duplicates, missing timestamps, mixed date formats and free-text staff notes. At least 400 orders are placed in each two-week half. Weeks 3 and 4 are scored on orders **placed** in those weeks, followed until handoff even if that falls after week 4. Orders still open at the cutoff fill the queues but are not scored. Holdout arrivals are given to the model, so this tests the process, not a demand forecast.

## Core features

### Process map

- Claude Code drafts the map once from `data/dev/` only. Save the output, prompt, model and date in `data/replay/`. Do not hand-fix it.
- The draft maps raw event names to the five steps and cites record ids as evidence.
- Plain code checks that every cited record exists and says what is claimed, all five steps are present, and no event name maps to two steps. Failed items are flagged to the viewer.
- The viewer can move an event name to another step. The prediction stays locked until they confirm. A changed map is refitted in the browser and treated as an edited assumption (see Prediction gate).
- Cleaning is plain code: duplicates, date formats and missing values. The UI shows how many rows were dropped or repaired and why.

### Simulation

- Discrete-event simulation in plain TypeScript, seeded and deterministic. No `Math.random` and no wall clock in the engine.
- It models queues, limited staff, working hours, customer wait, rework and the daily carrier cutoff.
- Parameters are fitted in plain code from `data/dev/` only. Orders still open at the cutoff are treated as incomplete, not dropped.
- Tuning uses a backtest inside `data/dev/`: fit on week 1, predict week 2.
- 1,000 runs per scenario. Baseline and what-if use the same random numbers for each run, so differences come from the automation.

### Prediction gate

- The gate compares weeks 3 and 4 with the prediction, using the pass marks below.
- It fails closed. Missing score, mismatched hash or any missed mark means no what-if result is computed or displayed. The page shows which mark missed and by how much.
- The gate belongs to the frozen fit only and is never rerun in the browser, so a viewer cannot nudge values until it passes. If it passed, editing a fitted value or the map updates the what-if under a visible label: "Your assumptions, not checked against weeks 3 and 4". If it missed, nothing a viewer edits unlocks results.

### What-if and replay

- Two lanes of order tickets: "As it happened", from the records, and "With [automation] (estimate)", from the run whose late count is the median.
- Controls: play, pause, step a day, scrub, and pick an automation.
- Results show the median and 90% range for late orders, late rate, median cycle time and staff hours. They are compared with the **simulated** baseline, not with the records. The label says so.
- Cost view: setup, monthly cost, staff hours changed, value of late orders avoided, and net for the month, with ranges and failures included.
- If the range for late orders avoided includes zero, the page says "No clear effect".
- Every assumption is visible and editable, with its source (records, automation default or cost default) and a reset.
- "Results are estimates" is always visible beside results.

## Score and pass marks

Fixed. They do not change after the spec is approved. Predictions are medians over 1,000 runs, and ranges are the 5th to 95th percentiles.

| # | Mark | Late rate | Median cycle time |
|---|---|---|---|
| 1, 2 | Error | Within 5 percentage points | Within 10% of actual |
| 3, 4 | Actual inside the 90% range | Yes | Yes |
| 5, 6 | Width of the 90% range | 15 points or less | 30% of predicted median or less |

Even a perfect model can miss: each 90% range misses about 1 time in 10 by design. A miss is reported, not retried until it passes.

### One look at the holdout

1. **Before the freeze,** `npm run score` runs the development backtest and prints `HOLDOUT NOT SCORED`. It must not open `eval/holdout/`. It exits 0 if the backtest runs to completion; that is not a pass.
2. **Freeze:** commit `eval/freeze.json` with hashes of the engine, fitting, cleaning and scoring code, the draft map, the fitted values, the pass marks and the seed.
3. **After the freeze,** `npm run score` verifies the hashes, scores the holdout, prints all six marks, writes `eval/score.json`, and exits nonzero on any hash mismatch or miss.
4. After the first holdout score, the frozen files do not change to improve it. A fix for a genuine bug is logged in `docs/DECISIONS.md`, and `docs/REPORT.md` shows both scores with the first one as the headline.
5. **On a miss,** leave the release pull request open, write the report and stop. The owner decides. Work merged earlier stays merged, with what-ifs locked.

CI can read the holdout, so this control relies on the rules, the hashes and review of the git history.

## Tech stack

| Part | Choice |
|---|---|
| App | Next.js 16 App Router with `output: 'export'`, React 19, TypeScript strict |
| UI | Tailwind CSS 4, shadcn/ui components restyled to the visual style below |
| Simulation | Plain TypeScript with no runtime dependencies, run in a Web Worker |
| Validation | Zod, for data files and viewer input |
| Tests | Vitest, fast-check, Playwright |
| Runtime | Node 24 in CI and `engines`. No APIs newer than Node 24 |
| Host | Vercel, static output only. See Open Questions |

No server actions, API routes, middleware or rewrites. No AI calls, analytics, cookies, login or contact form. Pin exact versions in the lockfile. If the newest TypeScript or ESLint does not work with Next.js 16, use the newest version that does and log it.

## Commands

```
Install:   npm ci
Dev:       npm run dev          # next dev -p 4102
Preview:   npm run preview      # serves out/ on 4102
Lint:      npm run lint         # eslint . --max-warnings 0
Types:     npm run typecheck    # tsc --noEmit
Unit:      npm test             # vitest run
Build:     npm run build        # next build, writes out/
Verify:    npm run verify       # lint, typecheck, test, build
Score:     npm run score        # see "One look at the holdout"
Fit:       npm run fit          # fits from data/dev only
Freeze:    npm run freeze       # writes eval/freeze.json
E2E:       npm run e2e          # playwright test, run locally against out/
```

The first pull request adds `package.json`, `package-lock.json`, `verify` and `score`, and carries the spec and data commits.

## Project structure

```
src/app/            Pages, layout, theme tokens
src/components/     UI, with components/ui for shadcn
src/engine/         Simulation, random numbers, automations. No React or I/O
src/model/          Cleaning, map checks, fitting, metrics, gate. No React
src/worker/         Web Worker entry and message types
scripts/            fit, score, freeze
data/dev/           Weeks 1 and 2
data/replay/        Saved AI process-map draft
eval/               holdout/, freeze.json, score.json
tests/              Unit and property tests
tests/fixtures/     Small hand-checked cases, not the holdout
e2e/                Playwright tests
docs/               Spec, decisions, report
```

## Code style

Pure functions, named exports, units in names, and no comments unless the logic is not obvious. `engine` and `model` never import from `app` or `components`.

```ts
export type LateSummary = { lateCount: number; lateRate: number };

export function summarizeLate(orders: readonly CompletedOrder[]): LateSummary {
  if (orders.length === 0) throw new Error("summarizeLate needs at least one order");
  const lateCount = orders.filter((o) => o.handoffAtMin > o.promisedByMin).length;
  return { lateCount, lateRate: lateCount / orders.length };
}
```

## Visual style: dispatch board

- Warm off-white like shipping paper, ink-dark text, and one signal color used only for late orders.
- Order tickets look like small paper dockets. Two lanes stacked vertically, one above the other, share a day clock.
- Late is also marked with a word or shape, never color alone.
- A condensed heading face and tabular numbers, using fonts licensed for publishing and served from the site.
- Not default shadcn: no gray cards, purple gradients or rounded pills everywhere.
- Light theme only in V1.

```
DAY 12   [ < ] [ play ] [ > ]

AS IT HAPPENED
Pay > Stock > [PROOF ####] > Pack > Out
Late: __
------------------------------------
WITH PROOF REMINDERS (estimate)
Pay > Stock > [PROOF #] > Pack > Out
Late: __ to __
```

## Testing strategy

| Level | Covers |
|---|---|
| Unit | Cleaning rules, date parsing, map checks, metrics, percentiles, costs, each pass mark just inside and just outside its limit |
| Engine | Hand-computed schedules, staff limits, working hours, weekends, carrier cutoff, rework, failure rates |
| Property | Orders are neither lost nor duplicated, no step starts before the previous one ends, staff capacity is never exceeded, same seed gives the same result |
| Mechanism | A small fixture where speeding up a step with spare capacity leaves late orders within 5%, and speeding up the overloaded step cuts them by at least 30% |
| Gate | Missing score, bad hash and each missed mark all lock the what-ifs |
| E2E | Full viewer flow, locked state, edits and reset, keyboard use, 390 px and 1440 px widths, no console errors, no outside requests |

Every `engine` and `model` file has tests, with at least 90% line coverage for both folders. Tests are written before the code they cover. Tests never read `eval/holdout/`. E2E checks the gate with fixtures, so it does not depend on the real score.

## Boundaries

**Always**
- Follow `F:/dev/showcase/AGENTS.md`.
- Run `npm run verify` and `npm run score` before merging, and have a fresh reviewer check it.
- Label invented data, replays and estimates.
- Compute every displayed number in plain code.

**Ask first** (in an unattended run: do not do it, log it and continue)
- Any runtime dependency not listed here.
- A change to this spec, the data files or the hosting choice.

**Never**
- Read or search for the generator, or open `eval/holdout/` before the freeze.
- Change pass marks, expected answers, automation values or tests to get a pass.
- Deploy, link a Vercel account, or edit `.github/workflows/`.
- Show what-if results while the gate is locked.
- Claim that the demo predicts a real company.

## Success criteria

1. `npm run verify` passes on `main`, with the coverage and test levels above.
2. After the freeze, `npm run score` meets all six marks, and `docs/REPORT.md` has the command, date and output.
3. The saved process map came from a real Claude Code run, with prompt, model and date, and passes its code checks or shows what failed.
4. Until the viewer confirms the map and the gate passes, no what-if number appears in the page or is requested from the worker.
5. With the starting values, at least one automation cuts median late orders by 30% or more, and at least one other by less than 5%. If the fitted model does not show this, report it as a miss and tune nothing.
6. Every assumption listed in the UI can be edited and reset, and results update.
7. On the owner's PC in Chrome, 1,000 runs of one scenario take 3 seconds or less and the page stays responsive.
8. Once the page has loaded, every feature works with the network disconnected, and no request leaves the site's origin. No service worker is needed.
9. It is usable by keyboard and at 390 px. axe reports no serious or critical issues, and reduced-motion is respected.
10. `docs/REPORT.md` covers scores, misses, limits and blocked items.
11. README and CHANGELOG match what was built.

A public deployment is not a success criterion. It is an owner step.

## Owner steps

| When | Step |
|---|---|
| Before the build | Approve this spec |
| Before the build | Start the data author session, then check that only the listed data files were committed |
| After the build | Decide on hosting, then deploy `out/`. If using Vercel, also check its setting for training on your content |

## Out of scope (deferred)

- A second process, company, or uploaded records: V1 proves one case.
- More than one automation at a time: interactions need their own validation.
- Demand forecasting: V1 tests the process only.
- AI in the browser: needs paid calls.
- Dark theme, saved scenarios, sharing and PDF export: not needed for the demo.
- Mobile-first replay: usable on a phone, but designed for a laptop.

## Open questions

1. **Vercel terms (not settled).** You chose Vercel. Its Hobby plan is limited to "personal or non-commercial use", and its fair-use page defines commercial use by financial gain. I found no ruling on a portfolio meant to win clients. One community answer, not an official ruling, treated a static site promoting paid services as commercial. The brief requires a host whose terms allow portfolio use, and Pro costs money. The build does not depend on this: it makes a static `out/` folder that can be hosted elsewhere. Ask Vercel, or use GitHub Pages, whose terms describe it as a showcase for projects but bar running an online business and mainly promotional content.
