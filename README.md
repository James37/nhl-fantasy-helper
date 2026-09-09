# NHL Fantasy Helper

A React application for ranking and comparing NHL players with configurable
category weights, season weights, position weights, and scoring
eligibility thresholds.

## Development

```sh
npm ci
npm run dev
```

The Vite development server runs on port 3001. Before submitting a change, run:

```sh
npm run test
npm run lint
npm run build
```

## Player data refresh

`npm run fetch` downloads regular-season skater and goalie data from the NHL
Stats API for the seasons configured in
`src/data/playerData/skaterScript.js`.

The refresh script:

- fetches paginated summary, biography, and realtime data;
- retries transient failures;
- merges and validates each season;
- refuses to replace tracked datasets after incomplete or invalid responses;
- writes datasets and missing-field reports atomically.

The command uses the network and replaces large tracked JSON files. Review
record counts, validation output, and the complete data diff before committing
a refresh.
