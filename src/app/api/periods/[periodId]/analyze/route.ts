import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { runPeriodHistoryAnalysis } from "@/services/lifeverse-service";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ periodId: string }> },
) {
  try {
    const { periodId } = await context.params;
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.aiHeavy);

    const { data, ai, image, env } = getProviders();
    const result = await runPeriodHistoryAnalysis(
      { data, ai, image, appUrl: env.appUrl },
      actor.userId,
      periodId,
    );

    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
