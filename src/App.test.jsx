import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import App from "./App";
import { currentSeasonId } from "./data/currentSeason";
import { getShortFormSeason } from "./util/utilFunctions";

describe("App ranking table", () => {
  it("uses standard headers and hides redundant P/GP in per-game mode", async () => {
    const user = userEvent.setup();
    render(<App />);
    const table = screen.getByRole("table");

    expect(screen.getByLabelText("Season")).toHaveValue(currentSeasonId);
    expect(within(table).getAllByText(getShortFormSeason(currentSeasonId))[0])
      .toHaveClass("fw-bold");
    expect(screen.getByLabelText("Current Team")).toBeInTheDocument();
    expect(within(table).getByText("Mean Player")).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "P/GP" })
    ).toBeInTheDocument();

    const perGameToggle = screen.getByRole("checkbox", {
      name: "Stats Per Game",
    });
    await user.click(perGameToggle);
    expect(perGameToggle).toBeChecked();
    await waitFor(() =>
      expect(
        within(screen.getByRole("table")).queryByRole("columnheader", {
          name: "P/GP",
        })
      ).not.toBeInTheDocument()
    );
    expect(
      within(table).getByRole("columnheader", { name: "P" })
    ).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: "G" })
    ).toBeInTheDocument();
  });

  it("preserves a selected player when switching to summed seasons", async () => {
    const user = userEvent.setup();
    render(<App />);
    const table = screen.getByRole("table");
    const firstPlayerCheckbox = within(table).getAllByRole("checkbox")[0];
    await user.click(firstPlayerCheckbox);
    await user.click(screen.getByLabelText("Compare Selected"));

    await waitFor(() =>
      expect(screen.getByText(/\(1 players\)$/)).toBeInTheDocument()
    );
    await user.click(screen.getByLabelText("Sum Seasons"));

    await waitFor(() => {
      expect(screen.getByText(/\(1 players\)$/)).toBeInTheDocument();
      expect(within(table).getByRole("checkbox")).toBeChecked();
    });
  });
});
