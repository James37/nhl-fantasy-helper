import { mean, standardDeviation } from "simple-statistics";
import statsPerGameAttributes from "../data/statsPerGameAttributes.json";
import sumSeasonsAttributes from "../data/sumSeasonsAttributes.json";
import { calculateAge, getCombinedSeasonId } from "./utilFunctions.jsx";

const SKATER = "skater";
const GOALIE = "goalie";

// Goalies and skaters have different category sets and distributions. Treat
// every non-goalie position as a skater throughout the pipeline.
export const getPlayerRole = (player) =>
  player.positionCode === "G" ? GOALIE : SKATER;

// Zero weights disable a category. Negative weights are valid and express that
// a lower value is preferred (in addition to GAA's built-in reverse direction).
const getActiveWeights = (weights = {}) =>
  Object.entries(weights)
    .map(([stat, value]) => [stat, Number(value)])
    .filter(([, value]) => Number.isFinite(value) && value !== 0);

const getMeanAndStandardDeviation = (values) => {
  const finiteValues = values.filter(Number.isFinite);

  if (!finiteValues.length) {
    return { mean: null, standardDeviation: null };
  }

  return {
    mean: mean(finiteValues),
    standardDeviation: standardDeviation(finiteValues),
  };
};

const getSeasonTeamSummary = (records) => {
  const teams = records.flatMap((record) =>
    typeof record.teamAbbrevs === "string"
      ? record.teamAbbrevs.split(",")
      : []
  );

  return [...new Set(teams)].sort().join(",");
};

export const aggregatePlayers = (players, seasonWeights) => {
  // Comparison and aggregation are player-centric. Never create identifiers by
  // adding player and season IDs because distinct pairs can produce collisions.
  const recordsByPlayer = new Map();

  players.forEach((player) => {
    const records = recordsByPlayer.get(player.playerId) ?? [];
    records.push(player);
    recordsByPlayer.set(player.playerId, records);
  });

  const summedAttributes = new Set([
    ...sumSeasonsAttributes.skater,
    ...sumSeasonsAttributes.goalie,
  ]);

  return [...recordsByPlayer.values()].map((unsortedRecords) => {
    const records = [...unsortedRecords].sort(
      (a, b) => a.seasonId - b.seasonId
    );
    const latestRecord = records.at(-1);
    const rawStats = {};
    const weightedStats = {};

    // Keep raw totals for actual exposure while separately building the values
    // that season weighting contributes to scoring and display.
    records.forEach((record) => {
      const seasonWeight = Number(seasonWeights[record.seasonId] ?? 1);

      summedAttributes.forEach((stat) => {
        const value = record[stat];
        if (!Number.isFinite(value)) return;

        rawStats[stat] = (rawStats[stat] ?? 0) + value;
        weightedStats[stat] =
          (weightedStats[stat] ?? 0) + value * seasonWeight;
      });
    });

    const aggregated = {
      ...latestRecord,
      ...rawStats,
      playerId: latestRecord.playerId,
      seasonId: getCombinedSeasonId(records),
      teamAbbrevs:
        latestRecord.currentTeamAbbrev || getSeasonTeamSummary(records),
      rawStats,
      weightedGamesPlayed: weightedStats.gamesPlayed ?? 0,
    };

    if (getPlayerRole(aggregated) === SKATER) {
      sumSeasonsAttributes.skater.forEach((stat) => {
        if (stat !== "gamesPlayed" && Number.isFinite(weightedStats[stat])) {
          aggregated[stat] = weightedStats[stat];
        }
      });

      aggregated.pointsPerGame = aggregated.weightedGamesPlayed
        ? (weightedStats.points ?? 0) / aggregated.weightedGamesPlayed
        : null;
    } else {
      // Goalie rates must be rebuilt from their weighted underlying exposures;
      // averaging season-level GAA or save percentage would be mathematically wrong.
      aggregated.wins = weightedStats.wins ?? null;
      aggregated.goalsAgainstAverage = weightedStats.timeOnIce
        ? ((weightedStats.goalsAgainst ?? 0) * 3600) /
          weightedStats.timeOnIce
        : null;
      aggregated.savePct = weightedStats.shotsAgainst
        ? (weightedStats.saves ?? 0) / weightedStats.shotsAgainst
        : null;
    }

    return aggregated;
  });
};

export const convertPlayersToPerGame = (players, summedSeasons) =>
  players.map((player) => {
    // Summed statistics are weighted, so their rate divisor must use the same
    // weighted games exposure. Single-season rates use actual games.
    const divisor = summedSeasons
      ? player.weightedGamesPlayed
      : player.gamesPlayed;
    const converted = { ...player };

    statsPerGameAttributes.forEach((stat) => {
      if (Number.isFinite(player[stat]) && divisor > 0) {
        converted[stat] = player[stat] / divisor;
      }
    });

    // Always derive P/GP from points once; do not divide a precomputed P/GP.
    converted.pointsPerGame =
      Number.isFinite(player.points) && divisor > 0
        ? player.points / divisor
        : null;

    return converted;
  });

const isEligible = (player, eligibility) => {
  const minimum =
    getPlayerRole(player) === GOALIE
      ? Number(eligibility.goalieMinGames)
      : Number(eligibility.skaterMinGames);

  const hasWeightedExposure =
    player.weightedGamesPlayed === undefined || player.weightedGamesPlayed > 0;

  // Summed players with zero weighted exposure cannot produce meaningful
  // scoring values even if they have actual games in zero-weight seasons.
  return (
    Number.isFinite(player.gamesPlayed) &&
    player.gamesPlayed >= minimum &&
    hasWeightedExposure
  );
};

const calculateDisplayMeans = (players) => {
  const numericKeys = new Set([
    "pointsPerGame",
    ...sumSeasonsAttributes.skater,
    "wins",
    "savePct",
    "goalsAgainstAverage",
    "zScore",
    "percentile",
  ]);

  return Object.fromEntries(
    [...numericKeys].map((key) => [
      key,
      getMeanAndStandardDeviation(players.map((player) => player[key])).mean,
    ])
  );
};

export const rankPlayers = (
  players,
  {
    selectedSeason,
    sumSeasons,
    statsPerGame,
    seasonWeights,
    weights,
    positionMultipliers,
    eligibility,
  }
) => {
  // Summed mode intentionally aggregates every supplied season. Otherwise the
  // selected season defines the scoring cohort (blank means all season rows).
  const seasonPlayers = sumSeasons
    ? players
    : players.filter(
        (player) =>
          !selectedSeason || player.seasonId.toString() === selectedSeason
      );
  const preparedPlayers = sumSeasons
    ? aggregatePlayers(seasonPlayers, seasonWeights)
    : seasonPlayers.map((player) => ({ ...player }));
  const scoringPlayers = statsPerGame
    ? convertPlayersToPerGame(preparedPlayers, sumSeasons)
    : preparedPlayers;
  const rankedPlayers = scoringPlayers.map((player) => ({
    ...player,
    isRanked: false,
    rawCompositeScore: null,
    roleZScore: null,
    zScore: null,
    percentile: null,
  }));

  // Category distributions and raw composites are role-specific. This avoids
  // comparing unrelated skater and goalie statistics directly.
  [SKATER, GOALIE].forEach((role) => {
    const roleWeights = getActiveWeights(weights[role]);
    const eligiblePlayers = rankedPlayers.filter(
      (player) => getPlayerRole(player) === role && isEligible(player, eligibility)
    );

    if (!roleWeights.length || !eligiblePlayers.length) return;

    const distributions = Object.fromEntries(
      roleWeights.map(([stat]) => [
        stat,
        getMeanAndStandardDeviation(
          eligiblePlayers.map((player) => player[stat])
        ),
      ])
    );
    const weightTotal = roleWeights.reduce(
      (total, [, weight]) => total + Math.abs(weight),
      0
    );

    eligiblePlayers.forEach((player) => {
      let weightedZScore = 0;
      let validStatCount = 0;

      roleWeights.forEach(([stat, configuredWeight]) => {
        const value = player[stat];
        const statMean = distributions[stat].mean;
        const statStandardDeviation = distributions[stat].standardDeviation;

        // Missing categories contribute a neutral zero. Their configured weight
        // still remains in weightTotal so other categories are not amplified.
        if (!Number.isFinite(value) || !Number.isFinite(statMean)) return;
        validStatCount += 1;

        if (
          !Number.isFinite(statStandardDeviation) ||
          statStandardDeviation === 0
        ) {
          return;
        }

        // Unlike every other current category, a lower GAA is better.
        const direction = stat === "goalsAgainstAverage" ? -1 : 1;
        weightedZScore +=
          ((value - statMean) / statStandardDeviation) *
          configuredWeight *
          direction;
      });

      if (!validStatCount) return;
      player.rawCompositeScore = weightedZScore / weightTotal;
    });

    const compositeDistribution = getMeanAndStandardDeviation(
      eligiblePlayers.map((player) => player.rawCompositeScore)
    );

    eligiblePlayers.forEach((player) => {
      if (!Number.isFinite(player.rawCompositeScore)) return;

      // Re-standardize composite scores inside each role before combining
      // skaters and goalies, whose category counts create different spreads.
      player.roleZScore =
        compositeDistribution.standardDeviation > 0
          ? (player.rawCompositeScore - compositeDistribution.mean) /
            compositeDistribution.standardDeviation
          : 0;

      // This is a score multiplier, not a true scarcity/replacement-value model.
      const multiplier = Number(
        positionMultipliers[player.positionCode] ?? 1
      );
      player.zScore = player.roleZScore * multiplier;
      player.isRanked = true;
    });
  });

  const rankedScores = rankedPlayers
    .filter((player) => player.isRanked && Number.isFinite(player.zScore))
    .sort((a, b) => a.zScore - b.zScore);

  const percentileByScore = new Map();
  // Record the first and last index for each exact score so ties receive the
  // midpoint percentile instead of depending on input order.
  rankedScores.forEach((player, index) => {
    const indices = percentileByScore.get(player.zScore) ?? {
      firstIndex: index,
      lastIndex: index,
    };
    indices.lastIndex = index;
    percentileByScore.set(player.zScore, indices);
  });

  rankedScores.forEach((player) => {
    const { firstIndex, lastIndex } = percentileByScore.get(player.zScore);

    player.percentile =
      rankedScores.length === 1
        ? 50
        : (((firstIndex + lastIndex) / 2) * 100) /
          (rankedScores.length - 1);
  });

  return {
    players: rankedPlayers,
    means: calculateDisplayMeans(
      rankedPlayers.filter((player) => player.isRanked)
    ),
  };
};

const matchesPosition = (player, selectedPosition) =>
  !selectedPosition ||
  (selectedPosition === "S" && player.positionCode !== "G") ||
  (selectedPosition === "F" &&
    player.positionCode !== "G" &&
    player.positionCode !== "D") ||
  selectedPosition === player.positionCode;

export const filterPlayers = (
  players,
  filterOptions,
  selectedPlayerIds,
  today = new Date()
) => {
  // This function runs only after rankPlayers. These controls decide which rows
  // are visible and must never redefine category distributions or percentiles.
  const selectedIds = new Set(selectedPlayerIds);
  const minimumGames = Number(filterOptions.minGamesPlayed) || 0;
  const minimumAge = Number(filterOptions.age.min);
  const maximumAge = Number(filterOptions.age.max);
  const searchTerm = filterOptions.searchTerm.trim().toLowerCase();

  return players.filter((player) => {
    const age = calculateAge(player.birthDate, today);
    const name = player.skaterFullName?.toLowerCase() ?? "";

    return (
      matchesPosition(player, filterOptions.selectedPosition) &&
      (!filterOptions.selectedTeam ||
        player.currentTeamAbbrev === filterOptions.selectedTeam) &&
      player.gamesPlayed >= minimumGames &&
      (!Number.isFinite(minimumAge) || age >= minimumAge) &&
      (!Number.isFinite(maximumAge) || age <= maximumAge) &&
      (!searchTerm || name.includes(searchTerm)) &&
      (!filterOptions.compareSelected || selectedIds.has(player.playerId))
    );
  });
};

export const sortPlayers = (
  players,
  sortColumn,
  sortOrder,
  selectedPlayerIds
) => {
  const selectedIds = new Set(selectedPlayerIds);
  const direction = sortOrder === "asc" ? 1 : -1;

  return [...players].sort((a, b) => {
    if (sortColumn === "compare") {
      return (
        (Number(selectedIds.has(a.playerId)) -
          Number(selectedIds.has(b.playerId))) *
        direction
      );
    }

    const valueA = a[sortColumn];
    const valueB = b[sortColumn];
    const missingA = valueA === undefined || valueA === null;
    const missingB = valueB === undefined || valueB === null;

    // Keep unranked/missing values at the bottom in either sort direction.
    if (missingA && missingB) return 0;
    if (missingA) return 1;
    if (missingB) return -1;

    if (typeof valueA === "number" && typeof valueB === "number") {
      return (valueA - valueB) * direction;
    }

    return String(valueA).localeCompare(String(valueB)) * direction;
  });
};

export const validateRankingSettings = ({
  weights,
  seasonWeights,
  positionMultipliers,
  eligibility,
}) => {
  // Validate the complete modal draft before committing any setting. One role
  // may be disabled with all-zero weights, but not both roles simultaneously.
  const errors = [];
  const categoryWeightValues = [];

  [SKATER, GOALIE].forEach((role) => {
    const values = Object.values(weights[role]).map(Number);
    categoryWeightValues.push(...values);
    if (values.some((value) => !Number.isFinite(value))) {
      errors.push(`${role} category weights must be finite numbers.`);
    }
  });

  if (
    categoryWeightValues.every(
      (value) => !Number.isFinite(value) || value === 0
    )
  ) {
    errors.push("At least one category weight must be non-zero.");
  }

  const seasonValues = Object.values(seasonWeights).map(Number);
  if (
    seasonValues.some((value) => !Number.isFinite(value) || value < 0) ||
    !seasonValues.some((value) => value > 0)
  ) {
    errors.push("Season weights must be non-negative with at least one above zero.");
  }

  if (
    Object.values(positionMultipliers)
      .map(Number)
      .some((value) => !Number.isFinite(value) || value < 0)
  ) {
    errors.push("Position weights must be finite and non-negative.");
  }

  Object.entries(eligibility).forEach(([key, configuredValue]) => {
    const value = Number(configuredValue);
    if (!Number.isInteger(value) || value < 0) {
      errors.push(`${key} must be a non-negative integer.`);
    }
  });

  return errors;
};
