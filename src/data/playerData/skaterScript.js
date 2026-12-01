import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { currentSeasonId } from "../currentSeason.js";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const dataDirectory = moduleDirectory;
const skaterAttributes = JSON.parse(
  await fs.readFile(
    path.join(moduleDirectory, "skaterAttributes.json"),
    "utf8",
  ),
);
const goalieAttributes = JSON.parse(
  await fs.readFile(
    path.join(moduleDirectory, "goalieAttributes.json"),
    "utf8",
  ),
);

export const years = [
  "20212022",
  "20222023",
  "20232024",
  "20242025",
  "20252026",
  currentSeasonId,
];

const baseUrl = "https://api.nhle.com/stats/rest/en";
const endpoints = {
  skaterSummary: `${baseUrl}/skater/summary`,
  skaterBios: `${baseUrl}/skater/bios`,
  skaterRealtime: `${baseUrl}/skater/realtime`,
  goalieSummary: `${baseUrl}/goalie/summary`,
  goalieBios: `${baseUrl}/goalie/bios`,
};

// This script replaces tracked runtime data. Keep network work, validation, and
// file replacement separate so a partial refresh cannot look successful.
export const buildApiUrl = (url, start, limit, year) => {
  const sortParams = encodeURIComponent(
    JSON.stringify([{ property: "playerId", direction: "ASC" }]),
  );

  return `${url}?isAggregate=false&isGame=false&start=${start}&limit=${limit}&sort=${sortParams}&cayenneExp=gameTypeId=2%20and%20seasonId%3C%3D${year}%20and%20seasonId%3E%3D${year}`;
};

const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const getRetryDelay = (response, attempt) => {
  const retryAfter = Number(response?.headers?.get("Retry-After"));
  return Number.isFinite(retryAfter) && retryAfter >= 0
    ? retryAfter * 1000
    : 500 * 2 ** attempt;
};

const getRequestLabel = (url, year) => {
  const endpoint = new URL(url).pathname
    .replace("/stats/rest/en/", "")
    .replace(/^\//, "");
  return `${endpoint} ${year}`;
};

const fetchPage = async (
  apiUrl,
  { fetchImpl, maxRetries, sleepImpl, logger, requestLabel },
) => {
  let lastError;

  // Retry transient failures only. Client errors usually mean the request is
  // invalid and should fail immediately instead of repeatedly hitting the API.
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetchImpl(apiUrl);
      const retryable = response.status === 429 || response.status >= 500;

      if (!response.ok && !retryable) {
        const error = new Error(
          `NHL API returned ${response.status} for ${apiUrl}`,
        );
        error.retryable = false;
        throw error;
      }

      if (retryable) {
        if (attempt === maxRetries) {
          throw new Error(
            `NHL API remained unavailable after ${maxRetries + 1} attempts for ${apiUrl}`,
          );
        }
        logger.warn(
          `[retry] ${requestLabel}: attempt ${attempt + 2}/${maxRetries + 1} after HTTP ${response.status}`,
        );
        await sleepImpl(getRetryDelay(response, attempt));
        continue;
      }

      const result = await response.json();
      if (!Array.isArray(result.data)) {
        throw new Error(
          `NHL API response did not contain a data array for ${apiUrl}`,
        );
      }
      return result.data;
    } catch (error) {
      lastError = error;
      if (error.retryable === false) throw error;
      if (attempt === maxRetries) break;
      logger.warn(
        `[retry] ${requestLabel}: attempt ${attempt + 2}/${maxRetries + 1} after ${error.message}`,
      );
      await sleepImpl(500 * 2 ** attempt);
    }
  }

  throw lastError;
};

export const fetchData = async (
  url,
  year,
  {
    fetchImpl = fetch,
    limit = 100,
    maxRetries = 3,
    sleepImpl = wait,
    logger = console,
  } = {},
) => {
  const data = [];
  const requestLabel = getRequestLabel(url, year);

  // Fetch every page or reject. Returning pages collected before a failure
  // could replace a complete checked-in dataset with a truncated one.
  for (let start = 0; ; start += limit) {
    const page = await fetchPage(buildApiUrl(url, start, limit, year), {
      fetchImpl,
      maxRetries,
      sleepImpl,
      logger,
      requestLabel,
    });
    data.push(...page);
    if (page.length < limit) return data;
  }
};

const indexByPlayerId = (players) =>
  new Map(players.map((player) => [player.playerId, player]));

const pickAttributes = (player, attributes) =>
  Object.fromEntries(
    attributes
      .filter((attribute) => Object.hasOwn(player, attribute))
      .map((attribute) => [attribute, player[attribute]]),
  );

const mergePlayerSources = (...sources) => {
  const lookups = sources.map(indexByPlayerId);
  const playerIds = new Set(lookups.flatMap((lookup) => [...lookup.keys()]));

  // Later sources win when fields overlap. Callers choose that precedence, and
  // the role-specific merge functions then keep only approved output fields.
  return [...playerIds].map((playerId) =>
    Object.assign({}, ...lookups.map((lookup) => lookup.get(playerId) ?? {})),
  );
};

export const mergeDataByPlayerId = (summaryData, biosData, realtimeData) =>
  mergePlayerSources(summaryData, realtimeData, biosData).map((player) =>
    pickAttributes(player, skaterAttributes),
  );

export const mergeGoalieDataByPlayerId = (summaryData, biosData) => {
  return mergePlayerSources(summaryData, biosData).map((playerData) => ({
    ...pickAttributes(playerData, goalieAttributes),
    skaterFullName: playerData.goalieFullName,
    positionCode: "G",
  }));
};

export const findMissingAttributes = (player, attributes) =>
  attributes.filter((attribute) => !Object.hasOwn(player, attribute));

const numericAttributes = {
  skater: [
    "playerId",
    "seasonId",
    "gamesPlayed",
    "goals",
    "assists",
    "points",
    "ppPoints",
    "shots",
    "hits",
    "blockedShots",
  ],
  goalie: [
    "playerId",
    "seasonId",
    "gamesPlayed",
    "wins",
    "goalsAgainst",
    "goalsAgainstAverage",
    "saves",
    "shotsAgainst",
    "timeOnIce",
  ],
};

export const validateSeasonData = (
  players,
  year,
  { isGoalie = false } = {},
) => {
  const role = isGoalie ? "goalie" : "skater";
  const attributes = isGoalie ? goalieAttributes : skaterAttributes;
  const errors = [];
  const ids = new Set();

  // Any empty result, schema drift, invalid number, wrong season, or duplicate
  // ID makes the complete refresh unsafe to publish.
  if (!Array.isArray(players) || players.length === 0) {
    return [`${role} ${year}: dataset is empty`];
  }

  players.forEach((player, index) => {
    const label = `${role} ${year} row ${index}`;
    const missing = findMissingAttributes(player, attributes);
    if (missing.length) {
      errors.push(`${label}: missing ${missing.join(", ")}`);
    }

    numericAttributes[role].forEach((attribute) => {
      if (!Number.isFinite(player[attribute])) {
        errors.push(`${label}: ${attribute} is not finite`);
      }
    });

    if (
      isGoalie &&
      player.savePct !== null &&
      !Number.isFinite(player.savePct)
    ) {
      errors.push(`${label}: savePct is invalid`);
    }
    if (isGoalie && player.savePct === null && player.shotsAgainst > 0) {
      errors.push(`${label}: savePct is missing despite recorded shots`);
    }
    if (player.seasonId?.toString() !== year) {
      errors.push(`${label}: seasonId does not match requested season`);
    }
    if (ids.has(player.playerId)) {
      errors.push(`${label}: duplicate playerId ${player.playerId}`);
    }
    ids.add(player.playerId);
  });

  return errors;
};

const processYearData = async (year, isGoalie, fetchOptions) => {
  // Independent endpoints may load together, but a season is incomplete until
  // all of its required sources have succeeded and been merged.
  const [summaryData, biosData] = await Promise.all([
    fetchData(
      isGoalie ? endpoints.goalieSummary : endpoints.skaterSummary,
      year,
      fetchOptions,
    ),
    fetchData(
      isGoalie ? endpoints.goalieBios : endpoints.skaterBios,
      year,
      fetchOptions,
    ),
  ]);

  if (isGoalie) {
    return mergeGoalieDataByPlayerId(summaryData, biosData);
  }

  const realtimeData = await fetchData(
    endpoints.skaterRealtime,
    year,
    fetchOptions,
  );
  return mergeDataByPlayerId(summaryData, biosData, realtimeData);
};

export const processAllYears = async (
  isGoalie = false,
  fetchOptions,
  requestedSeasons = years,
) => {
  const data = {};
  const missingAttributes = [];
  const logger = fetchOptions?.logger ?? console;
  const role = isGoalie ? "goalie" : "skater";

  // Build and validate the complete in-memory replacement before writing files.
  for (const year of requestedSeasons) {
    logger.log(`[${role}] ${year}: fetching`);
    const yearData = await processYearData(year, isGoalie, fetchOptions);
    const errors = validateSeasonData(yearData, year, { isGoalie });
    if (errors.length) {
      throw new Error(
        `Refusing to replace player data:\n${errors.slice(0, 25).join("\n")}`,
      );
    }
    logger.log(`[${role}] ${year}: validated ${yearData.length} records`);

    data[year.slice(0, 4)] = yearData;
    const expectedAttributes = isGoalie ? goalieAttributes : skaterAttributes;
    yearData.forEach((player) => {
      const missing = findMissingAttributes(player, expectedAttributes);
      if (missing.length) {
        missingAttributes.push({ player, missingAttributes: missing });
      }
    });
  }

  return { data, missingAttributes };
};

export const writeJsonAtomic = async (fileName, data, fileSystem = fs) => {
  // Write beside the destination, then rename. A failed write or rename leaves
  // the existing tracked file intact and removes the temporary file.
  const temporaryFile = `${fileName}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fileSystem.writeFile(temporaryFile, JSON.stringify(data, null, 2));
    await fileSystem.rename(temporaryFile, fileName);
  } catch (error) {
    await fileSystem.unlink(temporaryFile).catch(() => {});
    throw error;
  }
};

const countSeasonRecords = (data) =>
  Object.values(data).reduce((total, records) => total + records.length, 0);

const writeOutput = async (fileName, data, recordCount, logger) => {
  const label = path.basename(fileName);
  logger.log(`[write] ${label}: writing ${recordCount} records`);
  await writeJsonAtomic(fileName, data);
  logger.log(`[write] ${label}: complete`);
};

export const refreshPlayerData = async (
  fetchOptions = {},
  { currentSeasonOnly = false, outputDirectory = dataDirectory } = {},
) => {
  const logger = fetchOptions.logger ?? console;
  logger.log("Starting NHL player data refresh");

  // Both roles must finish fetching and validation before output begins.
  const requestedSeasons = currentSeasonOnly ? [currentSeasonId] : years;
  const [skaters, goalies] = await Promise.all([
    processAllYears(false, fetchOptions, requestedSeasons),
    processAllYears(true, fetchOptions, requestedSeasons),
  ]);

  const outputs = [
    ["skaterData.json", skaters.data],
    ["goalieData.json", goalies.data],
  ];

  // Read both existing snapshots before writing either one.
  const dataOutputs = await Promise.all(
    outputs.map(async ([fileName, data]) => {
      const outputPath = path.join(outputDirectory, fileName);
      const snapshot = currentSeasonOnly
        ? { ...JSON.parse(await fs.readFile(outputPath, "utf8")), ...data }
        : data;
      return [outputPath, snapshot, countSeasonRecords(snapshot)];
    }),
  );

  if (!currentSeasonOnly) {
    dataOutputs.push(
      [
        path.join(outputDirectory, "playersMissingAttributes.json"),
        skaters.missingAttributes,
        skaters.missingAttributes.length,
      ],
      [
        path.join(outputDirectory, "goaliesMissingAttributes.json"),
        goalies.missingAttributes,
        goalies.missingAttributes.length,
      ],
    );
  }

  await Promise.all(
    dataOutputs.map(([outputPath, data, recordCount]) =>
      writeOutput(outputPath, data, recordCount, logger),
    ),
  );

  logger.log("NHL player data refresh complete");
};

const isMainModule =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

const runRefresh = async (args) => {
  const currentSeasonOnly = args.length === 1 && args[0] === "--current-season";
  if (args.length && !currentSeasonOnly) {
    throw new Error("Usage: npm run fetch or npm run fetch:current");
  }
  await refreshPlayerData({}, { currentSeasonOnly });
};

if (isMainModule) {
  // A nonzero exit makes refresh failures visible to shell scripts and CI.
  runRefresh(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
