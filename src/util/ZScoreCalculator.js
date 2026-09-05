import { mean, standardDeviation } from "simple-statistics";

export const calculateStatValues = (stats) => {
  const statMeans = {};
  const statStdDevs = {};

  if (!stats.length) {
    return { statMeans, statStdDevs };
  }

  for (const stat in stats[0]) {
    const values = stats
      .map((player) => player[stat])
      .filter((value) => Number.isFinite(value));

    if (values.length) {
      statMeans[stat] = mean(values);
      statStdDevs[stat] = standardDeviation(values);
    }
  }

  return { statMeans, statStdDevs };
};

export const calculateZScore = (
  player,
  statMeans,
  statStdDevs,
  scarcityFactors,
  weights,
  sumSeasons
) => {
  let totalZScore = 0;
  let statCount = 0; // Count the number of valid stats considered

  Object.keys(weights).forEach((stat) => {
    let weight = Number(weights[stat]);
    if (stat === "goalsAgainstAverage") {
      weight = -1 * weight;
    }

    // Only consider stats with a non-zero weight and valid player stat
    if (Number.isFinite(weight) && weight !== 0) {
      const scarcityFactor =
        Number(scarcityFactors[player.positionCode] ?? 1);
      const mean = statMeans[stat];
      const stdDev = statStdDevs[stat];
      const playerStat = player[sumSeasons ? `${stat}Weighted` : stat];

      const adjustedZScore =
        !Number.isFinite(playerStat) ||
        !Number.isFinite(mean) ||
        !Number.isFinite(stdDev) ||
        stdDev === 0
          ? 0
          : ((playerStat - mean) / stdDev) * weight * scarcityFactor;

      if (
        Number.isFinite(playerStat) &&
        Number.isFinite(mean) &&
        Number.isFinite(stdDev)
      ) {
        totalZScore += adjustedZScore;
        statCount++;
      }
    }
  });

  // Return the average Z-score by dividing the total by the number of valid stats
  return statCount > 0 ? totalZScore / statCount : 0;
};
