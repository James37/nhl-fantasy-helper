# Ranking System

## Purpose and maintenance contract

The ranking system compares NHL players using configurable category weights, season weights, scoring eligibility, and position weights. Rankings are intended to be transparent and reproducible from the checked-in player data and active settings.

This document describes the current behavioral contract without copying season-specific defaults that will become stale. The authoritative sources are:

- `src/util/rankingPipeline.js` for calculation order and formulas;
- `src/data/defaultWeights.json`, `defaultSeasonWeights.json`, `defaultPositionMultipliers.json`, and `defaultRankingEligibility.json` for current defaults;
- `src/data/statsPerGameAttributes.json` and `sumSeasonsAttributes.json` for transformed fields;
- the ranking tests listed below for executable examples.

If an intentional code change alters this contract, update this document and the relevant tests in the same diff. If code, tests, and this document disagree, stop and reconcile them rather than preserving either behavior by assumption.

## Architecture

- `PlayerTableContext.jsx` loads the checked-in skater and goalie JSON and owns ranking settings, view options, pagination, and selected player IDs.
- `rankingPipeline.js` owns the pure domain pipeline: season selection, aggregation, rate conversion, eligibility, scoring, role calibration, percentiles, filtering, and sorting.
- `PlayerTable.jsx` memoizes the ranking result, then applies view filters, sorting, and pagination. Rendering must not calculate or mutate rankings.
- `ZScoreFilter.jsx` edits settings as a draft. Apply validates and commits the draft; Cancel or closing discards it on the next open; Reset restores default values in the draft and still requires Apply.
- `skaterScript.js` fetches and validates NHL data. It is a data-ingestion boundary, not part of runtime scoring.

## What may change a score

| Changes the scoring pool or score | Must not change an existing score |
| --- | --- |
| Selected season | Position view filter |
| Single-season versus summed mode | Current-team view filter |
| Totals versus per-game mode | Age view filter |
| Category or season weights | Name search |
| Scoring-eligibility thresholds | Display minimum-games filter |
| Position weights | Compare-selected filter |
| Player dataset | Sorting or pagination |

View filters are intentionally applied after ranking. Filtering the table to one team or position must not recompute that subset's z-scores or percentiles.

## Pipeline order and formulas

`rankPlayers` performs these stages in order.

### 1. Select seasons

In single-season mode, `selectedSeason` determines the scoring pool. A blank season includes all player-season records without combining them, so the same player may have multiple separately ranked rows.

In summed mode, all supplied season records are aggregated by canonical `playerId`; `selectedSeason` is ignored by design.

### 2. Aggregate summed seasons

Records are sorted by `seasonId`, grouped by `playerId`, and assigned metadata from the latest record. The displayed season range is derived deterministically from the earliest start year and latest end year.

For an additive statistic `x` in season `s` with configured season weight `w_s`:

```text
weighted_x = sum(w_s * x_s)
weighted_games = sum(w_s * games_s)
actual_games = sum(games_s)
```

The table keeps `gamesPlayed = actual_games` so sample size remains literal. Scoring and displayed additive statistics use their weighted values. Unweighted aggregates remain available on the internal `rawStats` object.

Skater points per game is exposure-weighted:

```text
points_per_game = weighted_points / weighted_games
```

Goalie rate statistics are rebuilt from weighted exposures rather than averaging season rates:

```text
save_percentage = weighted_saves / weighted_shots_against
GAA = weighted_goals_against * 3600 / weighted_time_on_ice
```

The current team comes from the latest record. If no current-team value exists, the display falls back to a sorted, de-duplicated union of season teams. The team filter always means current team, including while viewing historical seasons.

### 3. Convert to per-game values

Only fields listed in `statsPerGameAttributes.json` are divided. Single-season rates use actual games; summed-season rates use weighted games. Points per game is calculated once from points and the applicable games divisor.

Goalie save percentage and GAA are already rate statistics and are not divided again. In per-game mode, the table hides the redundant source P/GP field; the active mode toggle provides the context for the remaining standard stat headers.

### 4. Determine scoring eligibility

Eligibility is role-specific and uses actual `gamesPlayed`, after aggregation in summed mode. A summed player must also have positive weighted-game exposure.

Ineligible players remain available to view and compare but receive:

```text
isRanked = false
zScore = null
percentile = null
```

The table's minimum-games filter is separate: it only hides rows and never changes scoring eligibility or the scoring pool.

### 5. Build role-specific category distributions

Skaters and goalies are evaluated separately. A category is active when its configured weight is finite and nonzero. Category means and population standard deviations use finite values from eligible players of that role.

For player value `x`, category mean `mu`, and population standard deviation `sigma`:

```text
category_z = (x - mu) / sigma
```

GAA is lower-is-better, so its contribution is multiplied by `-1`. Every other category uses direction `+1`. A negative configured weight reverses the corresponding preference.

A missing/non-finite player value contributes zero, which is neutral relative to the category mean, but its active weight remains in the denominator. A zero-variance category also contributes zero. A player missing every active category is unranked.

### 6. Calculate the normalized composite

For active categories `c`, configured weights `w_c`, directions `d_c`, and category z-scores `z_c`:

```text
raw_composite = sum(z_c * w_c * d_c) / sum(abs(w_c))
```

Using the full absolute-weight denominator prevents missing categories from amplifying the categories a player does have. Scaling every weight in a role by the same factor does not change its composite. Categories may overlap statistically—for example, goals, assists, and points can all be active—and that is an explicit user weighting choice rather than something the pipeline de-duplicates.

If every category weight for a role is zero, that role is unranked. Settings may disable one entire role, but at least one nonzero category weight must exist across the complete configuration.

### 7. Calibrate roles

Raw composites are re-standardized within each role so skater and goalie score spreads can enter a combined ranking:

```text
role_z = (raw_composite - role_composite_mean) / role_composite_population_sd
```

If a role has no composite variance, its ranked players receive `role_z = 0`.

This is statistical scale calibration, not a claim that a goalie and skater with the same score have equal roster value.

### 8. Apply position weights

The final displayed score is:

```text
zScore = role_z * position_multiplier
```

An absent position key defaults to `1`. Position weight is the user-facing name; internally it is implemented as a score multiplier. It magnifies both positive and negative scores around zero, so it is not a true positional-scarcity or replacement-value adjustment.

### 9. Calculate combined percentiles

Percentiles use all ranked skaters and goalies after role calibration and position multiplication. Scores are sorted ascending. For tied scores, the percentile uses the midpoint of their zero-based positions:

```text
percentile = midpoint_index * 100 / (ranked_player_count - 1)
```

A single ranked player receives the 50th percentile. Exact ties receive the same percentile. Unranked players have no percentile and sort after finite values in either sort direction.

### 10. Apply view operations

After scores and percentiles are fixed, the UI applies position, current team, actual minimum games, age, search, and selected-only filters. It then sorts and paginates. Comparison selections are canonical player IDs, not player-season arithmetic keys, so selections survive season and aggregation changes without collisions.

## Settings validation

Before settings are applied:

- category weights must be finite; negative values are allowed;
- at least one category weight across both roles must be nonzero;
- season weights must be finite and nonnegative, with at least one above zero;
- position weights must be finite and nonnegative;
- role eligibility thresholds must be nonnegative integers.

A season absent from the season-weight configuration currently falls back to weight `1`. Therefore every added season should also be added explicitly to the season-weight defaults and UI.

## Display invariants

- Summed-season scoring columns display the weighted inputs used by ranking. The active Sum Seasons control provides that context rather than repeating `(weighted)` in every header.
- Summed `GP` remains the actual unweighted games total.
- The eligible-pool mean row is computed from ranked players before view filters. Each numeric cell is the mean of the values displayed for that field; z-score and percentile are calculated rather than hardcoded.
- Birth dates in `YYYY-MM-DD` format are calendar dates. Age calculation must not parse them as UTC instants.
- Rows use stable player/season keys. Comparison identity uses only `playerId`.
- Empty result sets display page `0 / 0`, disable navigation, and cannot accept invalid page sizes.

## Data expectations

Ranking assumes each record has a stable numeric `playerId`, numeric `seasonId`, `positionCode` (`G` denotes a goalie), games played, role-appropriate statistics, and metadata used by filters. Missing category values are supported as described above; malformed identity or exposure fields should be rejected during ingestion rather than repaired during ranking.

The checked-in JSON is bundled with the app. `npm run fetch:current` replaces only the configured current season in both role datasets. `npm run fetch` rebuilds the full set of configured seasons. Both commands validate every requested page and season before writing, retry transient failures, and use temporary-file replacement for each output. A new deployment publishes the new snapshot.

## Tests and change protocol

The required executable coverage is:

- `src/util/rankingPipeline.test.js`: formulas, weight behavior, GAA direction, missing values, eligibility, aggregation, goalie exposures, filtering invariance, comparison identity, ties, and validation;
- `src/util/rankingPipeline.integration.test.js`: checked-in skater/goalie data across the single/summed and totals/per-game matrix;
- `src/App.test.jsx`: table-level per-game presentation and comparison persistence;
- `src/components/Filters/ZScoreFilter.test.jsx`: modal validation and draft cancellation;
- `src/components/Pagination.test.jsx`: empty pagination behavior;
- `src/util/utilFunctions.test.jsx`: calendar-date age handling;
- `src/data/playerData/skaterScript.test.js`: partial fetch failure, ingestion validation, and atomic-write preservation.

For any ranking behavior change:

1. Update or add a focused contract test before or with the implementation.
2. Run `npm run test`, `npm run lint`, and `npm run build`.
3. Verify that view-only controls do not change an existing player's score or percentile.
4. Review both roles and all four single/summed by totals/per-game modes.
5. Update this document if the intended contract changed.

## Known limitations

- Rankings are relative to the selected data, mode, eligibility, and settings. Scores and percentiles are not stable projections across seasons or data refreshes.
- Role calibration and position weights do not model fantasy roster value, category scarcity, replacement value, league settings, or positional demand.
- Minimum-game thresholds reduce tiny-sample leaders but there is no Bayesian shrinkage, regression, or uncertainty estimate.
- Summed-season values are weighted historical inputs, not literal career totals. Season weights express relative emphasis only.
- The current-team filter intentionally applies today's team semantics to historical rows.
- In non-summed mode with no season selected, player-season records are ranked independently in one multi-season pool.
- The browser uses checked-in NHL data. There is no live Yahoo league, roster, scoring-settings, authentication, or private-data integration.
