import type { ExtractedRecord, MonthCoverageSummary } from "@/types/domain";
import { ValidationError } from "@/lib/errors";

export interface CoverageCalculationResult {
  selectedStartDate: string;
  selectedEndDate: string;
  coveredStartDate: string | null;
  coveredEndDate: string | null;
  selectedDaysCount: number;
  coveredDaysCount: number;
  coverageRatio: number;
  months: MonthCoverageSummary[];
  inRangeRecordsCount: number;
  outOfRangeRecordsCount: number;
  coveredMonthsCount: number;
  totalSelectedMonthsCount: number;
  humanSummary: string;
}

function parseUtcDate(iso: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    throw new ValidationError(`Invalid ISO date format: ${iso}`);
  }
  const d = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) {
    throw new ValidationError(`Invalid calendar date: ${iso}`);
  }
  return d;
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function enumerateDaysInclusive(startIso: string, endIso: string): string[] {
  const start = parseUtcDate(startIso);
  const end = parseUtcDate(endIso);
  if (end.getTime() < start.getTime()) {
    throw new ValidationError("End date must be on or after start date.");
  }
  const days: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    days.push(formatUtcDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/**
 * Computes selected review period metrics separately from actual uploaded evidence coverage.
 * Enforces Section 2 Critical Data Coverage Rule: never assumes full-year coverage when
 * records cover only a subset of days or months.
 */
export function calculatePeriodCoverage(
  selectedStartDate: string,
  selectedEndDate: string,
  records: Pick<ExtractedRecord, "occurred_on" | "ended_on">[],
): CoverageCalculationResult {
  const allSelectedDays = enumerateDaysInclusive(selectedStartDate, selectedEndDate);
  const selectedDaySet = new Set(allSelectedDays);

  const monthSelectedDays = new Map<string, number>();
  for (const day of allSelectedDays) {
    const monthKey = day.slice(0, 7);
    monthSelectedDays.set(monthKey, (monthSelectedDays.get(monthKey) ?? 0) + 1);
  }

  const coveredDaysSet = new Set<string>();
  const monthCoveredDays = new Map<string, Set<string>>();
  const monthRecordCounts = new Map<string, number>();

  let inRangeRecordsCount = 0;
  let outOfRangeRecordsCount = 0;

  for (const rec of records) {
    if (!rec.occurred_on) {
      continue;
    }
    const endIso = rec.ended_on && rec.ended_on >= rec.occurred_on ? rec.ended_on : rec.occurred_on;
    let spanDays: string[];
    try {
      spanDays = enumerateDaysInclusive(rec.occurred_on, endIso).slice(0, 31);
    } catch {
      continue;
    }

    let touchedSelectedWindow = false;
    const touchedMonthsForRecord = new Set<string>();

    for (const day of spanDays) {
      if (selectedDaySet.has(day)) {
        touchedSelectedWindow = true;
        coveredDaysSet.add(day);
        const mk = day.slice(0, 7);
        if (!monthCoveredDays.has(mk)) {
          monthCoveredDays.set(mk, new Set());
        }
        monthCoveredDays.get(mk)?.add(day);
        touchedMonthsForRecord.add(mk);
      }
    }

    if (touchedSelectedWindow) {
      inRangeRecordsCount += 1;
      for (const mk of touchedMonthsForRecord) {
        monthRecordCounts.set(mk, (monthRecordCounts.get(mk) ?? 0) + 1);
      }
    } else {
      outOfRangeRecordsCount += 1;
    }
  }

  const sortedCoveredDays = Array.from(coveredDaysSet).sort();
  const coveredStartDate = sortedCoveredDays[0] ?? null;
  const coveredEndDate = sortedCoveredDays[sortedCoveredDays.length - 1] ?? null;

  const months: MonthCoverageSummary[] = Array.from(monthSelectedDays.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, selectedDaysInMonth]) => {
      const coveredDaysInMonth = monthCoveredDays.get(monthKey)?.size ?? 0;
      const recordCount = monthRecordCounts.get(monthKey) ?? 0;
      return {
        monthKey,
        selectedDaysInMonth,
        coveredDaysInMonth,
        recordCount,
        hasData: recordCount > 0,
      };
    });

  const selectedDaysCount = allSelectedDays.length;
  const coveredDaysCount = sortedCoveredDays.length;
  const coverageRatio =
    selectedDaysCount > 0 ? Number((coveredDaysCount / selectedDaysCount).toFixed(4)) : 0;
  const coveredMonthsCount = months.filter((m) => m.hasData).length;
  const totalSelectedMonthsCount = months.length;

  let humanSummary: string;
  if (coveredDaysCount === 0) {
    humanSummary = `Selected review window spans ${selectedDaysCount} days (${selectedStartDate} to ${selectedEndDate}), with 0 dated records currently inside that range.`;
  } else {
    const missingMonths = months.filter((m) => !m.hasData).map((m) => m.monthKey);
    const missingClause =
      missingMonths.length > 0
        ? ` No uploaded records exist for ${missingMonths.length} of ${totalSelectedMonthsCount} selected month(s) (${missingMonths.slice(0, 6).join(", ")}${missingMonths.length > 6 ? "..." : ""}).`
        : " All selected calendar months have at least one record.";
    humanSummary = `Selected review window spans ${selectedDaysCount} days (${selectedStartDate} to ${selectedEndDate}). Available evidence covers ${coveredDaysCount} distinct day(s) across ${coveredMonthsCount} of ${totalSelectedMonthsCount} month(s) (${coveredStartDate} to ${coveredEndDate}).${missingClause}`;
  }

  return {
    selectedStartDate,
    selectedEndDate,
    coveredStartDate,
    coveredEndDate,
    selectedDaysCount,
    coveredDaysCount,
    coverageRatio,
    months,
    inRangeRecordsCount,
    outOfRangeRecordsCount,
    coveredMonthsCount,
    totalSelectedMonthsCount,
    humanSummary,
  };
}
