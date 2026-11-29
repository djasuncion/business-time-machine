# Plan: Business Time Machine V1

Source: `docs/SPEC.md`. No approval step (shared rules). Each task is one branch and one pull request with `npm run verify` green, `npm run score` run, and a fresh reviewer for code.

## Order and why

```
scaffold -> engine -> cleaning + map checks -> fit + backtest -> score + freeze code
   data branch (data author) ------^                                  |
   AI map draft (dev data only) ---^                                  v
            UI shell, worker, gate (built against fixtures) -> freeze -> holdout score -> report
```

Engine and cleaning code do not need the data to start. UI and gate use fixtures, so nothing waits on the score.

## Risks

| Risk | Handling |
|---|---|
| Builder sees the holdout | Sparse checkout excludes `eval/holdout/` until the freeze; never grep or cat it |
| Data author cannot meet its checks | It stops and says so. UI, engine and gate continue on fixtures; send one flag |
| Holdout miss | Report it, leave the release pull request open, tune nothing |
| Queue model too slow for 1,000 runs in 3 s | Measure in the engine task, use typed arrays |
| Fit confuses waiting with working time | Fit work time and queue together by simulation, judged by the week 1 to week 2 backtest only |
| Fit too tight or too wide for the range caps | Decide everything about spread on the dev backtest before the freeze |
| TypeScript 7 or ESLint 10 breaks Next.js 16 | Fall back one major and log it |

## Checkpoints

1. After scaffold: CI green on the first pull request.
2. After fit: backtest printed, holdout still unopened.
3. Before freeze: UI finished, reviewer clean. Nothing after this may change frozen files.
4. After score: report written from command output.
