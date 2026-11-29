# Tasks

- [x] 1 Scaffold: Next static export, TypeScript, ESLint, Vitest, verify and score scripts, dev port 4102. Accept: `npm run verify` and `npm run score` exit 0, score prints HOLDOUT NOT SCORED. Carries spec and plan
- [x] 2 Engine: seeded random numbers, working calendar, queues, customer wait, carrier cutoff, automations with failure. Accept: unit, property and mechanism tests; 1,000 runs of about 1,000 orders in 3 s or less
- [x] 3 Data check: fresh subagent checks data files against the spec, pass or fail only
- [x] 4 Cleaning: parse dates, duplicates, missing values, with counts and reasons. Accept: unit tests on fixtures and dev data
- [x] 5 AI map draft: one real Claude Code run on `data/dev/`, saved with prompt, model and date; code validators. Accept: validator report in the UI data
- [x] 6 Fit and backtest: fit week 1, predict week 2; then fit weeks 1 and 2. Accept: `npm run fit` and backtest output, no holdout access
- [x] 7 Score and freeze scripts, with gate. Accept: tests for each mark just inside and outside, bad hash, missing score, all on fixtures
- [ ] 8 Worker and UI data flow: confirm map, prediction view, locked state
- [ ] 9 Replay and what-if: two lanes, controls, results, costs, assumptions editable and reset
- [ ] 10 Dispatch board style, accessibility, 390 px and 1440 px, reduced motion
- [ ] 11 E2E with Playwright, axe, offline and outside-request checks, speed measured in Chrome
- [ ] 12 Fresh review of the whole project; fix findings before the freeze
- [ ] 13 Freeze, holdout score, `docs/REPORT.md`, README, CHANGELOG, handoff

## Where it stands (2026-11-29, paused on the usage limit)

- Merged: task 1 only (PR #1).
- Tasks 2 to 7 are committed locally on `feat/model`, not pushed or reviewed.
- Tasks 8 to 11 are on `feat/ui` (stacked on `feat/model`): 11 browser tests passed. Screenshots not yet looked at; no unit tests for `src/site`.
- Not frozen. The holdout has not been opened by the builder.
- Next: view screenshots, review (one Sonnet subagent), open pull requests (merge `origin/main` first, since PR #1 was squashed), freeze, score, report, README, CHANGELOG.
