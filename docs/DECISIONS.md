# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
- 2026-11-29: owner approved the V1 spec, including its invented values, range caps and the rule that a miss stops the release. Public hosting stays open because Vercel's terms for a client-winning portfolio are not settled; the build does not depend on it.
- 2026-11-29: the data author is a fresh subagent instead of a separate terminal session, because the owner asked the spec session to run it. It inherits no conversation and reports only file names and pass/fail; the spec session does not open its transcript, generator or the holdout. The build runs in a new session.
- 2026-11-29: build runs in the spec session, replacing "the build runs in a new session" above. The shared rules now settle this for every project. The builder still does not open the generator, the data author's transcript or `eval/holdout/`; a git sparse checkout keeps the holdout out of the builder's working folder until the freeze.
- 2026-11-29: the already running data author is kept although it also writes `data/dev/`. The shared rules say to use one that is running. A second fresh subagent checks its files against the spec and reports pass or fail only.
- 2026-11-29: hosting is Vercel, connected by the owner after the build, as settled in the shared rules. The terms question goes to `docs/REPORT.md`.
- 2026-11-29: TypeScript 6.0 and ESLint 9 instead of 7 and 10. typescript-eslint supports TypeScript below 6.1, and eslint-config-next is not verified on ESLint 10.
- 2026-11-29: the first pull request carries the spec, plan and scaffold; the data arrives in its own pull request. The data author is still running and CI needs `package.json` first.
- 2026-11-29: no shadcn/ui installation. Its installer is blocked by this machine's npm script policy, and it adds dependencies the spec does not list. The few controls needed are native elements styled in `src/components/ui`, so the visual style and keyboard behavior stay under our control.
- 2026-11-29: each simulated run draws the fitted means and the changes rate within their sampling error, so ranges include not knowing them exactly. Chosen before any holdout score.
- 2026-11-29: the week 1 to week 2 backtest counts only orders promised before the end of week 2, and treats anything not collected by then as unseen on both sides. Orders promised later cannot be judged inside the dev data.
- 2026-11-29: orders open at the cutoff are queued at their last logged step, work in progress first. A customer wait already running continues from the time already spent.
- 2026-11-29: log rows with no time are used for order of events but not for durations. In the replay they take the time of the row logged before them.
- 2026-11-29: the what-if simulates the whole month from an empty shop, as the real month began, using the four weeks of arrivals.
- 2026-11-29: before the freeze and before any holdout score, a reviewer found the scorer would stop if `expected.json` held rounded totals, which `data/README.md` does not rule out. Scoring already used per-order times. The sanity check now needs exact order and late counts, and allows 0.005 on the late rate and 0.5 hours on the median. No pass mark changed, and the file was not opened.
- 2026-11-29: also before the freeze, an untimed log row counts as a duplicate only of the latest row logged for its order, so two proof rounds are not merged.
- 2026-11-29: the reviewer disclosed that its first scratch clone had `eval/holdout/` checked out by mistake. It says it never opened, listed or read the files, and it deleted the clone.
- 2026-11-29: `package-lock.json` is not part of the freeze hash, and there is no `tests/fixtures/` folder; small hand-checked cases live inside the tests.
- 2026-11-29: the engine, model and UI go in one pull request from `feat/ui`, not one per task. Review fixes span both, and squash-merging stacked branches would hide what was reviewed.
- 2026-11-29: the data went into the same pull request as the model and page (#2), replacing the plan for a separate data pull request.
