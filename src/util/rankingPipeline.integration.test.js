import { describe, expect, it } from "vitest";
import skaterData from "../data/playerData/skaterData.json";
import goalieData from "../data/playerData/goalieData.json";
import eligibility from "../data/defaultRankingEligibility.json";
import multipliers from "../data/defaultPositionMultipliers.json";
import seasonWeights from "../data/defaultSeasonWeights.json";
import weights from "../data/defaultWeights.json";
import { currentSeasonId } from "../data/currentSeason";
import { rankPlayers } from "./rankingPipeline";

const allPlayers = [
  ...Object.values(skaterData).flat(),
  ...Object.values(goalieData).flat(),
];
const currentSeasonPlayers = allPlayers.filter(
  (player) => player.seasonId === Number(currentSeasonId)
);
const rankingSettings = {
  seasonWeights,
  weights,
  positionMultipliers: multipliers,
  eligibility,
};

describe("ranking pipeline with checked-in NHL data", () => {
  it.each([
    [currentSeasonId, false, false],
    [currentSeasonId, false, true],
    ["", false, false],
    ["", false, true],
    ["", true, false],
    ["", true, true],
  ])("ranks both roles (season=%s, sum=%s, perGame=%s)", (selectedSeason, sumSeasons, statsPerGame) => {
    const { players } = rankPlayers(allPlayers, {
      ...rankingSettings,
      selectedSeason,
      sumSeasons,
      statsPerGame,
    });

    if (!sumSeasons) {
      expect(players).toHaveLength(
        selectedSeason ? currentSeasonPlayers.length : allPlayers.length
      );
      const currentRows = players.filter(
        (player) => player.seasonId === Number(currentSeasonId)
      );
      expect(currentRows).toHaveLength(currentSeasonPlayers.length);
    }

    const rankedPlayers = players.filter((player) => player.isRanked);
    expect(rankedPlayers.some((player) => player.positionCode === "G")).toBe(true);
    expect(rankedPlayers.some((player) => player.positionCode !== "G")).toBe(true);
    expect(
      rankedPlayers.every(
        (player) =>
          Number.isFinite(player.zScore) && Number.isFinite(player.percentile)
      )
    ).toBe(true);
  });

  it.each(["skater", "goalie"])("applies the current season weight to summed %s stats", (role) => {
    const isGoalie = role === "goalie";
    const stat = isGoalie ? "wins" : "points";
    const currentPlayer = currentSeasonPlayers.find(
      (player) =>
        (player.positionCode === "G") === isGoalie &&
        player[stat] > 0 &&
        allPlayers.some(
          (previous) =>
            previous.playerId === player.playerId &&
            previous.seasonId < player.seasonId
        )
    );
    const summedPlayer = (currentWeight) =>
      rankPlayers(allPlayers, {
        ...rankingSettings,
        selectedSeason: "",
        sumSeasons: true,
        statsPerGame: false,
        seasonWeights: { ...seasonWeights, [currentSeasonId]: currentWeight },
      }).players.find((player) => player.playerId === currentPlayer.playerId);

    const currentWeight = seasonWeights[currentSeasonId];
    const withoutCurrentWeight = summedPlayer(0);
    const withCurrentWeight = summedPlayer(currentWeight);
    expect(withCurrentWeight[stat] - withoutCurrentWeight[stat]).toBe(
      currentWeight * currentPlayer[stat]
    );
    expect(withCurrentWeight.gamesPlayed).toBe(withoutCurrentWeight.gamesPlayed);
  });

  it("leaves emergency goalies unranked under the default eligibility", () => {
    const result = rankPlayers(allPlayers, {
      ...rankingSettings,
      selectedSeason: "20222023",
      sumSeasons: false,
      statsPerGame: false,
    });
    const jettAlexander = result.players.find(
      (player) => player.skaterFullName === "Jett Alexander"
    );

    expect(jettAlexander).toMatchObject({ isRanked: false, zScore: null });
  });
});
