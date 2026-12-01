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

`npm run fetch:current` downloads regular-season skater and goalie data for
the season set in `src/data/currentSeason.js` and replaces that season in
both bundled datasets. Run it manually when you want to update the stats.
`npm run fetch` rebuilds all seasons configured in
`src/data/playerData/skaterScript.js` and regenerates the missing-field
reports.

The refresh script:

- fetches paginated summary, biography, and realtime data;
- retries transient failures;
- merges and validates each season;
- refuses to replace tracked datasets after incomplete or invalid responses;
- replaces each output file atomically.

The command uses the network and replaces large tracked JSON files. Review
record counts, validation output, and the complete data diff before committing
a refresh. To publish an update, commit and push the refreshed datasets,
then run `npm run deploy` to build and publish the snapshot to the
`gh-pages` branch.
