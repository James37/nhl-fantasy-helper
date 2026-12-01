import { Form } from "react-bootstrap";
import { currentSeasonId } from "../data/currentSeason";

export const getCombinedSeasonId = (records) => {
  // Find the min and max seasonId
  const seasonIds = records.map((record) => record.seasonId);
  const minSeasonId = Math.min(...seasonIds);
  const maxSeasonId = Math.max(...seasonIds);

  const minSeasonIdStr = minSeasonId.toString();
  const maxSeasonIdStr = maxSeasonId.toString();

  return parseInt(minSeasonIdStr.slice(0, 4) + maxSeasonIdStr.slice(-4));
};

export const handlePlayerClick = (player) => {
  const fullNameArray = player.skaterFullName.split(" ");
  const firstName = fullNameArray[0];
  const lastName = fullNameArray[fullNameArray.length - 1];
  const formattedName = `${firstName}-${lastName}-${player.playerId}`;
  const url = `https://www.nhl.com/player/${formattedName}`;
  window.open(url, "_blank");
};

export const calculateAge = (birthDateString, today = new Date()) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDateString ?? "");
  if (!match) return Number.NaN;

  const [, year, month, day] = match.map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
    return Number.NaN;
  }

  let age = today.getFullYear() - year;

  const hasBirthdayOccurred =
    today.getMonth() + 1 > month ||
    (today.getMonth() + 1 === month && today.getDate() >= day);

  if (!hasBirthdayOccurred) {
    age--;
  }

  return age;
};

export const getShortFormSeason = (season) => {
  return `${season.toString().slice(2, 4)}-${season.toString().slice(6, 8)}`;
};

export const formatValue = (
  player,
  value,
  headerKey,
  compareList,
  setCompareList,
) => {
  // SeasonId: Format bold for current season
  if (headerKey === "seasonId" && value) {
    return (
      <span className={value === Number(currentSeasonId) ? "fw-bold" : ""}>
        {getShortFormSeason(value)}
      </span>
    );
  }

  if (headerKey === "percentile" && Number.isFinite(value)) {
    return `${value.toFixed(1)}%`;
  }

  if (headerKey === "percentile" && player.isRanked === false) {
    return "Unranked";
  }

  if (headerKey === "zScore" && player.isRanked === false) {
    return "—";
  }

  // Player Name: Clickable link
  if (headerKey === "skaterFullName") {
    return (
      <span className="player-name" onClick={() => handlePlayerClick(player)}>
        {value}
      </span>
    );
  }

  // Birthdate: Convert to age
  if (headerKey === "birthDate") {
    const calculatedAge = calculateAge(value);
    if (!Number.isFinite(calculatedAge)) return "N/A";

    let ageClass =
      calculatedAge < 25
        ? "text-success"
        : calculatedAge > 29
          ? "text-danger"
          : "";

    if (calculatedAge > 33 || calculatedAge < 23) {
      ageClass += " fw-bold";
    }

    return <span className={ageClass}>{calculatedAge}</span>;
  }

  // Show current team, if it's different
  if (headerKey === "teamAbbrevs") {
    if (player.currentTeamAbbrev && value !== player.currentTeamAbbrev) {
      return (
        <span>
          {value} ({player.currentTeamAbbrev})
        </span>
      );
    }
  }

  // Compare: Checkbox for player comparison
  if (headerKey === "compare") {
    const checked = compareList.includes(player.playerId);

    return (
      <Form.Check
        type="checkbox"
        checked={checked}
        onChange={() => {
          setCompareList((prevList) =>
            checked
              ? prevList.filter((id) => id !== player.playerId)
              : [...prevList, player.playerId],
          );
        }}
      />
    );
  }

  // Handle null or NaN values
  if (value == null || value === "NaN") {
    return "";
  }

  // Format floating-point numbers
  if (typeof value === "number" && !Number.isInteger(value)) {
    return parseFloat(value.toFixed(headerKey === "savePct" ? 3 : 2));
  }

  return value;
};
