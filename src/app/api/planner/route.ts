import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { generatePeriodNextYearPlan } from "@/services/lifeverse-service";

const GeneratePlanSchema = z.object({
  periodId: z.string().uuid(),
});

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const periodId = request.nextUrl.searchParams.get("periodId");
    if (!periodId) {
      throw new ValidationError("Query parameter 'periodId' is required.");
    }

    const [recommendations, goals] = await Promise.all([
      data.listPlannerRecommendations(actor.userId, periodId),
      data.listOwnerGoals(actor.userId),
    ]);

    return NextResponse.json({ recommendations, goals });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.aiHeavy);

    const { periodId } = GeneratePlanSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const recommendations = await generatePeriodNextYearPlan(
      { data, ai, image, appUrl: env.appUrl },
      actor.userId,
      periodId,
    );

    return NextResponse.json({ recommendations }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
