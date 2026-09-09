import { useContext, useEffect, useMemo, useState } from "react";
import { Table } from "react-bootstrap";
import headers from "../data/tableHeaders.json";
import Pagination from "./Pagination.jsx";
import Filters from "./Filters/Filters.jsx";
import { formatValue } from "../util/utilFunctions.jsx";
import { PlayerTableContext } from "../context/PlayerTableContext.jsx";
import {
  filterPlayers,
  rankPlayers,
  sortPlayers,
} from "../util/rankingPipeline.js";

// Header visibility is a presentation rule only. The actual values have already
// been prepared by the ranking pipeline before the table renders.
const SKATER_ONLY_HEADERS = new Set([
  "ppPoints",
  "shots",
  "hits",
  "blockedShots",
  "pointsPerGame",
  "points",
  "assists",
  "goals",
]);
const GOALIE_ONLY_HEADERS = new Set(["wins", "savePct", "goalsAgainstAverage"]);
const PlayerTable = () => {
  const [sortColumn, setSortColumn] = useState("zScore");
  const [sortOrder, setSortOrder] = useState("desc");
  const {
    pageSize,
    currentPage,
    setCurrentPage,
    fullData,
    filterOptions,
    positionMultipliers,
    weights,
    compareList,
    setCompareList,
    seasonWeights,
    rankingEligibility,
  } = useContext(PlayerTableContext);
  const statsPerGame = filterOptions.statsPerGame;

  // Build scores from the full season/mode pool. View filters deliberately do
  // not belong here because narrowing the table must not change player scores.
  const ranking = useMemo(
    () =>
      rankPlayers(fullData, {
        selectedSeason: filterOptions.selectedSeason,
        sumSeasons: filterOptions.sumSeasons,
        statsPerGame,
        seasonWeights,
        weights,
        positionMultipliers,
        eligibility: rankingEligibility,
      }),
    [
      filterOptions.selectedSeason,
      filterOptions.sumSeasons,
      fullData,
      positionMultipliers,
      rankingEligibility,
      seasonWeights,
      statsPerGame,
      weights,
    ],
  );

  // These are view operations: rank first, then filter, sort, and paginate.
  const visiblePlayers = useMemo(
    () => filterPlayers(ranking.players, filterOptions, compareList),
    [compareList, filterOptions, ranking.players],
  );
  const sortedData = useMemo(
    () => sortPlayers(visiblePlayers, sortColumn, sortOrder, compareList),
    [compareList, sortColumn, sortOrder, visiblePlayers],
  );
  const totalPages = pageSize > 0 ? Math.ceil(sortedData.length / pageSize) : 0;
  // Keep pagination valid when filters shrink the result set, including zero
  // results where the UI intentionally displays page 0 of 0.
  const safeCurrentPage = totalPages
    ? Math.min(Math.max(currentPage, 1), totalPages)
    : 0;
  const paginatedData = useMemo(() => {
    if (!safeCurrentPage) return [];
    return sortedData.slice(
      (safeCurrentPage - 1) * pageSize,
      safeCurrentPage * pageSize,
    );
  }, [pageSize, safeCurrentPage, sortedData]);

  useEffect(() => {
    // A changed view should begin at its first page.
    setCurrentPage(1);
  }, [compareList, filterOptions, setCurrentPage]);

  useEffect(() => {
    if (totalPages && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, setCurrentPage, totalPages]);

  const visibleHeaders = headers.filter((header) => {
    // The Points value is already converted in per-game mode, so hide the
    // separate source P/GP field to avoid showing the same rate twice.
    if (statsPerGame && header.key === "pointsPerGame") return false;
    if (
      filterOptions.selectedPosition === "G" &&
      SKATER_ONLY_HEADERS.has(header.key)
    ) {
      return false;
    }
    if (
      filterOptions.selectedPosition &&
      filterOptions.selectedPosition !== "G" &&
      GOALIE_ONLY_HEADERS.has(header.key)
    ) {
      return false;
    }
    return true;
  });

  const handleSort = (key) => {
    if (sortColumn === key) {
      setSortOrder((currentOrder) => (currentOrder === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(key);
      setSortOrder("desc");
    }
  };

  const calculateIndex = (index) =>
    (safeCurrentPage - 1) * pageSize + index + 1;

  return (
    <>
      <Filters />
      <div className="stats-table mb-3">
        <Table striped hover responsive className="m-0">
          <thead>
            <tr>
              <th />
              {visibleHeaders.map((header) => (
                <th
                  key={header.key}
                  className={sortColumn === header.key ? "sorted" : ""}
                  onClick={() => handleSort(header.key)}
                >
                  {header.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Means describe the ranked scoring pool, not the filtered page. */}
            {Number.isFinite(ranking.means.zScore) && (
              <tr className="table-warning">
                <td />
                {visibleHeaders.map((header) => {
                  if (header.key === "skaterFullName") {
                    return <td key={header.key}>Mean Player</td>;
                  }

                  const value = ranking.means[header.key];
                  return (
                    <td key={header.key}>
                      {Number.isFinite(value)
                        ? formatValue(
                            { isRanked: true },
                            value,
                            header.key,
                            compareList,
                            setCompareList,
                          )
                        : ""}
                    </td>
                  );
                })}
              </tr>
            )}
            {paginatedData.map((player, index) => (
              <tr key={`${player.playerId}:${player.seasonId}`}>
                <td>{calculateIndex(index)}</td>
                {visibleHeaders.map((header) => (
                  <td
                    key={header.key}
                    className={sortColumn === header.key ? "sorted" : ""}
                  >
                    {formatValue(
                      player,
                      player[header.key],
                      header.key,
                      compareList,
                      setCompareList,
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {!paginatedData.length && (
              <tr>
                <td colSpan="100" className="text-center py-4">
                  <div className="text-muted">No Matching Players</div>
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </div>
      <Pagination sortedData={sortedData} currentPage={safeCurrentPage} />
    </>
  );
};

export default PlayerTable;
