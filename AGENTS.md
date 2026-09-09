# AGENTS.md

## Project intent

This React/Vite app helps fantasy hockey managers rank and compare NHL players with explainable, customizable scoring and position weights. Yahoo Fantasy integration and a multi-user product are possible future work, not current architecture.

## Required context

- Read `docs/ranking-system.md` before changing ranking, aggregation, filtering, comparison, or weighting behavior. Update that document and its contract tests in the same change when intended behavior changes.
- Inspect relevant code and `git status` before editing. Preserve unrelated user changes and keep patches reviewable.
- Keep domain transformations in pure utilities; do not move ranking math into rendering components.

## Guardrails

- Treat ranking changes as high risk. Verify both roles, totals/per-game, single/summed seasons, missing and zero values, eligibility, and lower-is-better GAA.
- Do not run `npm run fetch` unless the task explicitly requires a data refresh. It uses the network and replaces large tracked JSON files; review validation results, record counts, and the full data diff.
- A new season requires coordinated updates to the fetch script, season filter, season weights, and current-season presentation. Search for the previous season ID; player-data keys are loaded dynamically.
- Keep external integrations behind a service/API boundary. Never expose credentials, OAuth secrets, or league-private data in frontend code, fixtures, logs, or commits.
- Propose backend, persistence, authentication, deployment, and broad dependency changes separately rather than adding them incidentally.

## Validation

```sh
npm ci
npm run test
npm run lint
npm run build
```

Ranking changes require focused unit tests and the checked-in-data mode matrix. The build currently emits Sass legacy-API and large-chunk warnings. Vite outputs `dist/`, while the deploy script still targets `build/`.
