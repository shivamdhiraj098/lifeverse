import type { ActivityCategory, ExtractedRecord, TimeInvestmentRecord } from "@/types/domain";

const ALL_CATEGORIES: ActivityCategory[] = [
  "work",
  "learning",
  "business",
  "personal_projects",
  "fitness",
  "relationships",
  "entertainment",
  "other",
];

export interface ComputedTimeInvestmentDraft {
  monthKey: string | null;
  category: ActivityCategory;
  recordedMinutes: number;
  estimatedMinutes: number;
  recordedSharePct: number | null;
  availabilityStatus: TimeInvestmentRecord["availability_status"];
  supportingRecordIds: string[];
}

/**
 * Computes time-investment rollups strictly adhering to Section 4.3:
 * - Separates recorded time from estimated time.
 * - Computes percentages ONLY when underlying recorded durations support them (>= 60 total recorded mins).
 * - Marks categories without duration records as `insufficient_data` with `recordedSharePct: null`.
 */
export function computeTimeInvestments(records: ExtractedRecord[]): ComputedTimeInvestmentDraft[] {
  const inRange = records.filter((r) => r.in_selected_range);
  const drafts: ComputedTimeInvestmentDraft[] = [];

  const buildBucketRollup = (subset: ExtractedRecord[], monthKey: string | null) => {
    const totalRecordedMins = subset
      .filter((r) => r.duration_source === "recorded" && r.duration_minutes !== null)
      .reduce((acc, r) => acc + (r.duration_minutes ?? 0), 0);

    const canComputePercentages = totalRecordedMins >= 60;

    for (const category of ALL_CATEGORIES) {
      const catRecords = subset.filter((r) => r.category === category);
      const recordedRecs = catRecords.filter((r) => r.duration_source === "recorded" && (r.duration_minutes ?? 0) > 0);
      const estimatedRecs = catRecords.filter(
        (r) => r.duration_source === "estimated" && (r.duration_minutes ?? 0) > 0,
      );

      const recordedMinutes = recordedRecs.reduce((sum, r) => sum + (r.duration_minutes ?? 0), 0);
      const estimatedMinutes = estimatedRecs.reduce((sum, r) => sum + (r.duration_minutes ?? 0), 0);

      let availabilityStatus: TimeInvestmentRecord["availability_status"];
      if (recordedMinutes > 0) {
        availabilityStatus = "verified_recorded";
      } else if (estimatedMinutes > 0) {
        availabilityStatus = "partially_estimated";
      } else {
        availabilityStatus = "insufficient_data";
      }

      const recordedSharePct =
        canComputePercentages && recordedMinutes > 0
          ? Number(((recordedMinutes / totalRecordedMins) * 100).toFixed(2))
          : null;

      drafts.push({
        monthKey,
        category,
        recordedMinutes,
        estimatedMinutes,
        recordedSharePct,
        availabilityStatus,
        supportingRecordIds: [...recordedRecs, ...estimatedRecs].map((r) => r.id),
      });
    }
  };

  // Full period rollup (monthKey = null)
  buildBucketRollup(inRange, null);

  // Per-month rollups
  const months = Array.from(
    new Set(inRange.map((r) => (r.occurred_on ? r.occurred_on.slice(0, 7) : null)).filter((m): m is string => Boolean(m))),
  ).sort();

  for (const mk of months) {
    const monthSubset = inRange.filter((r) => r.occurred_on?.startsWith(mk));
    buildBucketRollup(monthSubset, mk);
  }

  return drafts;
}
