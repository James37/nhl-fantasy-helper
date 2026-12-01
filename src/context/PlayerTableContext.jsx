import { createContext, useState, useMemo } from "react";
import skaterData from "../data/playerData/skaterData.json";
import goalieData from "../data/playerData/goalieData.json";
import defaultPositionMultipliers from "../data/defaultPositionMultipliers.json";
import defaultRankingEligibility from "../data/defaultRankingEligibility.json";
import defaultSeasonWeights from "../data/defaultSeasonWeights.json";
import defaultWeights from "../data/defaultWeights.json";
import { currentSeasonId } from "../data/currentSeason";

const PlayerTableContext = createContext();

const PlayerTableProvider = ({ children }) => {
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const [positionMultipliers, setPositionMultipliers] = useState(
    defaultPositionMultipliers,
  );
  const [rankingEligibility, setRankingEligibility] = useState(
    defaultRankingEligibility,
  );
  const [seasonWeights, setSeasonWeights] = useState(defaultSeasonWeights);
  const [weights, setWeights] = useState(defaultWeights);
  const [compareList, setCompareList] = useState([]);
  const [filterOptions, setFilterOptions] = useState({
    selectedPosition: "S",
    selectedTeam: "",
    minGamesPlayed: 0,
    searchTerm: "",
    selectedSeason: currentSeasonId,
    compareSelected: false,
    sumSeasons: false,
    statsPerGame: false,
    age: {
      min: 18,
      max: 45,
    },
  });

  const fullData = useMemo(
    () => [
      ...Object.values(skaterData).flat(),
      ...Object.values(goalieData).flat(),
    ],
    [],
  );

  const contextValue = useMemo(
    () => ({
      pageSize,
      setPageSize,
      currentPage,
      setCurrentPage,
      fullData,
      positionMultipliers,
      weights,
      setPositionMultipliers,
      rankingEligibility,
      setRankingEligibility,
      seasonWeights,
      setSeasonWeights,
      setWeights,
      filterOptions,
      setFilterOptions,
      compareList,
      setCompareList,
    }),
    [
      pageSize,
      currentPage,
      fullData,
      positionMultipliers,
      rankingEligibility,
      weights,
      seasonWeights,
      filterOptions,
      compareList,
    ],
  );

  return (
    <PlayerTableContext.Provider value={contextValue}>
      {children}
    </PlayerTableContext.Provider>
  );
};

export { PlayerTableContext, PlayerTableProvider };
