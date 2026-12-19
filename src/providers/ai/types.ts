import { z } from "zod";
import type {
  AIInsightRecord,
  AnalysisPeriodRecord,
  CharacterIdentity,
  ExtractedRecord,
  GameBlueprintPayload,
  GameThemeId,
  GenerationSource,
  LifeEventRecord,
  MentionedEntityRecord,
  TimeInvestmentRecord,
} from "@/types/domain";
import {
  AIAnalysisStructuredOutputSchema,
  AskYourLifeStructuredOutputSchema,
  PlannerStructuredOutputSchema,
} from "@/types/schemas";
import type { CoverageCalculationResult } from "@/modules/extraction/date-coverage";

export type AIAnalysisOutput = z.infer<typeof AIAnalysisStructuredOutputSchema>;
export type AskYourLifeOutput = z.infer<typeof AskYourLifeStructuredOutputSchema>;
export type PlannerOutput = z.infer<typeof PlannerStructuredOutputSchema>;

export interface AnalyzeHistoryInput {
  period: Pick<AnalysisPeriodRecord, "id" | "title" | "selected_start_date" | "selected_end_date">;
  coverage: CoverageCalculationResult;
  records: ExtractedRecord[];
}

export interface AskYourLifeInput {
  question: string;
  period: AnalysisPeriodRecord;
  retrievedRecords: ExtractedRecord[];
  relevantInsights: AIInsightRecord[];
  recentConversation: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface GeneratePlannerInput {
  period: AnalysisPeriodRecord;
  insights: AIInsightRecord[];
  events: LifeEventRecord[];
  entities: MentionedEntityRecord[];
  timeInvestments: TimeInvestmentRecord[];
  records: ExtractedRecord[];
}

export interface GenerateBlueprintInput {
  gameMode: "life_game" | "goal_quest";
  period: AnalysisPeriodRecord;
  customTitle?: string;
  themeId: GameThemeId;
  desiredLevelCount: number;
  stagesPerLevel: number;
  goalStatement?: string;
  character: CharacterIdentity;
  events: LifeEventRecord[];
  insights: AIInsightRecord[];
  entities: MentionedEntityRecord[];
  records: ExtractedRecord[];
}

export interface BlueprintGenerationResult {
  blueprint: GameBlueprintPayload;
  /** Maps blueprint stage/collectible/obstacle IDs to private life_event_id / extracted_record_id */
  evidenceLinks: Array<{
    blueprintNodeId: string;
    lifeEventId: string | null;
    extractedRecordId: string | null;
  }>;
}

export interface AIProvider {
  readonly source: GenerationSource;
  readonly isConfiguredForLiveAI: boolean;
  analyzeHistory(input: AnalyzeHistoryInput): Promise<AIAnalysisOutput>;
  answerHistoryQuestion(input: AskYourLifeInput): Promise<AskYourLifeOutput>;
  generateNextYearPlan(input: GeneratePlannerInput): Promise<PlannerOutput>;
  generateGameBlueprint(input: GenerateBlueprintInput): Promise<BlueprintGenerationResult>;
  embedTexts(texts: string[]): Promise<number[][]>;
}
