# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
- 2026-11-29: owner approved the V1 spec, including its invented values, range caps and the rule that a miss stops the release. Public hosting stays open because Vercel's terms for a client-winning portfolio are not settled; the build does not depend on it.
- 2026-11-29: the data author is a fresh subagent instead of a separate terminal session, because the owner asked the spec session to run it. It inherits no conversation and reports only file names and pass/fail; the spec session does not open its transcript, generator or the holdout. The build runs in a new session.
- 2026-11-29: build runs in the spec session, replacing "the build runs in a new session" above. The shared rules now settle this for every project. The builder still does not open the generator, the data author's transcript or `eval/holdout/`; a git sparse checkout keeps the holdout out of the builder's working folder until the freeze.
- 2026-11-29: the already running data author is kept although it also writes `data/dev/`. The shared rules say to use one that is running. A second fresh subagent checks its files against the spec and reports pass or fail only.
- 2026-11-29: hosting is Vercel, connected by the owner after the build, as settled in the shared rules. The terms question goes to `docs/REPORT.md`.
- 2026-11-29: TypeScript 6.0 and ESLint 9 instead of 7 and 10. typescript-eslint supports TypeScript below 6.1, and eslint-config-next is not verified on ESLint 10.
- 2026-11-29: the first pull request carries the spec, plan and scaffold; the data arrives in its own pull request. The data author is still running and CI needs `package.json` first.
