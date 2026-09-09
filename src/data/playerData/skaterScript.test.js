import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import goalieData from "./goalieData.json";
import skaterData from "./skaterData.json";
import {
  fetchData,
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
