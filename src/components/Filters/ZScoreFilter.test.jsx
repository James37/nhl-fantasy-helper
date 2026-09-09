import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import defaultPositionMultipliers from "../../data/defaultPositionMultipliers.json";
import defaultRankingEligibility from "../../data/defaultRankingEligibility.json";
import defaultSeasonWeights from "../../data/defaultSeasonWeights.json";
import defaultWeights from "../../data/defaultWeights.json";
import { PlayerTableContext } from "../../context/PlayerTableContext";
import ZScoreFilter from "./ZScoreFilter";

const renderFilter = () => {
  const setters = {
    setPositionMultipliers: vi.fn(),
    setWeights: vi.fn(),
    setSeasonWeights: vi.fn(),
    setRankingEligibility: vi.fn(),
  };

  render(
    <PlayerTableContext.Provider
      value={{
        positionMultipliers: defaultPositionMultipliers,
        weights: defaultWeights,
        seasonWeights: defaultSeasonWeights,
        rankingEligibility: defaultRankingEligibility,
        ...setters,
      }}
    >
      <ZScoreFilter />
    </PlayerTableContext.Provider>
  );

  return setters;
};

describe("ranking settings", () => {
  it("validates settings before applying them", async () => {
    const user = userEvent.setup();
    const setters = renderFilter();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const minimum = screen.getByLabelText("Skater Min. GP");
    await user.clear(minimum);
    await user.type(minimum, "1.5");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(
      screen.getByText("skaterMinGames must be a non-negative integer.")
    ).toBeInTheDocument();
    expect(setters.setRankingEligibility).not.toHaveBeenCalled();
  });

  it("discards draft changes when cancelled", async () => {
    const user = userEvent.setup();
    const setters = renderFilter();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const minimum = screen.getByLabelText("Skater Min. GP");
    await user.clear(minimum);
    await user.type(minimum, "25");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(setters.setRankingEligibility).not.toHaveBeenCalled();
  });
});
