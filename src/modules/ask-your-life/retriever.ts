import type { AIInsightRecord, ExtractedRecord } from "@/types/domain";

const MONTH_NAME_TO_NUM: Record<string, string> = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
};

function tokenize(query: string): string[] {
  const stop = new Set([
    "what",
    "when",
    "where",
    "which",
    "who",
    "why",
    "how",
    "was",
    "were",
    "did",
    "does",
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "about",
    "most",
    "have",
    "had",
    "your",
    "you",
    "year",
    "month",
  ]);
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stop.has(t));
}

function cosineSim(a: number[] | null, b: number[] | null): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface RetrievalResult {
  retrievedRecords: ExtractedRecord[];
  relevantInsights: AIInsightRecord[];
  detectedMonthFilter: string | null;
}

/**
 * Hybrid RAG retriever for Ask Your Life (Section 5):
 * Combines month/date detection, semantic concept routing, lexical token matching,
 * and optional vector similarity so only relevant evidence chunks are sent to the model.
 */
export function retrieveEvidenceForQuestion(params: {
  question: string;
  records: ExtractedRecord[];
  insights: AIInsightRecord[];
  queryEmbedding?: number[] | null;
  maxRecords?: number;
  maxInsights?: number;
}): RetrievalResult {
  const maxRecords = params.maxRecords ?? 10;
  const maxInsights = params.maxInsights ?? 5;
  const qLower = params.question.toLowerCase();
  const tokens = tokenize(params.question);

  // Detect explicit month reference (e.g. "Why was March so stressful?")
  let detectedMonthNum: string | null = null;
  for (const [mName, mNum] of Object.entries(MONTH_NAME_TO_NUM)) {
    if (new RegExp(`\\b${mName}\\b`, "i").test(qLower)) {
      detectedMonthNum = mNum;
      break;
    }
  }
  const explicitYm = qLower.match(/\b(20\d{2}-\d{2})\b/)?.[1] ?? null;

  // Intent signals for common Ask Your Life questions
  const asksStress = /\b(stress|stressful|hardest|struggle|burnout|overwhelm|mistake|problem|challenge)\b/.test(qLower);
  const asksHappy = /\b(happy|happiest|joy|enjoy|proud|grateful)\b/.test(qLower);
  const asksProductive = /\b(productive|time|spend|spent|hours|work)\b/.test(qLower);
  const asksAchievements = /\b(achieve|achievement|biggest|milestone|completed|won|shipped|launched)\b/.test(qLower);
  const asksPostponed = /\b(postpone|postponed|delay|unpursued|never|ambition)\b/.test(qLower);
  const asksAbandoned = /\b(abandon|abandoned|quit|dropped|shelved)\b/.test(qLower);
  const asksPeople = /\b(who|people|person|friend|helped|mentor|support)\b/.test(qLower);
  const asksPriority = /\b(priority|priorities|change|pattern|behaviour|behavior|improve)\b/.test(qLower);

  const inRangeRecords = params.records.filter((r) => r.in_selected_range);

  const scoredRecords = inRangeRecords.map((rec) => {
    let score = 0;
    const textLower = `${rec.normalized_text} ${rec.category} ${rec.mentioned_people.join(" ")} ${rec.mentioned_projects.join(" ")}`.toLowerCase();

    if (explicitYm && rec.occurred_on?.startsWith(explicitYm)) {
      score += 8;
    } else if (detectedMonthNum && rec.occurred_on?.slice(5, 7) === detectedMonthNum) {
      score += 7;
    } else if ((explicitYm || detectedMonthNum) && rec.occurred_on) {
      score -= 3;
    }

    for (const token of tokens) {
      if (textLower.includes(token)) {
        score += 2.5;
      }
    }

    if (asksStress && ((rec.sentiment_score ?? 0) < 0 || /\b(stress|burnout|overwhelm|struggle|failed|blocked|hard)\b/.test(textLower))) {
      score += 4;
    }
    if (asksHappy && ((rec.sentiment_score ?? 0) > 0 || /\b(happy|proud|excited|grateful|celebrated|great)\b/.test(textLower))) {
      score += 4;
    }
    if (asksProductive && (rec.duration_source === "recorded" || /\b(shipped|completed|hours|productive|built)\b/.test(textLower))) {
      score += 3;
    }
    if (asksAchievements && /\b(achieved|completed|launched|shipped|delivered|marathon|won|milestone)\b/.test(textLower)) {
      score += 4;
    }
    if (asksPostponed && /\b(postponed|someday|delayed|wish|never started)\b/.test(textLower)) {
      score += 5;
    }
    if (asksAbandoned && /\b(abandoned|dropped|shelved|stopped working)\b/.test(textLower)) {
      score += 5;
    }
    if (asksPeople && rec.mentioned_people.length > 0) {
      score += 4;
    }

    if (params.queryEmbedding && rec.embedding) {
      score += Math.max(0, cosineSim(params.queryEmbedding, rec.embedding)) * 3;
    }

    return { rec, score };
  });

  // When a specific month was explicitly requested, require matching that month unless 0 exist
  const filteredRecords = scoredRecords
    .filter(({ rec, score }) => {
      if (explicitYm) return rec.occurred_on?.startsWith(explicitYm) ?? false;
      if (detectedMonthNum) return rec.occurred_on?.slice(5, 7) === detectedMonthNum;
      return score > 0;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxRecords)
    .map((x) => x.rec);

  // Score Dashboard insights
  const scoredInsights = params.insights.map((ins) => {
    let score = 0;
    const insText = `${ins.slot_key} ${ins.headline} ${ins.explanation}`.toLowerCase();
    for (const token of tokens) {
      if (insText.includes(token)) score += 2;
    }
    if (asksStress && (ins.slot_key === "hardest_month" || ins.slot_key === "biggest_challenge")) score += 6;
    if (asksHappy && ins.slot_key === "happiest_period") score += 6;
    if (asksProductive && (ins.slot_key.includes("productive") || ins.slot_key === "most_time_consuming_activity")) score += 6;
    if (asksAchievements && ins.slot_key === "biggest_achievement") score += 6;
    if (asksPostponed && ins.slot_key === "repeated_ambitions") score += 6;
    if (asksAbandoned && ins.slot_key === "abandoned_projects") score += 6;
    if (asksPeople && ins.slot_key === "important_people") score += 6;
    if (asksPriority && (ins.slot_key === "behavioral_patterns" || ins.slot_key === "areas_of_improvement" || ins.slot_key === "significant_turning_point")) {
      score += 5;
    }
    if (detectedMonthNum && ins.relevant_start_date?.slice(5, 7) === detectedMonthNum) {
      score += 4;
    }
    return { ins, score };
  });

  const relevantInsights = scoredInsights
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxInsights)
    .map((x) => x.ins);

  return {
    retrievedRecords: filteredRecords,
    relevantInsights,
    detectedMonthFilter: explicitYm ?? (detectedMonthNum ? `month-${detectedMonthNum}` : null),
  };
}
