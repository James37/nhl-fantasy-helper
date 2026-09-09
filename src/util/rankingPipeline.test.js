import { describe, expect, it } from "vitest";
import {
  aggregatePlayers,
  convertPlayersToPerGame,
  filterPlayers,
  rankPlayers,
  validateRankingSettings,
} from "./rankingPipeline";

const seasons = { 20242025: 1, 20252026: 2 };
const multipliers = { C: 1, L: 1, R: 1, D: 1, G: 1 };
const eligibility = { skaterMinGames: 0, goalieMinGames: 0 };

const skater = (overrides = {}) => ({
  playerId: 1,
  skaterFullName: "Skater One",
  birthDate: "2000-01-01",
  currentTeamAbbrev: "TOR",
  teamAbbrevs: "TOR",
  positionCode: "C",
  seasonId: 20252026,
  gamesPlayed: 20,
  goals: 0,
  assists: 0,
  points: 0,
  ppPoints: 0,
  shots: 0,
  hits: 0,
  blockedShots: 0,
  ...overrides,
});

const goalie = (overrides = {}) => ({
  playerId: 101,
  skaterFullName: "Goalie One",
  birthDate: "2000-01-01",
  currentTeamAbbrev: "TOR",
  teamAbbrevs: "TOR",
  positionCode: "G",
  seasonId: 20252026,
  gamesPlayed: 10,
  wins: 0,
  saves: 0,
  shotsAgainst: 0,
  goalsAgainst: 0,
  timeOnIce: 3600,
  savePct: 0.9,
  goalsAgainstAverage: 3,
  ...overrides,
});

const rank = (players, overrides = {}) =>
  rankPlayers(players, {
    selectedSeason: "20252026",
    sumSeasons: false,
    statsPerGame: false,
    seasonWeights: seasons,
    weights: {
      skater: { goals: 1 },
      goalie: { goalsAgainstAverage: 1 },
    },
    positionMultipliers: multipliers,
    eligibility,
    ...overrides,
  });

describe("ranking math", () => {
  it("normalizes category weight magnitude while preserving relative weights", () => {
    const players = [
      skater({ playerId: 1, goals: 10, assists: 0 }),
      skater({ playerId: 2, goals: 0, assists: 10 }),
    ];
    const first = rank(players, {
      weights: {
        skater: { goals: 2, assists: 1 },
        goalie: { goalsAgainstAverage: 1 },
      },
    }).players;
    const scaled = rank(players, {
      weights: {
        skater: { goals: 20, assists: 10 },
        goalie: { goalsAgainstAverage: 1 },
      },
    }).players;

    expect(first[0].rawCompositeScore).toBeCloseTo(1 / 3);
    expect(first[0].zScore).toBeCloseTo(1);
    expect(scaled[0].zScore).toBeCloseTo(first[0].zScore);
  });

  it("supports negative category weights and keeps missing categories neutral", () => {
    const negative = rank(
      [skater({ playerId: 1, goals: 2 }), skater({ playerId: 2, goals: 0 })],
      {
        weights: {
          skater: { goals: -1 },
          goalie: { goalsAgainstAverage: 1 },
        },
      }
    ).players;
    expect(negative[0].zScore).toBeCloseTo(-1);

    const missing = rank(
      [
        skater({ playerId: 1, goals: 2, assists: 2 }),
        skater({ playerId: 2, goals: 0, assists: 0 }),
        skater({ playerId: 3, goals: undefined, assists: 2 }),
      ],
      {
        weights: {
          skater: { goals: 1, assists: 1 },
          goalie: { goalsAgainstAverage: 1 },
        },
      }
    ).players;
    expect(missing[2].rawCompositeScore).toBeCloseTo(Math.SQRT1_2 / 2);
  });

  it("marks a role unranked when all of its category weights are zero", () => {
    const result = rank([skater()], {
      weights: {
        skater: { goals: 0 },
        goalie: { goalsAgainstAverage: 1 },
      },
    });
    expect(result.players[0]).toMatchObject({ isRanked: false, zScore: null });
  });

  it("rewards lower GAA and calibrates role composites before multipliers", () => {
    const result = rank(
      [
        skater({ playerId: 1, goals: 10 }),
        skater({ playerId: 2, goals: 0 }),
        goalie({ playerId: 101, goalsAgainstAverage: 1 }),
        goalie({ playerId: 102, goalsAgainstAverage: 5 }),
      ],
      { positionMultipliers: { ...multipliers, G: 2 } }
    ).players;

    expect(result.find((player) => player.playerId === 1).roleZScore).toBeCloseTo(1);
    expect(result.find((player) => player.playerId === 101)).toMatchObject({
      roleZScore: 1,
      zScore: 2,
    });
  });

  it("uses 50th percentile for a single ranked player and midpoint ties", () => {
    expect(rank([skater()]).players[0].percentile).toBe(50);

    const tied = rank([
      skater({ playerId: 1, goals: 1 }),
      skater({ playerId: 2, goals: 1 }),
    ]).players;
    expect(tied.map((player) => player.percentile)).toEqual([50, 50]);
  });
});

describe("season aggregation and rate conversion", () => {
  const records = [
    skater({
      seasonId: 20242025,
      gamesPlayed: 10,
      goals: 10,
      points: 10,
      currentTeamAbbrev: "TOR",
      teamAbbrevs: "MTL",
    }),
    skater({
      seasonId: 20252026,
      gamesPlayed: 20,
      goals: 20,
      points: 20,
      currentTeamAbbrev: "TOR",
      teamAbbrevs: "TOR",
    }),
  ];

  it("shows weighted scoring values but keeps actual games and current team", () => {
    const [player] = aggregatePlayers(records, seasons);
    expect(player).toMatchObject({
      gamesPlayed: 30,
      weightedGamesPlayed: 50,
      goals: 50,
      pointsPerGame: 1,
      teamAbbrevs: "TOR",
      seasonId: 20242026,
    });
  });

  it("does not treat historical team fallback text as a current team", () => {
    const [player] = aggregatePlayers(
      [
        records[0],
        {
          ...records[1],
          currentTeamAbbrev: null,
          teamAbbrevs: "MTL",
        },
      ],
      seasons,
    );

    expect(player).toMatchObject({
      currentTeamAbbrev: null,
      teamAbbrevs: "MTL",
    });

    const filtered = filterPlayers(
      [player],
      {
        selectedPosition: "",
        selectedTeam: "MTL",
        minGamesPlayed: 0,
        searchTerm: "",
        compareSelected: false,
        age: { min: 0, max: 100 },
      },
      [],
      new Date(2026, 0, 1),
    );

    expect(filtered).toEqual([]);
  });

  it("converts weighted values once in per-game mode", () => {
    const converted = convertPlayersToPerGame(
      aggregatePlayers(records, seasons),
      true
    )[0];
    expect(converted.goals).toBe(1);
    expect(converted.points).toBe(1);
    expect(converted.pointsPerGame).toBe(1);
  });

  it("aggregates before checking scoring eligibility", () => {
    const result = rank(records, {
      selectedSeason: "",
      sumSeasons: true,
      eligibility: { skaterMinGames: 25, goalieMinGames: 5 },
    });
    expect(result.players[0].isRanked).toBe(true);
  });

  it("does not rank a player with no positively weighted season exposure", () => {
    const result = rank([records[0]], {
      selectedSeason: "",
      sumSeasons: true,
      seasonWeights: { 20242025: 0, 20252026: 1 },
    });
    expect(result.players[0].isRanked).toBe(false);
  });

  it("computes weighted goalie ratios from weighted exposures", () => {
    const records = [
      goalie({
        seasonId: 20242025,
        wins: 1,
        goalsAgainst: 10,
        timeOnIce: 3600,
        saves: 90,
        shotsAgainst: 100,
      }),
      goalie({
        seasonId: 20252026,
        wins: 2,
        goalsAgainst: 10,
        timeOnIce: 7200,
        saves: 190,
        shotsAgainst: 200,
      }),
    ];
    const [player] = aggregatePlayers(records, seasons);
    expect(player.wins).toBe(5);
    expect(player.goalsAgainstAverage).toBe(6);
    expect(player.savePct).toBeCloseTo(0.94);
  });
});

describe("ranking modes and view filters", () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])("produces finite skater and goalie scores (sum=%s, perGame=%s)", (sumSeasons, statsPerGame) => {
    const players = [
      skater({ playerId: 1, goals: 10, seasonId: 20242025 }),
      skater({ playerId: 1, goals: 20, seasonId: 20252026 }),
      skater({ playerId: 2, goals: 2, seasonId: 20242025 }),
      skater({ playerId: 2, goals: 4, seasonId: 20252026 }),
      goalie({ playerId: 101, goalsAgainstAverage: 2, seasonId: 20242025 }),
      goalie({ playerId: 101, goalsAgainstAverage: 2, seasonId: 20252026 }),
      goalie({ playerId: 102, goalsAgainstAverage: 4, seasonId: 20242025 }),
      goalie({ playerId: 102, goalsAgainstAverage: 4, seasonId: 20252026 }),
    ];
    const result = rank(players, {
      selectedSeason: "20252026",
      sumSeasons,
      statsPerGame,
    });
    expect(result.players.every((player) => Number.isFinite(player.zScore))).toBe(true);
  });

  it("applies team, age, position, search, and comparison only after scoring", () => {
    const result = rank([
      skater({ playerId: 1, goals: 10, skaterFullName: "Alpha", currentTeamAbbrev: "TOR" }),
      skater({ playerId: 2, goals: 0, skaterFullName: "Beta", currentTeamAbbrev: "MTL" }),
    ]);
    const originalScore = result.players[0].zScore;
    const filtered = filterPlayers(
      result.players,
      {
        selectedPosition: "C",
        selectedTeam: "TOR",
        minGamesPlayed: 0,
        searchTerm: "alp",
        compareSelected: true,
        age: { min: 20, max: 40 },
      },
      [1],
      new Date(2026, 0, 1)
    );

    expect(filtered).toHaveLength(1);
    expect(filtered[0].zScore).toBe(originalScore);
  });

  it("compares canonical player IDs when legacy player-season sums collide", () => {
    const players = [
      skater({ playerId: 10, seasonId: 20252026 }),
      skater({ playerId: 11, seasonId: 20252025 }),
    ];
    const filtered = filterPlayers(
      players,
      {
        selectedPosition: "",
        selectedTeam: "",
        minGamesPlayed: 0,
        searchTerm: "",
        compareSelected: true,
        age: { min: 0, max: 100 },
      },
      [10],
      new Date(2026, 0, 1)
    );

    expect(filtered.map((player) => player.playerId)).toEqual([10]);
  });
});

describe("settings validation", () => {
  it("rejects invalid, negative, and fractional settings", () => {
    const errors = validateRankingSettings({
      weights: { skater: { goals: 0 }, goalie: { wins: Number.NaN } },
      seasonWeights: { 20252026: -1 },
      positionMultipliers: { C: -1 },
      eligibility: { skaterMinGames: 1.5, goalieMinGames: -1 },
    });
    expect(errors.length).toBeGreaterThanOrEqual(4);
  });

  it("allows an all-zero role so it can be explicitly unranked", () => {
    const errors = validateRankingSettings({
      weights: { skater: { goals: 0 }, goalie: { wins: 1 } },
      seasonWeights: { 20252026: 1 },
      positionMultipliers: { C: 1, G: 1 },
      eligibility: { skaterMinGames: 10, goalieMinGames: 5 },
    });
    expect(errors).toEqual([]);
  });

  it("rejects settings with no usable category weight", () => {
    const errors = validateRankingSettings({
      weights: { skater: { goals: 0 }, goalie: { wins: 0 } },
      seasonWeights: { 20252026: 1 },
      positionMultipliers: { C: 1, G: 1 },
      eligibility: { skaterMinGames: 10, goalieMinGames: 5 },
    });

    expect(errors).toContain("At least one category weight must be non-zero.");
  });
});
