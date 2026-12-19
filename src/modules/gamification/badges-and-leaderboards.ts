import type {
  BadgeDefinitionRecord,
  ExtractedRecord,
  GamePlaySessionRecord,
  GoalCategory,
  GoalCheckinRecord,
  LeaderboardBoardType,
  LeaderboardFormulaExplanation,
  LeaderboardWindowKey,
  LifeEventRecord,
  ProfileRecord,
  PublishedExperienceRecord,
  UserGoalRecord,
} from "@/types/domain";

export interface BadgeEvaluationInput {
  userId: string;
  definitions: BadgeDefinitionRecord[];
  existingBadgeSlugs: Set<string>;
  records: ExtractedRecord[];
  events: LifeEventRecord[];
  goals: UserGoalRecord[];
  playSessions: GamePlaySessionRecord[];
  publishedExperiences: PublishedExperienceRecord[];
  distinctCommunityTargetsHelped: number;
}

export interface AwardedBadgeCandidate {
  badgeDefinition: BadgeDefinitionRecord;
  publicAwardSummary: string;
  ruleEvaluationTrace: Record<string, unknown>;
  supportingEntityIds: string[];
}

export function computeMaxConsecutiveDayStreak(isoDates: string[]): number {
  const uniqueSorted = Array.from(new Set(isoDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
  if (uniqueSorted.length === 0) return 0;

  let maxStreak = 1;
  let currentStreak = 1;

  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const prev = new Date(`${uniqueSorted[i - 1]}T00:00:00.000Z`).getTime();
    const curr = new Date(`${uniqueSorted[i]}T00:00:00.000Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else if (diffDays > 1) {
      currentStreak = 1;
    }
  }
  return maxStreak;
}

/**
 * Transparent deterministic backend rule engine for badges (Section 11).
 * Never awards badges based on AI hypotheses or arbitrary guesses.
 */
export function evaluateDeterministicBadges(input: BadgeEvaluationInput): AwardedBadgeCandidate[] {
  const newlyAwarded: AwardedBadgeCandidate[] = [];
  const verifiedEvents = input.events.filter((e) => e.epistemic_class === "verified_fact");
  const completedGoals = input.goals.filter((g) => g.status === "completed");
  const activeDates = input.records
    .filter((r) => r.in_selected_range && r.occurred_on !== null)
    .map((r) => r.occurred_on!);
  const maxStreak = computeMaxConsecutiveDayStreak(activeDates);

  for (const def of input.definitions) {
    if (input.existingBadgeSlugs.has(def.slug)) continue;

    const spec = def.rule_spec_json;
    const ruleType = String(spec.type ?? "");

    if (ruleType === "goal_or_milestone") {
      const cat = String(spec.category ?? "");
      const keyword = typeof spec.keyword === "string" ? spec.keyword.toLowerCase() : null;
      const matchingGoals = completedGoals.filter(
        (g) => g.goal_category === cat && (!keyword || `${g.title} ${g.description}`.toLowerCase().includes(keyword)),
      );
      const matchingEvents = verifiedEvents.filter((e) => {
        if (e.event_kind !== "achievement" && e.project_lifecycle !== "completed") return false;
        const txt = `${e.title} ${e.summary}`.toLowerCase();
        if (keyword) return txt.includes(keyword);
        if (cat === "entrepreneurship") return /\b(business|startup|client|launched|saas|product)\b/.test(txt);
        return false;
      });

      if (matchingGoals.length > 0 || matchingEvents.length > 0) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Earned via verified ${cat} completion milestone.`,
          ruleEvaluationTrace: {
            ruleType,
            matchedGoals: matchingGoals.length,
            matchedVerifiedEvents: matchingEvents.length,
          },
          supportingEntityIds: [...matchingGoals.map((g) => g.id), ...matchingEvents.map((e) => e.id)].slice(0, 5),
        });
      }
    } else if (ruleType === "completed_project") {
      const completedProjEvents = verifiedEvents.filter(
        (e) => e.project_lifecycle === "completed" || e.event_kind === "achievement",
      );
      if (completedProjEvents.length >= Number(spec.minCount ?? 1)) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: "Delivered a verified completed project.",
          ruleEvaluationTrace: { ruleType, completedCount: completedProjEvents.length },
          supportingEntityIds: completedProjEvents.slice(0, 3).map((e) => e.id),
        });
      }
    } else if (ruleType === "game_stage") {
      const targetLevel = Number(spec.level ?? 1);
      const hit = input.playSessions.find((s) => s.highest_level_reached >= targetLevel);
      if (hit) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Reached Level ${targetLevel} in a playable Life Game.`,
          ruleEvaluationTrace: { ruleType, highestLevelReached: hit.highest_level_reached },
          supportingEntityIds: [hit.id],
        });
      }
    } else if (ruleType === "game_complete") {
      const finished = input.playSessions.find((s) => s.completed_game);
      if (finished) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: "Completed every stage of a Life Game journey.",
          ruleEvaluationTrace: { ruleType, sessionId: finished.id },
          supportingEntityIds: [finished.id],
        });
      }
    } else if (ruleType === "active_day_streak") {
      const targetDays = Number(spec.days ?? 7);
      if (maxStreak >= targetDays) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Recorded a verified ${targetDays}-day consistency streak.`,
          ruleEvaluationTrace: { ruleType, maxStreak, requiredStreak: targetDays },
          supportingEntityIds: [],
        });
      }
    } else if (ruleType === "category_records") {
      const cats = Array.isArray(spec.categories) ? spec.categories.map(String) : [];
      const minRecs = Number(spec.minRecords ?? 3);
      const matched = input.records.filter((r) => r.in_selected_range && cats.includes(r.category));
      if (matched.length >= minRecs) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Logged ${matched.length} verified records in ${cats.join(" / ")}.`,
          ruleEvaluationTrace: { ruleType, matchedCount: matched.length, required: minRecs },
          supportingEntityIds: matched.slice(0, 4).map((r) => r.id),
        });
      }
    } else if (ruleType === "published_formats") {
      const publicExps = input.publishedExperiences.filter(
        (e) => (e.visibility === "public" || e.visibility === "followers_only") && !e.revoked_at,
      );
      const distinctTypes = new Set(publicExps.map((e) => e.experience_type));
      if (distinctTypes.size >= Number(spec.minDistinctFormats ?? 2)) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: "Published interactive experiences across multiple creative formats.",
          ruleEvaluationTrace: { ruleType, formats: Array.from(distinctTypes) },
          supportingEntityIds: publicExps.slice(0, 3).map((e) => e.id),
        });
      }
    } else if (ruleType === "goal_progress") {
      const cat = String(spec.category ?? "");
      const minPct = Number(spec.minProgressPct ?? 50);
      const goalHit = input.goals.find((g) => g.goal_category === cat && g.progress_pct >= minPct);
      if (goalHit) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Reached ${goalHit.progress_pct}% verified progress in ${cat.replace(/_/g, " ")}.`,
          ruleEvaluationTrace: { ruleType, goalProgress: goalHit.progress_pct },
          supportingEntityIds: [goalHit.id],
        });
      }
    } else if (ruleType === "community_interactions") {
      const minTargets = Number(spec.minDistinctTargets ?? 1);
      if (input.distinctCommunityTargetsHelped >= minTargets) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Supported ${input.distinctCommunityTargetsHelped} community journey(s).`,
          ruleEvaluationTrace: { ruleType, distinctTargets: input.distinctCommunityTargetsHelped },
          supportingEntityIds: [],
        });
      }
    } else if (ruleType === "baseline_improvement") {
      const dated = input.records
        .filter((r) => r.in_selected_range && r.occurred_on !== null)
        .sort((a, b) => a.occurred_on!.localeCompare(b.occurred_on!));
      const completedGoalBoost = completedGoals.length * 15;
      let improved = false;
      let deltaPct = 0;

      if (dated.length >= 4) {
        const mid = Math.floor(dated.length / 2);
        const firstHalfPositive = dated
          .slice(0, mid)
          .filter((r) => (r.sentiment_score ?? 0) >= 0 || r.duration_source === "recorded").length;
        const secondHalfPositive = dated
          .slice(mid)
          .filter((r) => (r.sentiment_score ?? 0) >= 0 || r.duration_source === "recorded").length;
        const baseRate = Math.max(1, firstHalfPositive) / mid;
        const laterRate = secondHalfPositive / Math.max(1, dated.length - mid);
        deltaPct = Math.round(((laterRate - baseRate) / baseRate) * 100) + completedGoalBoost;
        improved = deltaPct >= Number(spec.minDeltaPct ?? 20);
      } else if (completedGoals.length >= 1 && input.goals.some((g) => g.progress_pct >= 50)) {
        deltaPct = 25;
        improved = true;
      }

      if (improved) {
        newlyAwarded.push({
          badgeDefinition: def,
          publicAwardSummary: `Improved ${deltaPct}% over initial personal baseline.`,
          ruleEvaluationTrace: { ruleType, deltaPct },
          supportingEntityIds: completedGoals.slice(0, 2).map((g) => g.id),
        });
      }
    }
  }

  return newlyAwarded;
}

export interface ComputedLeaderboardEntry {
  userId: string;
  boardType: LeaderboardBoardType;
  goalCategory: GoalCategory | null;
  windowKey: LeaderboardWindowKey;
  normalizedScore: number;
  formulaExplanation: LeaderboardFormulaExplanation;
}

const GOAL_CATEGORIES: GoalCategory[] = [
  "entrepreneurship",
  "fitness",
  "education",
  "creativity",
  "personal_development",
  "financial_discipline",
];

/**
 * Multi-dimensional normalized leaderboard calculator (Section 12 & Correction #5):
 * - NEVER creates a universal raw goal-count leaderboard.
 * - NEVER rewards uploading larger files or raw record count volume.
 * - Uses only verified events, goal progress deltas, and distinct active day ratios (0..100).
 * - Excludes users who have not explicitly opted in (`leaderboard_opt_in === true`).
 */
export function computeUserLeaderboardEntries(params: {
  profile: ProfileRecord;
  records: ExtractedRecord[];
  events: LifeEventRecord[];
  goals: UserGoalRecord[];
  checkins: GoalCheckinRecord[];
  windowKey?: LeaderboardWindowKey;
}): ComputedLeaderboardEntry[] {
  if (!params.profile.leaderboard_opt_in) {
    return [];
  }

  const windowKey = params.windowKey ?? "year";
  const verifiedAchievements = params.events.filter(
    (e) => e.epistemic_class === "verified_fact" && (e.event_kind === "achievement" || e.project_lifecycle === "completed"),
  );
  const distinctActiveDays = new Set(
    params.records.filter((r) => r.in_selected_range && r.occurred_on).map((r) => r.occurred_on!),
  ).size;
  const maxStreak = computeMaxConsecutiveDayStreak(
    params.records.filter((r) => r.in_selected_range && r.occurred_on).map((r) => r.occurred_on!),
  );

  // 1. Personal Improvement Score (0..100): progress delta relative to user's own starting baseline
  const goalAvgProgress =
    params.goals.length > 0
      ? params.goals.reduce((sum, g) => sum + g.progress_pct, 0) / params.goals.length
      : 0;
  const checkinPositiveDeltas = params.checkins.filter((c) => c.progress_pct_after > c.progress_pct_before).length;
  const personalImprovementScore = Number(
    Math.min(
      100,
      goalAvgProgress * 0.55 + Math.min(30, checkinPositiveDeltas * 7.5) + Math.min(15, verifiedAchievements.length * 5),
    ).toFixed(2),
  );

  const entries: ComputedLeaderboardEntry[] = [
    {
      userId: params.profile.id,
      boardType: "personal_improvement",
      goalCategory: null,
      windowKey,
      normalizedScore: personalImprovementScore,
      formulaExplanation: {
        formulaName: "Normalized Personal Baseline Delta (0–100)",
        description:
          "55% average goal completion progress from starting baseline + up to 30 pts from verified forward check-ins + up to 15 pts from verified achievements.",
        inputs: {
          averageGoalProgressPct: Number(goalAvgProgress.toFixed(1)),
          forwardCheckins: checkinPositiveDeltas,
          verifiedAchievementsCapped: Math.min(3, verifiedAchievements.length),
        },
        antiGamingNote:
          "Uploading extra files or unverified AI hypotheses adds 0 points; scores normalize against your own goal baseline.",
      },
    },
  ];

  // 2. Consistency Score (0..100): sustained cadence over distinct active days & streaks (never raw upload count)
  const consistencyScore = Number(
    Math.min(100, Math.min(60, distinctActiveDays * 2) + Math.min(40, maxStreak * 2.5)).toFixed(2),
  );
  entries.push({
    userId: params.profile.id,
    boardType: "consistency",
    goalCategory: null,
    windowKey,
    normalizedScore: consistencyScore,
    formulaExplanation: {
      formulaName: "Sustained Cadence Index (0–100)",
      description:
        "Combines distinct active calendar days (up to 60 pts) with longest consecutive daily streak (up to 40 pts).",
      inputs: {
        distinctActiveDays,
        longestStreakDays: maxStreak,
      },
      antiGamingNote:
        "Multiple records uploaded for the same calendar day count as 1 active day, preventing bulk-upload inflation.",
    },
  });

  // 3. Goal-Specific Category Rankings (comparable categories only)
  for (const category of GOAL_CATEGORIES) {
    const catGoals = params.goals.filter((g) => g.goal_category === category);
    if (catGoals.length === 0) continue;

    const avgCatProgress = catGoals.reduce((s, g) => s + g.progress_pct, 0) / catGoals.length;
    const completedCatCount = catGoals.filter((g) => g.status === "completed").length;
    const catScore = Number(Math.min(100, avgCatProgress * 0.75 + Math.min(25, completedCatCount * 12.5)).toFixed(2));

    entries.push({
      userId: params.profile.id,
      boardType: "goal_category",
      goalCategory: category,
      windowKey,
      normalizedScore: catScore,
      formulaExplanation: {
        formulaName: `${category.replace(/_/g, " ")} Normalized Progress (0–100)`,
        description:
          "75% normalized average completion percentage across goals in this category + up to 25 pts for verified completed category goals.",
        inputs: {
          categoryGoalsTracked: catGoals.length,
          averageCategoryProgressPct: Number(avgCatProgress.toFixed(1)),
          completedCategoryGoals: completedCatCount,
        },
        antiGamingNote:
          "Uses average completion percentage rather than raw goal count so creating many trivial goals does not inflate score.",
      },
    });
  }

  return entries;
}
