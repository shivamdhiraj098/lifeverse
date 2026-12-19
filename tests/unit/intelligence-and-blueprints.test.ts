import { describe, expect, it } from "vitest";
import { computeTimeInvestments } from "@/modules/analysis/time-investment";
import { retrieveEvidenceForQuestion } from "@/modules/ask-your-life/retriever";
import { calculatePeriodCoverage } from "@/modules/extraction/date-coverage";
import { DemoAIProvider } from "@/providers/ai/demo-provider";
import { DEFAULT_CHARACTER_IDENTITY } from "@/providers/data/seed-data";
import type { ExtractedRecord } from "@/types/domain";
import { GameBlueprintSchema } from "@/types/schemas";

function makeRecord(overrides: Partial<ExtractedRecord> & { id: string; normalized_text: string }): ExtractedRecord {
  return {
    user_id: "11111111-1111-4111-8111-111111111111",
    period_id: "22222222-2222-4222-8222-222222222222",
    source_document_id: "33333333-3333-4333-8333-333333333333",
    record_hash: overrides.id.padEnd(64, "0"),
    occurred_on: "2026-03-10",
    ended_on: null,
    date_precision: "day",
    in_selected_range: true,
    category: "work",
    duration_minutes: null,
    duration_source: "unavailable",
    raw_excerpt: overrides.normalized_text,
    mentioned_people: [],
    mentioned_projects: [],
    sentiment_score: null,
    embedding: null,
    created_at: "2026-04-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Intelligence Engine, Time-Investment Rules, RAG Retrieval & Game Blueprints", () => {
  it("never fabricates time-investment percentages when recorded durations are insufficient", () => {
    const estimatedOnly = [
      makeRecord({
        id: "rec-1",
        category: "learning",
        duration_minutes: 180,
        duration_source: "estimated",
        normalized_text: "Studied all afternoon",
      }),
    ];
    const rollups = computeTimeInvestments(estimatedOnly).filter((r) => r.monthKey === null);
    const learning = rollups.find((r) => r.category === "learning")!;
    const fitness = rollups.find((r) => r.category === "fitness")!;

    expect(learning.availabilityStatus).toBe("partially_estimated");
    expect(learning.recordedSharePct).toBeNull();
    expect(fitness.availabilityStatus).toBe("insufficient_data");
    expect(fitness.recordedSharePct).toBeNull();
  });

  it("distinguishes verified facts, insufficient data slots, and qualitative relationship roles", async () => {
    const ai = new DemoAIProvider();
    const records: ExtractedRecord[] = [
      makeRecord({
        id: "r-casual-1",
        occurred_on: "2026-01-10",
        mentioned_people: ["CasualBob", "CasualBob"],
        normalized_text: "Had lunch near CasualBob at office.",
      }),
      makeRecord({
        id: "r-support-1",
        occurred_on: "2026-03-12",
        category: "work",
        duration_minutes: 240,
        duration_source: "recorded",
        mentioned_people: ["MentorElena"],
        mentioned_projects: ["SkylineApp"],
        sentiment_score: -0.6,
        normalized_text: "Most stressful March deadline week, but MentorElena helped me unblock SkylineApp.",
      }),
      makeRecord({
        id: "r-ship-1",
        occurred_on: "2026-03-25",
        category: "personal_projects",
        duration_minutes: 180,
        duration_source: "recorded",
        mentioned_projects: ["SkylineApp"],
        sentiment_score: 0.8,
        normalized_text: "Shipped SkylineApp v1 launch milestone! Felt proud and happy.",
      }),
    ];

    const coverage = calculatePeriodCoverage("2026-01-01", "2026-12-31", records);
    const output = await ai.analyzeHistory({
      period: {
        id: "22222222-2222-4222-8222-222222222222",
        title: "2026 Review",
        selected_start_date: "2026-01-01",
        selected_end_date: "2026-12-31",
      },
      coverage,
      records,
    });

    const importantPeople = output.insights.find((i) => i.slotKey === "important_people")!;
    expect(importantPeople.headline).toContain("MentorElena");
    expect(importantPeople.headline).not.toContain("CasualBob");

    const abandonedSlot = output.insights.find((i) => i.slotKey === "abandoned_projects")!;
    expect(abandonedSlot.headline).toBe("Insufficient data");
    expect(abandonedSlot.evidenceStrength).toBe("insufficient_data");
  });

  it("retrieves targeted March stress records for Ask Your Life instead of unrelated months", () => {
    const records: ExtractedRecord[] = [
      makeRecord({
        id: "jan-happy",
        occurred_on: "2026-01-15",
        sentiment_score: 0.7,
        normalized_text: "Great relaxing holiday hike.",
      }),
      makeRecord({
        id: "mar-stress",
        occurred_on: "2026-03-14",
        sentiment_score: -0.8,
        normalized_text: "Overwhelmed and stressed by stacked March production incidents.",
      }),
    ];

    const retrieval = retrieveEvidenceForQuestion({
      question: "Why was March so stressful?",
      records,
      insights: [],
    });

    expect(retrieval.retrievedRecords).toHaveLength(1);
    expect(retrieval.retrievedRecords[0]?.id).toBe("mar-stress");
  });

  it("validates Life Game and independent Goal Quest JSON blueprints and rejects invalid schemas", async () => {
    const ai = new DemoAIProvider();
    const period = {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "11111111-1111-4111-8111-111111111111",
      title: "2026 Review",
      selected_start_date: "2026-01-01",
      selected_end_date: "2026-03-31",
      covered_start_date: "2026-01-10",
      covered_end_date: "2026-03-20",
      selected_days_count: 90,
      covered_days_count: 5,
      coverage_ratio: 0.055,
      coverage_months_json: [],
      optional_goal_input: "Start an indie software company",
      analysis_status: "completed" as const,
      generation_source: "local_deterministic_demo" as const,
      last_analyzed_at: "2026-04-01T00:00:00.000Z",
      created_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const goalQuest = await ai.generateGameBlueprint({
      gameMode: "goal_quest",
      period,
      themeId: "emerald_valley",
      desiredLevelCount: 3,
      stagesPerLevel: 1,
      goalStatement: "Start an indie software company",
      character: DEFAULT_CHARACTER_IDENTITY,
      events: [],
      insights: [],
      entities: [],
      records: [],
    });

    expect(GameBlueprintSchema.safeParse(goalQuest.blueprint).success).toBe(true);
    expect(goalQuest.blueprint.gameMode).toBe("goal_quest");
    expect(goalQuest.blueprint.levels.some((l) => l.stages.some((s) => s.isHypothetical))).toBe(true);

    // Malformed AI JSON must fail strict Zod validation
    expect(GameBlueprintSchema.safeParse({ schemaVersion: 1, levels: [] }).success).toBe(false);
  });
});
