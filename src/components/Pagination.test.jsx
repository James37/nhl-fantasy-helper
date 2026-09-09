import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlayerTableContext } from "../context/PlayerTableContext";
import Pagination from "./Pagination";

describe("Pagination", () => {
  it("renders a stable empty state with navigation disabled", () => {
    render(
      <PlayerTableContext.Provider
        value={{
          pageSize: 50,
          setPageSize: vi.fn(),
          setCurrentPage: vi.fn(),
        }}
      >
        <Pagination sortedData={[]} currentPage={0} />
      </PlayerTableContext.Provider>
    );

    expect(screen.getByText("Page 0 / 0 (0 players)")).toBeInTheDocument();
    screen
      .getAllByRole("button")
      .forEach((button) => expect(button).toBeDisabled());
  });
});
