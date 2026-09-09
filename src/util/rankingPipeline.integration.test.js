import { describe, expect, it } from "vitest";
import skaterData from "../data/playerData/skaterData.json";
import goalieData from "../data/playerData/goalieData.json";
import eligibility from "../data/defaultRankingEligibility.json";
import multipliers from "../data/defaultPositionMultipliers.json";
import seasonWeights from "../data/defaultSeasonWeights.json";
import weights from "../data/defaultWeights.json";
import { rankPlayers } from "./rankingPipeline";

const allPlayers = [
  ...Object.values(skaterData).flat(),
  ...Object.values(goalieData).flat(),
];

describe("ranking pipeline with checked-in NHL data", () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])("keeps every ranked score finite (sum=%s, perGame=%s)", (sumSeasons, statsPerGame) => {
    const result = rankPlayers(allPlayers, {
      selectedSeason: "20252026",
      sumSeasons,
      statsPerGame,
      seasonWeights,
      weights,
      positionMultipliers: multipliers,
      eligibility,
    });

    expect(result.players.length).toBeGreaterThan(0);
    expect(
      result.players
        .filter((player) => player.isRanked)
        .every(
          (player) =>
            Number.isFinite(player.zScore) &&
            Number.isFinite(player.percentile)
        )
    ).toBe(true);
  });

  it("leaves emergency goalies unranked under the default eligibility", () => {
    const result = rankPlayers(allPlayers, {
      selectedSeason: "20222023",
      sumSeasons: false,
      statsPerGame: false,
      seasonWeights,
      weights,
      positionMultipliers: multipliers,
      eligibility,
    });
    const jettAlexander = result.players.find(
      (player) => player.skaterFullName === "Jett Alexander"
    );

    expect(jettAlexander).toMatchObject({ isRanked: false, zScore: null });
  });
});
