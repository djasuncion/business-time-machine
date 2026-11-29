# Business Time Machine

Replays a month of orders with and without automation, side by side.

**Status:** V1 in progress.

## Problem
Owners pay for automations without knowing whether they fix the real bottleneck.

## Solution
Simulate the process in plain code, prove it matches the past, then show the estimated effect of each automation.

## Tech stack

| Part | Choice |
|---|---|
| App | Next.js 16 static export, React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Simulation | Plain TypeScript in a Web Worker |
| Tests | Vitest, fast-check, Playwright |

## Versioning policy
[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors
Follow [AGENTS.md](AGENTS.md). Scope and architecture limits are in [docs/BRIEF.md](docs/BRIEF.md). Primary goal: Turning on one automation changes almost nothing. Turning on the right one cuts the late orders.
