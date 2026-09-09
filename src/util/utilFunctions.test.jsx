import { describe, expect, it } from "vitest";
import { calculateAge } from "./utilFunctions";

describe("calculateAge", () => {
  it("treats NHL birth dates as calendar dates without a timezone shift", () => {
    expect(calculateAge("2000-09-08", new Date(2026, 8, 8))).toBe(26);
    expect(calculateAge("2000-09-09", new Date(2026, 8, 8))).toBe(25);
  });

  it("returns NaN for invalid source dates", () => {
    expect(calculateAge("not-a-date")).toBeNaN();
    expect(calculateAge("2000-13-40")).toBeNaN();
  });
});
