import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentSeasonId } from "../currentSeason";
import goalieData from "./goalieData.json";
import skaterData from "./skaterData.json";
import {
  fetchData,
  refreshPlayerData,
  validateSeasonData,
  writeJsonAtomic,
} from "./skaterScript";

const temporaryDirectories = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      fs.rm(directory, { recursive: true, force: true })
    )
  );
});

const response = (status, data = []) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: () => null },
  json: async () => ({ data }),
});

describe("NHL data fetching", () => {
  it("rejects instead of returning partial paginated data", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(200, Array.from({ length: 100 }, () => ({}))))
      .mockResolvedValue(response(500));

    await expect(
      fetchData("https://example.test", "20252026", {
        fetchImpl,
        maxRetries: 0,
        sleepImpl: vi.fn(),
      })
    ).rejects.toThrow("remained unavailable");
  });

  it("does not retry non-retryable client errors", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(400));
    await expect(
      fetchData("https://example.test", "20252026", {
        fetchImpl,
        sleepImpl: vi.fn(),
      })
    ).rejects.toThrow("returned 400");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("logs retry attempts without logging successful pages", async () => {
    const logger = { log: vi.fn(), warn: vi.fn() };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(500))
      .mockResolvedValueOnce(response(200));

    await expect(
      fetchData("https://example.test/skater/summary", "20252026", {
        fetchImpl,
        logger,
        maxRetries: 1,
        sleepImpl: vi.fn(),
      }),
    ).resolves.toEqual([]);

    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(
      "[retry] skater/summary 20252026: attempt 2/2 after HTTP 500",
    );
    expect(logger.log).not.toHaveBeenCalled();
  });
});

describe("data validation and atomic writes", () => {
  it.each([true, false])(
    "refreshes only the current season when both roles validate (valid=%s)",
    async (valid) => {
      const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "nhl-fantasy-helper-")
      );
      temporaryDirectories.push(directory);
      const files = [
        [path.join(directory, "skaterData.json"), skaterData["2025"][0]],
        [path.join(directory, "goalieData.json"), goalieData["2025"][0]],
      ];
      const seasonKey = currentSeasonId.slice(0, 4);
      for (const [file, player] of files) {
        await fs.writeFile(file, JSON.stringify({ 2025: [player] }));
      }

      const fetchImpl = vi.fn(async (url) => {
        const isGoalie = new URL(url).pathname.includes("/goalie/");
        const [, player] = isGoalie ? files[1] : files[0];
        return response(
          200,
          isGoalie && !valid
            ? []
            : [{ ...player, seasonId: Number(currentSeasonId) }],
        );
      });
      const refresh = refreshPlayerData(
        { fetchImpl, logger: { log: vi.fn() } },
        { currentSeasonOnly: true, outputDirectory: directory },
      );

      if (valid) {
        await refresh;
      } else {
        await expect(refresh).rejects.toThrow("dataset is empty");
      }
      expect(fetchImpl).toHaveBeenCalledTimes(5);
      for (const [url] of fetchImpl.mock.calls) {
        expect(new URL(url).searchParams.get("cayenneExp")).toContain(
          `seasonId>=${currentSeasonId}`,
        );
      }
      for (const [file, player] of files) {
        const expected = { 2025: [player] };
        if (valid) {
          expected[seasonKey] = [{ ...player, seasonId: Number(currentSeasonId) }];
        }
        expect(JSON.parse(await fs.readFile(file, "utf8"))).toEqual(expected);
      }
    },
  );

  it("rejects empty datasets", () => {
    expect(validateSeasonData([], "20252026")).toContain(
      "skater 20252026: dataset is empty"
    );
  });

  it("accepts every checked-in season dataset", () => {
    Object.values(skaterData).forEach((players) => {
      const season = players[0].seasonId.toString();
      expect(validateSeasonData(players, season)).toEqual([]);
    });
    Object.values(goalieData).forEach((players) => {
      const season = players[0].seasonId.toString();
      expect(validateSeasonData(players, season, { isGoalie: true })).toEqual(
        []
      );
    });
  });

  it("preserves the existing file when the final rename fails", async () => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "nhl-fantasy-helper-")
    );
    temporaryDirectories.push(directory);
    const fileName = path.join(directory, "players.json");
    await fs.writeFile(fileName, "original");
    const failingFileSystem = {
      writeFile: fs.writeFile.bind(fs),
      rename: vi.fn().mockRejectedValue(new Error("rename failed")),
      unlink: fs.unlink.bind(fs),
    };

    await expect(
      writeJsonAtomic(fileName, { replacement: true }, failingFileSystem)
    ).rejects.toThrow("rename failed");
    await expect(fs.readFile(fileName, "utf8")).resolves.toBe("original");
  });
});
