import { describe, expect, it } from "vitest";
import { calculatePeriodCoverage, enumerateDaysInclusive } from "@/modules/extraction/date-coverage";

describe("Date-Range & Critical Data Coverage Engine", () => {
  it("tracks selected full-year review window separately from 3-month actual uploaded coverage", () => {
    const coverage = calculatePeriodCoverage("2026-01-01", "2026-12-31", [
      { occurred_on: "2026-01-10", ended_on: null },
      { occurred_on: "2026-02-14", ended_on: "2026-02-15" },
      { occurred_on: "2026-03-22", ended_on: null },
      { occurred_on: "2025-12-25", ended_on: null }, // outside selected window
    ]);

    expect(coverage.selectedDaysCount).toBe(365);
    expect(coverage.coveredDaysCount).toBe(4);
    expect(coverage.coveredStartDate).toBe("2026-01-10");
    expect(coverage.coveredEndDate).toBe("2026-03-22");
    expect(coverage.coveredMonthsCount).toBe(3);
    expect(coverage.totalSelectedMonthsCount).toBe(12);
    expect(coverage.inRangeRecordsCount).toBe(3);
    expect(coverage.outOfRangeRecordsCount).toBe(1);
    expect(coverage.humanSummary).toContain("3 of 12 month(s)");
    expect(coverage.humanSummary).toContain("No uploaded records exist for 9 of 12");
  });

  it("handles zero-data review windows transparently without fabricating coverage", () => {
    const coverage = calculatePeriodCoverage("2026-01-01", "2026-03-31", []);
    expect(coverage.selectedDaysCount).toBe(90);
    expect(coverage.coveredDaysCount).toBe(0);
    expect(coverage.coverageRatio).toBe(0);
    expect(coverage.coveredStartDate).toBeNull();
    expect(coverage.months.every((m) => !m.hasData)).toBe(true);
  });

  it("rejects inverted or invalid calendar dates", () => {
    expect(() => enumerateDaysInclusive("2026-06-10", "2026-06-01")).toThrow();
    expect(() => enumerateDaysInclusive("2026-02-30", "2026-03-01")).toThrow();
  });
});
