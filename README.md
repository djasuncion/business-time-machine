# Business Time Machine

Replays a month of orders at an invented online store, with and without an automation, side by side.

**Demo data: invented company.** Results are estimates. Invented data shows that the engine works, not that it can predict a real company. Scores, misses and limits are in [docs/REPORT.md](docs/REPORT.md).

This is personal practice in using AI and building apps. It is non-commercial and not for sale, and it may be used in a YouTube video.

## Problem

Owners pay for automations without knowing whether they fix the real bottleneck.

## Solution

1. A saved Claude Code run drafts the process map from a messy event log. Plain code checks its evidence, and a person confirms it.
2. A simulator written in plain code learns from weeks 1 and 2 and predicts weeks 3 and 4, which were hidden while it was built.
3. What-if results appear only if the prediction meets six marks fixed before the build.
4. You pick one of three automations, replay both months day by day, and see ranges for late orders, cycle time, staff hours and cost. You can edit every assumption.

Everything runs in the browser. There are no AI calls, accounts or outside requests.

## Run it

Needs Node 24 or newer.

| Command | What it does |
|---|---|
| `npm ci` | Install |
| `npm run dev` | Development server on port 4102 |
| `npm run build` | Static site in `out/` |
| `npm run preview` | Serve `out/` on port 4102 |
| `npm run verify` | Lint, type check, unit and property tests with coverage, build |
| `npm run score` | Development backtest, then the holdout score once the model is frozen |
| `npm run fit` | Fit the model from `data/dev/` |
| `npm run freeze` | Hash everything that decides the score |
| `npm run e2e` | Browser tests with Playwright. Needs Google Chrome and ports 4102 and 4202 |

## Tech stack

| Part | Choice |
|---|---|
| App | Next.js 16 static export, React 19, TypeScript |
| Styling | Tailwind CSS 4, native form controls |
| Simulation | Plain TypeScript, run in Web Workers |
| Validation | Zod |
| Tests | Vitest, fast-check, Playwright, axe |

## Layout

| Path | Contents |
|---|---|
| `src/engine/` | Simulation, working calendar, random numbers, automations |
| `src/model/` | Log cleaning, map checks, fitting, prediction, pass marks |
| `src/site/`, `src/components/`, `src/worker/` | The page and its workers |
| `data/dev/` | Invented records for weeks 1 and 2 |
| `data/replay/` | The saved AI draft with its prompt, model and date |
| `eval/` | Hidden weeks 3 and 4, the freeze and the score |

## Versioning policy

[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors

Follow [AGENTS.md](AGENTS.md). Scope and limits are in [docs/BRIEF.md](docs/BRIEF.md) and [docs/SPEC.md](docs/SPEC.md).

- Primary goal: turning on one automation changes almost nothing, and turning on the right one cuts the late orders. The invented data was designed to contain this contrast; the app and model are never tuned for it.
- `src/engine/` and `src/model/` have no UI code, randomness, clock or file access.
- After the freeze, nothing listed in `eval/freeze.json` changes.
- Do not read `eval/holdout/` while working on the model.
