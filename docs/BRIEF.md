# Business Time Machine: brief

Input for `/spec`. Demand and competitors have not been researched.

## Wow moment
Turning on one automation changes almost nothing. Turning on the right one cuts the late orders.

## V1
- One invented online store, one process, 5 steps, 3 automations.
- AI drafts the process map from messy records; a person confirms it.
- Tune on weeks 1 to 2, predict weeks 3 to 4. If the error limit set in the spec is missed, show no what-if results.
- Show ranges from many runs, every assumption editable, and automation cost and failure included.
- Runs fully in the browser with no AI calls.

## Score
Prediction error on weeks 3 to 4 against a limit fixed in the spec, plus simulation unit tests.

## Limits
- Results are estimates.
- Invented data proves the engine works, not that it predicts a real company.

## Cost
$0 beyond the existing Claude plan and PC. Nothing runs unless it is started.

## Finished means
Working demo, a report (`docs/REPORT.md`) with scores and misses.

## To decide in the spec
- Tech stack, and where the public demo is hosted (check that the host's terms allow this personal, non-commercial use)
- Pass marks for the score
- Who creates `eval/holdout/`, so the builder does not tune on it
- Visual style
