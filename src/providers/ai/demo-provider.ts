import type {
  AIAnalysisOutput,
  AIProvider,
  AnalyzeHistoryInput,
  AskYourLifeInput,
  AskYourLifeOutput,
  BlueprintGenerationResult,
  GenerateBlueprintInput,
  GeneratePlannerInput,
  PlannerOutput,
} from "@/providers/ai/types";
import type {
  ActivityCategory,
  BlueprintLevel,
  BlueprintStage,
  ExtractedRecord,
  OverviewSlotKey,
} from "@/types/domain";
import {
  AIAnalysisStructuredOutputSchema,
  AskYourLifeStructuredOutputSchema,
  GameBlueprintSchema,
  PlannerStructuredOutputSchema,
} from "@/types/schemas";

const OVERVIEW_SLOTS: Array<{ key: OverviewSlotKey; label: string }> = [
  { key: "hardest_month", label: "Hardest Month" },
  { key: "happiest_period", label: "Happiest Period" },
  { key: "most_productive_period", label: "Most Productive Period" },
  { key: "least_productive_period", label: "Least Productive Period" },
  { key: "biggest_achievement", label: "Biggest Achievement" },
  { key: "biggest_challenge", label: "Biggest Challenge" },
  { key: "significant_turning_point", label: "Most Significant Turning Point" },
  { key: "most_time_consuming_activity", label: "Most Time-Consuming Activity" },
  { key: "important_projects", label: "Most Important Projects" },
  { key: "important_people", label: "Important People" },
  { key: "repeated_ambitions", label: "Repeated Ambitions" },
  { key: "abandoned_projects", label: "Abandoned Projects" },
  { key: "areas_of_improvement", label: "Areas of Improvement" },
  { key: "behavioral_patterns", label: "Major Behavioural Patterns" },
  { key: "skills_learned", label: "Skills Learned" },
];

function deterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return vec;

  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign;
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

function monthRangeDates(monthKey: string): { start: string; end: string } {
  const [yStr, mStr] = monthKey.split("-");
  const year = Number(yStr ?? "2026");
  const month = Number(mStr ?? "1");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

/**
 * Deterministic, rule-based local analysis engine used when `GEMINI_API_KEY` is not configured.
 * Strictly grounded in the user's actual uploaded records; never fabricates events or claims
 * live Gemini execution.
 */
export class DemoAIProvider implements AIProvider {
  public readonly source = "local_deterministic_demo" as const;
  public readonly isConfiguredForLiveAI = false;

  public async embedTexts(texts: string[]): Promise<number[][]> {
    return texts.map((t) => deterministicEmbedding(t));
  }

  public async analyzeHistory(input: AnalyzeHistoryInput): Promise<AIAnalysisOutput> {
    const inRange = input.records.filter((r) => r.in_selected_range);
    const missingNote =
      input.coverage.coveredMonthsCount < input.coverage.totalSelectedMonthsCount
        ? input.coverage.humanSummary
        : null;

    if (inRange.length === 0) {
      const emptyInsights = OVERVIEW_SLOTS.map((slot) => ({
        domain: "overview_slot" as const,
        slotKey: slot.key,
        headline: "Insufficient data",
        explanation: `No uploaded records fall inside ${input.period.selected_start_date} to ${input.period.selected_end_date} to evaluate ${slot.label.toLowerCase()}.`,
        relevantStartDate: null,
        relevantEndDate: null,
        epistemicClass: "verified_fact" as const,
        evidenceStrength: "insufficient_data" as const,
        missingInformation: input.coverage.humanSummary,
        supportingRecordIds: [],
      }));

      return AIAnalysisStructuredOutputSchema.parse({
        coverageAcknowledgment: `[Rule-Based Demo Analysis] ${input.coverage.humanSummary}`,
        events: [],
        insights: emptyInsights,
        entities: [],
      });
    }

    // Group records by month
    const byMonth = new Map<string, ExtractedRecord[]>();
    for (const rec of inRange) {
      const mk = rec.occurred_on ? rec.occurred_on.slice(0, 7) : "undated";
      if (mk === "undated") continue;
      const arr = byMonth.get(mk) ?? [];
      arr.push(rec);
      byMonth.set(mk, arr);
    }

    // Derive timeline events from concrete records
    const events: AIAnalysisOutput["events"] = [];
    const sortedRecords = [...inRange].sort((a, b) =>
      (a.occurred_on ?? "9999-12-31").localeCompare(b.occurred_on ?? "9999-12-31"),
    );

    for (const rec of sortedRecords.slice(0, 24)) {
      if (!rec.occurred_on) continue;
      const lower = rec.normalized_text.toLowerCase();
      let eventKind: AIAnalysisOutput["events"][number]["eventKind"] = "important_event";
      let projectLifecycle: AIAnalysisOutput["events"][number]["projectLifecycle"] = null;
      let significance = 55;

      if (/\b(turning point|decided to|pivoted|quit|changed priority|shifted focus|realized)\b/.test(lower)) {
        eventKind = "turning_point";
        significance = 88;
      } else if (/\b(launched|completed|achieved|won|graduated|delivered|shipped|finished|marathon)\b/.test(lower)) {
        eventKind = "achievement";
        projectLifecycle = rec.mentioned_projects.length > 0 ? "completed" : null;
        significance = 85;
      } else if (/\b(abandoned|dropped|stopped working on|shelved|gave up on)\b/.test(lower)) {
        eventKind = "project";
        projectLifecycle = "abandoned";
        significance = 70;
      } else if (/\b(postponed|someday|pushed back|delayed again|still haven't started)\b/.test(lower)) {
        eventKind = "project";
        projectLifecycle = "repeatedly_postponed";
        significance = 65;
      } else if (/\b(stressed|burnout|overwhelmed|failed|struggled|blocked|incident|hardest)\b/.test(lower)) {
        eventKind = "challenge";
        significance = 76;
      } else if (rec.mentioned_projects.length > 0) {
        eventKind = "project";
        projectLifecycle = "active";
        significance = 68;
      }

      const shortTitle = rec.normalized_text.split(/[.!?\n—-]/)[0]?.trim().slice(0, 90) || "Recorded Milestone";
      events.push({
        eventKind,
        projectLifecycle,
        title: shortTitle,
        summary: rec.normalized_text.slice(0, 420),
        startDate: rec.occurred_on,
        endDate: rec.ended_on,
        epistemicClass: "verified_fact",
        evidenceStrength: "high",
        missingInfoNote: missingNote,
        significanceScore: significance,
        supportingRecordIds: [rec.id],
      });
    }

    // Derive Mentioned Entities (People, Projects, Skills, Unpursued Goals)
    const personRecords = new Map<string, ExtractedRecord[]>();
    const projectRecords = new Map<string, ExtractedRecord[]>();
    const skillRecords = new Map<string, ExtractedRecord[]>();
    const postponedRecords: ExtractedRecord[] = [];

    for (const rec of inRange) {
      for (const person of rec.mentioned_people) {
        const list = personRecords.get(person) ?? [];
        list.push(rec);
        personRecords.set(person, list);
      }
      for (const proj of rec.mentioned_projects) {
        const list = projectRecords.get(proj) ?? [];
        list.push(rec);
        projectRecords.set(proj, list);
      }
      const skillMatch = rec.normalized_text.match(
        /\b(?:learned|studied|practiced|mastered)\s+([A-Za-z0-9+#.-]{2,28}(?:\s+[A-Za-z0-9+#.-]{2,20})?)/i,
      );
      if (skillMatch?.[1]) {
        const sk = skillMatch[1].trim();
        const list = skillRecords.get(sk) ?? [];
        list.push(rec);
        skillRecords.set(sk, list);
      }
      if (/\b(postponed|someday|never started|want to start|kept delaying|wish i started)\b/i.test(rec.normalized_text)) {
        postponedRecords.push(rec);
      }
    }

    const entities: AIAnalysisOutput["entities"] = [];

    // Section 3 rule: Do NOT infer relationship importance from mention frequency alone; require qualitative support/milestone context
    for (const [person, recs] of personRecords.entries()) {
      const supportRecs = recs.filter((r) =>
        /\b(helped|supported|mentor|encouraged|launched|celebrated|turning point|feedback|paired|together)\b/i.test(
          r.normalized_text,
        ),
      );
      const roleSummary =
        supportRecs.length > 0
          ? `Connected to ${supportRecs.length} documented support or milestone event(s), including: "${supportRecs[0]?.normalized_text.slice(0, 140)}".`
          : `Mentioned in ${recs.length} activity record(s); available logs do not specify deeper relationship quality beyond shared presence.`;
      entities.push({
        entityType: "person",
        name: person,
        mentionCount: recs.length,
        lifecycleState: null,
        qualitativeRoleSummary: roleSummary,
        epistemicClass: supportRecs.length > 0 ? "verified_fact" : "interpretation",
        supportingRecordIds: recs.map((r) => r.id),
      });
    }

    for (const [project, recs] of projectRecords.entries()) {
      const joined = recs.map((r) => r.normalized_text).join(" ");
      const lifecycle: "completed" | "abandoned" | "ongoing" = /\b(abandoned|dropped|shelved|stopped)\b/i.test(joined)
        ? "abandoned"
        : /\b(launched|completed|shipped|delivered|finished)\b/i.test(joined)
          ? "completed"
          : "ongoing";
      entities.push({
        entityType: "project",
        name: project,
        mentionCount: recs.length,
        lifecycleState: lifecycle,
        qualitativeRoleSummary: `Project "${project}" has ${recs.length} record(s) and is classified as ${lifecycle} based on recorded status notes.`,
        epistemicClass: "verified_fact",
        supportingRecordIds: recs.map((r) => r.id),
      });
    }

    for (const [skill, recs] of skillRecords.entries()) {
      entities.push({
        entityType: "skill",
        name: skill,
        mentionCount: recs.length,
        lifecycleState: "ongoing",
        qualitativeRoleSummary: `Explicitly referenced in learning logs (${recs.length} record(s)).`,
        epistemicClass: "verified_fact",
        supportingRecordIds: recs.map((r) => r.id),
      });
    }

    if (postponedRecords.length > 0) {
      entities.push({
        entityType: "unpursued_goal",
        name: postponedRecords[0]?.normalized_text.slice(0, 75) ?? "Postponed Ambition",
        mentionCount: postponedRecords.length,
        lifecycleState: "never_pursued",
        qualitativeRoleSummary: `Mentioned across ${postponedRecords.length} record(s) as delayed or postponed without completion evidence.`,
        epistemicClass: "interpretation",
        supportingRecordIds: postponedRecords.map((r) => r.id),
      });
    }

    // Build all 15 Dashboard overview insights with strict "Insufficient data" fallback
    const insights: AIAnalysisOutput["insights"] = [];

    // Month stress / happiness / productivity scoring
    const monthStats = Array.from(byMonth.entries()).map(([mk, recs]) => {
      const stressRecs = recs.filter(
        (r) =>
          (r.sentiment_score !== null && r.sentiment_score < 0) ||
          /\b(stressed|stressful|burnout|overwhelmed|exhausted|struggled|anxious|hardest)\b/i.test(r.normalized_text),
      );
      const happyRecs = recs.filter(
        (r) =>
          (r.sentiment_score !== null && r.sentiment_score > 0) ||
          /\b(happy|proud|excited|grateful|celebrated|great|breakthrough|energized)\b/i.test(r.normalized_text),
      );
      const recordedMinutes = recs
        .filter((r) => r.duration_source === "recorded")
        .reduce((sum, r) => sum + (r.duration_minutes ?? 0), 0);
      const productiveRecs = recs.filter((r) =>
        /\b(shipped|completed|launched|delivered|finished|built|solved|milestone)\b/i.test(r.normalized_text),
      );
      return {
        monthKey: mk,
        recs,
        stressRecs,
        happyRecs,
        recordedMinutes,
        productiveCount: productiveRecs.length * 2 + Math.floor(recordedMinutes / 120),
        productiveRecs: productiveRecs.length > 0 ? productiveRecs : recs,
      };
    });

    const addSlot = (
      slotKey: OverviewSlotKey,
      candidate: {
        headline: string;
        explanation: string;
        startDate: string | null;
        endDate: string | null;
        epistemicClass: "verified_fact" | "interpretation" | "hypothesis";
        evidenceStrength: "high" | "medium" | "low" | "insufficient_data";
        records: ExtractedRecord[];
      } | null,
    ) => {
      if (!candidate || candidate.records.length === 0) {
        insights.push({
          domain: "overview_slot",
          slotKey,
          headline: "Insufficient data",
          explanation: "Uploaded records in the selected window do not contain direct evidence for this insight.",
          relevantStartDate: null,
          relevantEndDate: null,
          epistemicClass: "verified_fact",
          evidenceStrength: "insufficient_data",
          missingInformation: missingNote ?? "Upload journals, project logs, or activity exports covering this dimension.",
          supportingRecordIds: [],
        });
        return;
      }
      insights.push({
        domain: "overview_slot",
        slotKey,
        headline: candidate.headline,
        explanation: candidate.explanation,
        relevantStartDate: candidate.startDate,
        relevantEndDate: candidate.endDate,
        epistemicClass: candidate.epistemicClass,
        evidenceStrength: candidate.evidenceStrength,
        missingInformation: missingNote,
        supportingRecordIds: candidate.records.slice(0, 6).map((r) => r.id),
      });
    };

    const hardest = [...monthStats].sort((a, b) => b.stressRecs.length - a.stressRecs.length)[0];
    addSlot(
      "hardest_month",
      hardest && hardest.stressRecs.length > 0
        ? {
            headline: `${hardest.monthKey} (${hardest.stressRecs.length} stress/challenge record(s))`,
            explanation: `Records in ${hardest.monthKey} contain the highest concentration of documented stress or obstacles in the available dataset.`,
            startDate: monthRangeDates(hardest.monthKey).start,
            endDate: monthRangeDates(hardest.monthKey).end,
            epistemicClass: "interpretation",
            evidenceStrength: hardest.stressRecs.length >= 2 ? "high" : "medium",
            records: hardest.stressRecs,
          }
        : null,
    );

    const happiest = [...monthStats].sort((a, b) => b.happyRecs.length - a.happyRecs.length)[0];
    addSlot(
      "happiest_period",
      happiest && happiest.happyRecs.length > 0
        ? {
            headline: `${happiest.monthKey} (${happiest.happyRecs.length} positive milestone/joy record(s))`,
            explanation: `Positive sentiment and fulfillment notes peaked during ${happiest.monthKey} based on uploaded reflections.`,
            startDate: monthRangeDates(happiest.monthKey).start,
            endDate: monthRangeDates(happiest.monthKey).end,
            epistemicClass: "interpretation",
            evidenceStrength: happiest.happyRecs.length >= 2 ? "high" : "medium",
            records: happiest.happyRecs,
          }
        : null,
    );

    const mostProd = [...monthStats].sort((a, b) => b.productiveCount - a.productiveCount)[0];
    addSlot(
      "most_productive_period",
      mostProd && mostProd.productiveCount > 0
        ? {
            headline: `${mostProd.monthKey} (${mostProd.recs.length} active record(s))`,
            explanation: `${mostProd.monthKey} combined the highest recorded output and completion milestones across the covered period.`,
            startDate: monthRangeDates(mostProd.monthKey).start,
            endDate: monthRangeDates(mostProd.monthKey).end,
            epistemicClass: "interpretation",
            evidenceStrength: mostProd.recs.length >= 2 ? "high" : "medium",
            records: mostProd.productiveRecs,
          }
        : null,
    );

    const leastProd =
      monthStats.length >= 2 ? [...monthStats].sort((a, b) => a.productiveCount - b.productiveCount)[0] : undefined;
    addSlot(
      "least_productive_period",
      leastProd
        ? {
            headline: `${leastProd.monthKey} (lowest documented output among covered months)`,
            explanation: `Among months with uploaded data, ${leastProd.monthKey} had the fewest recorded completions (${leastProd.recs.length} record(s)). Lower record volume may also reflect lighter logging.`,
            startDate: monthRangeDates(leastProd.monthKey).start,
            endDate: monthRangeDates(leastProd.monthKey).end,
            epistemicClass: "hypothesis",
            evidenceStrength: "low",
            records: leastProd.recs,
          }
        : null,
    );

    const achievementRecs = inRange.filter((r) =>
      /\b(launched|completed|achieved|won|delivered|shipped|finished|marathon|graduated|milestone)\b/i.test(
        r.normalized_text,
      ),
    );
    addSlot(
      "biggest_achievement",
      achievementRecs[0]
        ? {
            headline: achievementRecs[0].normalized_text.slice(0, 110),
            explanation: `Directly documented completion/achievement across ${achievementRecs.length} supporting record(s).`,
            startDate: achievementRecs[0].occurred_on,
            endDate: achievementRecs[0].ended_on,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: achievementRecs,
          }
        : null,
    );

    const challengeRecs = inRange.filter((r) =>
      /\b(stressed|burnout|overwhelmed|failed|struggled|blocked|hardest|obstacle|challenge)\b/i.test(r.normalized_text),
    );
    addSlot(
      "biggest_challenge",
      challengeRecs[0]
        ? {
            headline: challengeRecs[0].normalized_text.slice(0, 110),
            explanation: `Explicitly documented difficulty or setback identified in ${challengeRecs.length} uploaded record(s).`,
            startDate: challengeRecs[0].occurred_on,
            endDate: challengeRecs[0].ended_on,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: challengeRecs,
          }
        : null,
    );

    const turningRecs = inRange.filter((r) =>
      /\b(turning point|decided to|pivoted|changed priority|shifted focus|realized|quit|started)\b/i.test(
        r.normalized_text,
      ),
    );
    addSlot(
      "significant_turning_point",
      turningRecs[0]
        ? {
            headline: turningRecs[0].normalized_text.slice(0, 110),
            explanation: `Marks an explicit shift in focus or decision documented on ${turningRecs[0].occurred_on ?? "an undated entry"}.`,
            startDate: turningRecs[0].occurred_on,
            endDate: turningRecs[0].ended_on,
            epistemicClass: "interpretation",
            evidenceStrength: "medium",
            records: turningRecs,
          }
        : null,
    );

    // Time-consuming activity strictly from recorded durations
    const recordedByCat = new Map<ActivityCategory, { mins: number; recs: ExtractedRecord[] }>();
    for (const rec of inRange) {
      if (rec.duration_source === "recorded" && rec.duration_minutes) {
        const cur = recordedByCat.get(rec.category) ?? { mins: 0, recs: [] };
        cur.mins += rec.duration_minutes;
        cur.recs.push(rec);
        recordedByCat.set(rec.category, cur);
      }
    }
    const topTimeCat = Array.from(recordedByCat.entries()).sort((a, b) => b[1].mins - a[1].mins)[0];
    addSlot(
      "most_time_consuming_activity",
      topTimeCat
        ? {
            headline: `${topTimeCat[0].replace(/_/g, " ").toUpperCase()} (${(topTimeCat[1].mins / 60).toFixed(1)} recorded hrs)`,
            explanation: `Based strictly on ${topTimeCat[1].recs.length} record(s) with explicit recorded durations.`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: topTimeCat[1].recs,
          }
        : null,
    );

    const allProjectRecs = Array.from(projectRecords.entries());
    addSlot(
      "important_projects",
      allProjectRecs.length > 0
        ? {
            headline: allProjectRecs.map(([name]) => name).slice(0, 3).join(", "),
            explanation: `${allProjectRecs.length} named project(s) tracked across uploaded logs.`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: allProjectRecs.flatMap(([, r]) => r),
          }
        : null,
    );

    const qualifiedPeople = Array.from(personRecords.entries()).filter(([, recs]) =>
      recs.some((r) =>
        /\b(helped|supported|mentor|encouraged|launched|celebrated|turning point|feedback|paired|together)\b/i.test(
          r.normalized_text,
        ),
      ),
    );
    addSlot(
      "important_people",
      qualifiedPeople.length > 0
        ? {
            headline: qualifiedPeople.map(([name]) => name).slice(0, 4).join(", "),
            explanation: `Identified through documented support, collaboration, or turning-point events (not raw mention count alone).`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: qualifiedPeople.flatMap(([, r]) => r),
          }
        : null,
    );

    addSlot(
      "repeated_ambitions",
      postponedRecords.length > 0
        ? {
            headline: postponedRecords[0]?.normalized_text.slice(0, 105) ?? "Postponed goal",
            explanation: `${postponedRecords.length} record(s) mention delayed or unpursued ambitions.`,
            startDate: postponedRecords[0]?.occurred_on ?? null,
            endDate: postponedRecords[postponedRecords.length - 1]?.occurred_on ?? null,
            epistemicClass: "interpretation",
            evidenceStrength: "medium",
            records: postponedRecords,
          }
        : null,
    );

    const abandonedProjs = entities.filter((e) => e.entityType === "project" && e.lifecycleState === "abandoned");
    const abandonedRecs = inRange.filter((r) =>
      /\b(abandoned|dropped|shelved|stopped working on|gave up)\b/i.test(r.normalized_text),
    );
    addSlot(
      "abandoned_projects",
      abandonedRecs.length > 0
        ? {
            headline:
              abandonedProjs.length > 0
                ? abandonedProjs.map((p) => p.name).join(", ")
                : abandonedRecs[0]!.normalized_text.slice(0, 100),
            explanation: `Documented as paused indefinitely or abandoned in ${abandonedRecs.length} record(s).`,
            startDate: abandonedRecs[0]!.occurred_on,
            endDate: null,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: abandonedRecs,
          }
        : null,
    );

    addSlot(
      "areas_of_improvement",
      challengeRecs.length > 0 || postponedRecords.length > 0
        ? {
            headline:
              postponedRecords.length > 0
                ? "Follow-through on postponed goals & workload pacing"
                : "Pacing during high-pressure delivery periods",
            explanation: `Derived from ${challengeRecs.length} challenge record(s) and ${postponedRecords.length} postponed-goal note(s).`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "interpretation",
            evidenceStrength: "medium",
            records: [...challengeRecs, ...postponedRecords],
          }
        : null,
    );

    addSlot(
      "behavioral_patterns",
      inRange.length >= 3
        ? {
            headline: `Consistent logging across ${input.coverage.coveredDaysCount} day(s) with strongest focus on ${(topTimeCat?.[0] ?? inRange[0]!.category).replace(/_/g, " ")}`,
            explanation: `Evidence-backed observation across ${inRange.length} in-range record(s); positive outcomes frequently co-occur with structured time blocks or peer support.`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "interpretation",
            evidenceStrength: "medium",
            records: inRange.slice(0, 5),
          }
        : null,
    );

    const skillEntries = Array.from(skillRecords.entries());
    addSlot(
      "skills_learned",
      skillEntries.length > 0
        ? {
            headline: skillEntries.map(([s]) => s).slice(0, 4).join(", "),
            explanation: `Explicitly mentioned in ${skillEntries.reduce((n, [, r]) => n + r.length, 0)} learning/practice record(s).`,
            startDate: input.coverage.coveredStartDate,
            endDate: input.coverage.coveredEndDate,
            epistemicClass: "verified_fact",
            evidenceStrength: "high",
            records: skillEntries.flatMap(([, r]) => r),
          }
        : null,
    );

    return AIAnalysisStructuredOutputSchema.parse({
      coverageAcknowledgment: `[Rule-Based Demo Analysis] ${input.coverage.humanSummary}`,
      events,
      insights,
      entities,
    });
  }

  public async answerHistoryQuestion(input: AskYourLifeInput): Promise<AskYourLifeOutput> {
    const q = input.question.toLowerCase();
    const usableInsights = input.relevantInsights.filter((i) => i.evidence_strength !== "insufficient_data");
    const coverageGapNote =
      input.period.coverage_ratio < 0.85
        ? `Coverage note: Your selected review period spans ${input.period.selected_start_date} to ${input.period.selected_end_date} (${input.period.selected_days_count} days), while uploaded evidence covers ${input.period.covered_days_count} distinct day(s).`
        : null;

    if (input.retrievedRecords.length === 0 && usableInsights.length === 0) {
      return AskYourLifeStructuredOutputSchema.parse({
        answerMarkdown:
          "**Insufficient Evidence in Uploaded History**\n\nI could not find uploaded records or verified dashboard insights matching your question in the selected period. Upload journals, calendar exports, or CSV logs covering those dates to unlock evidence-backed answers.",
        verifiedFacts: [],
        interpretations: [],
        hypotheses: [],
        missingDataNote:
          coverageGapNote ??
          "No matching records exist in your private evidence vault for the dates or topic asked.",
        missingDataAcknowledged: true,
        citedRecordIds: [],
        citedInsightIds: [],
      });
    }

    const verifiedFacts = input.retrievedRecords.slice(0, 5).map(
      (r) => `${r.occurred_on ?? "Undated"} [${r.category.replace(/_/g, " ")}]: ${r.normalized_text.slice(0, 180)}`,
    );

    const interpretations = usableInsights
      .slice(0, 3)
      .map((ins) => `${ins.slot_key.replace(/_/g, " ")}: ${ins.headline} — ${ins.explanation.slice(0, 180)}`);

    const hypotheses: string[] = [];
    if (/\b(why|improve|next year|mistake|should i)\b/.test(q)) {
      hypotheses.push(
        "Unlogged weeks between recorded entries may also have contributed to workload shifts, which cannot be confirmed without records from those dates.",
      );
    }

    const bulletFacts = verifiedFacts.map((f) => `- ${f}`).join("\n");
    const bulletInterps =
      interpretations.length > 0
        ? `\n\n**Dashboard & Pattern Interpretations:**\n${interpretations.map((i) => `- ${i}`).join("\n")}`
        : "";
    const missingSection = coverageGapNote ? `\n\n> **Data Coverage Note:** ${coverageGapNote}` : "";

    const answerMarkdown = [
      `*(Rule-Based Local Retrieval — configure \`GEMINI_API_KEY\` for live Gemini conversational synthesis)*`,
      `\n**Verified Records Retrieved (${input.retrievedRecords.length}):**\n${bulletFacts || "- None directly matched."}`,
      bulletInterps,
      missingSection,
    ]
      .filter(Boolean)
      .join("\n");

    return AskYourLifeStructuredOutputSchema.parse({
      answerMarkdown,
      verifiedFacts,
      interpretations,
      hypotheses,
      missingDataNote: coverageGapNote,
      missingDataAcknowledged: Boolean(coverageGapNote) || input.retrievedRecords.length < 2,
      citedRecordIds: input.retrievedRecords.slice(0, 6).map((r) => r.id),
      citedInsightIds: usableInsights.slice(0, 3).map((i) => i.id),
    });
  }

  public async generateNextYearPlan(input: GeneratePlannerInput): Promise<PlannerOutput> {
    const bySlot = new Map(input.insights.map((i) => [i.slot_key, i]));
    const firstRecId = input.records[0]?.id;
    const defaultRecIds = firstRecId ? [firstRecId] : [];

    const postponed = bySlot.get("repeated_ambitions");
    const abandoned = bySlot.get("abandoned_projects");
    const hardest = bySlot.get("hardest_month");
    const achievement = bySlot.get("biggest_achievement");
    const productive = bySlot.get("most_productive_period");
    const improvement = bySlot.get("areas_of_improvement");

    const recommendations: PlannerOutput["recommendations"] = [];

    // START
    if (postponed && postponed.evidence_strength !== "insufficient_data") {
      recommendations.push({
        actionBucket: "START",
        title: `Convert "${postponed.headline.slice(0, 65)}" into a scheduled milestone`,
        explanation: "This ambition appeared in your uploaded logs as postponed without a committed execution block.",
        historicalEvidenceSummary: postponed.explanation,
        whyItMatters: "Recurring unstarted goals create cognitive drag until given a concrete start date or consciously retired.",
        suggestedAction: "Commit to a 90-minute weekly block for the first 4 weeks and define one shippable milestone.",
        suggestedTimeframe: "Next 30 days",
        epistemicClass: "interpretation",
        supportingInsightIds: [postponed.id],
        supportingRecordIds: defaultRecIds,
      });
    } else {
      recommendations.push({
        actionBucket: "START",
        title: "Add structured weekly time & reflection check-ins across uncovered months",
        explanation: `Your uploaded history currently covers ${input.period.covered_days_count} of ${input.period.selected_days_count} selected days.`,
        historicalEvidenceSummary: `Evidence coverage ratio is ${(input.period.coverage_ratio * 100).toFixed(1)}% of the selected review window.`,
        whyItMatters: "Consistent weekly records reveal burnout triggers and productive habits before an entire quarter slips by.",
        suggestedAction: "Log a 5-minute Friday summary capturing top achievement, main blocker, and hours on top priority.",
        suggestedTimeframe: "Weekly starting next Monday",
        epistemicClass: "verified_fact",
        supportingInsightIds: [],
        supportingRecordIds: defaultRecIds,
      });
    }

    // STOP
    if (abandoned && abandoned.evidence_strength !== "insufficient_data") {
      recommendations.push({
        actionBucket: "STOP",
        title: `Stop opening parallel side initiatives before closing active projects (${abandoned.headline.slice(0, 45)})`,
        explanation: "Your records document projects that were started and later shelved or abandoned.",
        historicalEvidenceSummary: abandoned.explanation,
        whyItMatters: "Splitting focus across overlapping unfinished projects diluted momentum during peak months.",
        suggestedAction: "Enforce a strict work-in-progress cap of 1 active personal project at a time.",
        suggestedTimeframe: "Immediate — Q1",
        epistemicClass: "interpretation",
        supportingInsightIds: [abandoned.id],
        supportingRecordIds: defaultRecIds,
      });
    } else if (hardest && hardest.evidence_strength !== "insufficient_data") {
      recommendations.push({
        actionBucket: "STOP",
        title: `Stop stacking unbuffered commitments like those recorded in ${hardest.headline.slice(0, 40)}`,
        explanation: "Your highest-stress period coincided with dense back-to-back obligations and challenges.",
        historicalEvidenceSummary: hardest.explanation,
        whyItMatters: "Protecting recovery buffers prevents avoidable burnout spikes.",
        suggestedAction: "Reserve one unscheduled buffer afternoon each week during major delivery sprints.",
        suggestedTimeframe: "Next quarter",
        epistemicClass: "interpretation",
        supportingInsightIds: [hardest.id],
        supportingRecordIds: defaultRecIds,
      });
    } else {
      recommendations.push({
        actionBucket: "STOP",
        title: "Stop tracking activities without recording approximate focus duration",
        explanation: "Several uploaded entries lacked recorded hours, limiting time-allocation visibility.",
        historicalEvidenceSummary: `${input.records.filter((r) => r.duration_source === "unavailable").length} of ${input.records.length} record(s) had no recorded time duration.`,
        whyItMatters: "Verified time data makes it clear where your energy actually goes.",
        suggestedAction: "Include hours or minutes on major work, learning, and project sessions.",
        suggestedTimeframe: "Starting this week",
        epistemicClass: "verified_fact",
        supportingInsightIds: [],
        supportingRecordIds: defaultRecIds,
      });
    }

    // CONTINUE
    if (achievement && achievement.evidence_strength !== "insufficient_data") {
      recommendations.push({
        actionBucket: "CONTINUE",
        title: `Continue the execution habits behind "${achievement.headline.slice(0, 60)}"`,
        explanation: "Your history confirms you deliver strong results when focused on concrete, verifiable milestones.",
        historicalEvidenceSummary: achievement.explanation,
        whyItMatters: "Compounding proven strengths yields higher returns than reinventing your workflow.",
        suggestedAction: "Replicate the cadence and support structure from your top milestone on your next flagship goal.",
        suggestedTimeframe: "Ongoing across next 6 months",
        epistemicClass: "verified_fact",
        supportingInsightIds: [achievement.id, ...(productive ? [productive.id] : [])],
        supportingRecordIds: defaultRecIds,
      });
    } else {
      recommendations.push({
        actionBucket: "CONTINUE",
        title: "Continue documenting concrete milestones and lessons learned",
        explanation: `You captured ${input.records.length} structured evidence record(s) in this review period.`,
        historicalEvidenceSummary: `Verified records span ${input.period.covered_start_date ?? "undated"} to ${input.period.covered_end_date ?? "undated"}.`,
        whyItMatters: "Written evidence anchors self-improvement in reality rather than guesswork.",
        suggestedAction: "Maintain your personal log cadence and review your timeline monthly.",
        suggestedTimeframe: "Monthly",
        epistemicClass: "verified_fact",
        supportingInsightIds: [],
        supportingRecordIds: defaultRecIds,
      });
    }

    // IMPROVE
    recommendations.push({
      actionBucket: "IMPROVE",
      title:
        improvement && improvement.evidence_strength !== "insufficient_data"
          ? `Improve ${improvement.headline.slice(0, 80)}`
          : "Improve balance across under-documented life categories",
      explanation:
        improvement && improvement.evidence_strength !== "insufficient_data"
          ? improvement.explanation
          : "Balancing deep work with health, learning, and relationships sustains long-term growth.",
      historicalEvidenceSummary:
        hardest && hardest.evidence_strength !== "insufficient_data"
          ? `Informed by challenge patterns observed in ${hardest.headline}.`
          : `Based on ${input.records.length} analyzed record(s) across the review window.`,
      whyItMatters: "Targeted adjustments to recurring bottlenecks unlock sustainable personal growth.",
      suggestedAction: "Set one measurable monthly checkpoint and review progress in your Goal Tracker.",
      suggestedTimeframe: "Next 90 days",
      epistemicClass: "interpretation",
      supportingInsightIds: improvement ? [improvement.id] : [],
      supportingRecordIds: defaultRecIds,
    });

    return PlannerStructuredOutputSchema.parse({ recommendations });
  }

  public async generateGameBlueprint(input: GenerateBlueprintInput): Promise<BlueprintGenerationResult> {
    const evidenceLinks: BlueprintGenerationResult["evidenceLinks"] = [];
    const levelCount = Math.max(1, Math.min(6, input.desiredLevelCount));
    const stagesPerLevel = Math.max(1, Math.min(3, input.stagesPerLevel));
    const dateRangeLabel = `${input.period.selected_start_date} → ${input.period.selected_end_date}`;

    if (input.gameMode === "goal_quest") {
      const goalText = input.goalStatement?.trim() || input.period.optional_goal_input?.trim() || "Achieve Next Milestone";
      const hasHistoricalEvidence = input.events.length > 0 || input.records.length > 0;
      const presets: BlueprintStage["platformPreset"][] = [
        "flat_sprint",
        "stepping_stones",
        "bridge_crossing",
        "summit_climb",
      ];

      const goalLevels: BlueprintLevel[] = Array.from({ length: Math.min(levelCount, 4) }, (_, idx) => {
        const lvlNum = idx + 1;
        const levelTitles = [
          "Starting Baseline",
          "First Milestones & Allies",
          "Projected Obstacles",
          "Final Objective Summit",
        ];
        const isHypotheticalLevel = idx >= 1 || !hasHistoricalEvidence;
        const anchorEvent = input.events[idx % Math.max(1, input.events.length)];

        const stages: BlueprintStage[] = Array.from({ length: stagesPerLevel }, (__, sIdx) => {
          const stageId = `gq-l${lvlNum}-s${sIdx + 1}`;
          if (anchorEvent && idx === 0) {
            evidenceLinks.push({
              blueprintNodeId: stageId,
              lifeEventId: anchorEvent.id,
              extractedRecordId: null,
            });
          }
          return {
            id: stageId,
            stageNumber: sIdx + 1,
            title:
              idx === 0 && anchorEvent
                ? `Grounded Start: ${anchorEvent.title.slice(0, 60)}`
                : `${levelTitles[idx] ?? "Quest Stage"} ${sIdx + 1}${isHypotheticalLevel ? " (Hypothetical)" : ""}`,
            narrativeSummary:
              idx === 0 && hasHistoricalEvidence
                ? `Personalized from your recorded history (${input.period.covered_days_count} covered days) toward: ${goalText}.`
                : `Hypothetical milestone projected along your path to "${goalText}".`,
            dateLabel: idx === 0 ? "Current Baseline" : `Projected Milestone ${lvlNum}.${sIdx + 1}`,
            isHypothetical: isHypotheticalLevel,
            platformPreset: presets[(idx + sIdx) % presets.length]!,
            npcs:
              input.entities.filter((e) => e.entity_type === "person")[0] && idx === 1
                ? [
                    {
                      id: `${stageId}-npc-1`,
                      name: input.entities.filter((e) => e.entity_type === "person")[0]!.name,
                      roleLabel: "Historical Supporter",
                      dialogue: `You proved your grit before—keep pushing toward ${goalText.slice(0, 60)}!`,
                      xPct: 32,
                    },
                  ]
                : [],
            obstacles: [
              {
                id: `${stageId}-obs-1`,
                kind: idx % 2 === 0 ? "doubt_cloud" : "deadline_block",
                label: isHypotheticalLevel ? "Hypothetical Consistency Dip" : "Recorded Pacing Bottleneck",
                overcomeTip: "Break the objective into small weekly checkpoints.",
                isHypothetical: isHypotheticalLevel,
                xPct: 54,
              },
            ],
            collectibles: [
              {
                id: `${stageId}-col-1`,
                kind: idx === Math.min(levelCount, 4) - 1 ? "badge_token" : "milestone_star",
                label: idx === Math.min(levelCount, 4) - 1 ? `Goal Unlocked: ${goalText.slice(0, 40)}` : `Quest Step ${lvlNum}.${sIdx + 1}`,
                storyNote: isHypotheticalLevel
                  ? "Hypothetical future checkpoint on your Goal Quest."
                  : "Grounded in your verified historical starting baseline.",
                isHypothetical: isHypotheticalLevel,
                xPct: 72,
                yOffset: 48,
              },
            ],
            checkpointTitle: `Quest Checkpoint ${lvlNum}.${sIdx + 1}`,
            checkpointReflection: `Progress toward: ${goalText}`,
          };
        });

        return {
          id: `gq-level-${lvlNum}`,
          levelNumber: lvlNum,
          archetype: "goal_horizon",
          title: `Level ${lvlNum}: ${levelTitles[idx] ?? "Horizon"}`,
          subtitle: isHypotheticalLevel ? "Hypothetical Future Path" : "Personal History Baseline",
          stages,
        };
      });

      const blueprint = GameBlueprintSchema.parse({
        schemaVersion: 1,
        gameMode: "goal_quest",
        title: input.customTitle?.trim() || `Goal Quest: ${goalText.slice(0, 70)}`,
        subtitle: "An independent playable projection of your next goal journey",
        dateRangeLabel,
        themeId: input.themeId,
        goalStatement: goalText,
        character: input.character,
        controlsHint: "Move: Arrow Keys / A-D · Jump: Space / W · Pause: P · Touch controls below on mobile",
        levels: goalLevels,
      });

      return { blueprint, evidenceLinks };
    }

    // Primary Option A: Playable 2D Life Game strictly grounded in uploaded history
    const archetypes: Array<{
      archetype: BlueprintLevel["archetype"];
      title: string;
      subtitle: string;
      filter: (e: AnalyzeHistoryEventLike) => boolean;
    }> = [
      {
        archetype: "beginning",
        title: "Level 1: The Beginning",
        subtitle: "Where this chapter started",
        filter: () => true,
      },
      {
        archetype: "people",
        title: "Level 2: Allies & People",
        subtitle: "People connected to key moments",
        filter: () => true,
      },
      {
        archetype: "obstacles",
        title: "Level 3: The Obstacles",
        subtitle: "Challenges faced along the road",
        filter: (e) => e.event_kind === "challenge" || e.project_lifecycle === "abandoned",
      },
      {
        archetype: "achievements",
        title: "Level 4: The Achievements",
        subtitle: "Milestones & skills unlocked",
        filter: (e) => e.event_kind === "achievement" || e.project_lifecycle === "completed",
      },
      {
        archetype: "turning_point",
        title: "Level 5: The Turning Point",
        subtitle: "Decisions that reshaped the journey",
        filter: (e) => e.event_kind === "turning_point" || e.event_kind === "major_decision",
      },
      {
        archetype: "achievements",
        title: "Level 6: Forward Momentum",
        subtitle: "Carrying lessons into the next chapter",
        filter: () => true,
      },
    ];

    type AnalyzeHistoryEventLike = (typeof input.events)[number];
    const peopleEntities = input.entities.filter((e) => e.entity_type === "person");
    const presets: BlueprintStage["platformPreset"][] = [
      "flat_sprint",
      "stepping_stones",
      "bridge_crossing",
      "summit_climb",
    ];

    const levels: BlueprintLevel[] = Array.from({ length: levelCount }, (_, lIdx) => {
      const lvlNum = lIdx + 1;
      const spec = archetypes[lIdx % archetypes.length]!;
      const matchingEvents = input.events.filter(spec.filter);
      const pool = matchingEvents.length > 0 ? matchingEvents : input.events;

      const stages: BlueprintStage[] = Array.from({ length: stagesPerLevel }, (__, sIdx) => {
        const stageId = `lg-l${lvlNum}-s${sIdx + 1}`;
        const ev = pool[(lIdx * stagesPerLevel + sIdx) % Math.max(1, pool.length)];
        const rec = input.records[(lIdx * stagesPerLevel + sIdx) % Math.max(1, input.records.length)];

        if (ev) {
          evidenceLinks.push({
            blueprintNodeId: stageId,
            lifeEventId: ev.id,
            extractedRecordId: rec?.id ?? null,
          });
        } else if (rec) {
          evidenceLinks.push({
            blueprintNodeId: stageId,
            lifeEventId: null,
            extractedRecordId: rec.id,
          });
        }

        const person = peopleEntities[(lIdx + sIdx) % Math.max(1, peopleEntities.length)];
        const hasChallenge = spec.archetype === "obstacles" || ev?.event_kind === "challenge";

        return {
          id: stageId,
          stageNumber: sIdx + 1,
          title: ev ? ev.title.slice(0, 90) : rec ? rec.normalized_text.slice(0, 75) : `Stage ${lvlNum}.${sIdx + 1}`,
          narrativeSummary: ev
            ? ev.summary.slice(0, 340)
            : rec
              ? rec.normalized_text.slice(0, 340)
              : `Based on ${input.period.covered_days_count} covered day(s) of uploaded history.`,
          dateLabel: ev?.start_date ?? rec?.occurred_on ?? dateRangeLabel,
          isHypothetical: false,
          platformPreset: presets[(lIdx + sIdx) % presets.length]!,
          npcs: person
            ? [
                {
                  id: `${stageId}-npc`,
                  name: person.name,
                  roleLabel: "Companion in Journey",
                  dialogue: person.qualitative_role_summary.slice(0, 200),
                  xPct: 30,
                },
              ]
            : [],
          obstacles: hasChallenge
            ? [
                {
                  id: `${stageId}-obs`,
                  kind: lIdx % 2 === 0 ? "burnout_spikes" : "deadline_block",
                  label: ev ? ev.title.slice(0, 65) : "Recorded Challenge",
                  overcomeTip: "Leap over the hazard to reach the milestone flag!",
                  isHypothetical: false,
                  xPct: 55,
                },
              ]
            : [],
          collectibles: [
            {
              id: `${stageId}-col-1`,
              kind: spec.archetype === "achievements" ? "milestone_star" : "memory_scroll",
              label: ev ? ev.title.slice(0, 70) : "Recorded Experience",
              storyNote: ev ? ev.summary.slice(0, 200) : rec?.normalized_text.slice(0, 200) ?? "Verified memory.",
              isHypothetical: false,
              xPct: 44,
              yOffset: 42,
            },
            {
              id: `${stageId}-col-2`,
              kind: "skill_gem",
              label: `Chapter ${lvlNum}.${sIdx + 1} Insight`,
              storyNote: `Covered evidence window: ${input.period.covered_start_date ?? "start"} to ${input.period.covered_end_date ?? "end"}.`,
              isHypothetical: false,
              xPct: 74,
              yOffset: 64,
            },
          ],
          checkpointTitle: `${spec.title} Cleared`,
          checkpointReflection: ev
            ? `Completed memory: ${ev.title}`
            : `Explored stage ${lvlNum}.${sIdx + 1} of this journey.`,
        };
      });

      return {
        id: `lg-level-${lvlNum}`,
        levelNumber: lvlNum,
        archetype: spec.archetype,
        title: `Level ${lvlNum}: ${spec.title.replace(/^Level \d+:\s*/, "")}`,
        subtitle: spec.subtitle,
        stages,
      };
    });

    const blueprint = GameBlueprintSchema.parse({
      schemaVersion: 1,
      gameMode: "life_game",
      title: input.customTitle?.trim() || `${input.period.title} — Playable Journey`,
      subtitle: `A 16-bit playable story built from ${input.period.covered_days_count} covered day(s) of real experiences`,
      dateRangeLabel,
      themeId: input.themeId,
      character: input.character,
      controlsHint: "Move: Arrow Keys / A-D · Jump: Space / W · Pause: P · Touch controls below on mobile",
      levels,
    });

    return { blueprint, evidenceLinks };
  }
}
