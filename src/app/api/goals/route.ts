import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { CreateGoalInputSchema } from "@/types/schemas";

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const goals = await data.listOwnerGoals(actor.userId);
    return NextResponse.json({ goals });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const body = CreateGoalInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const goal = await data.createGoal(actor.userId, {
      user_id: actor.userId,
      source_recommendation_id: body.sourceRecommendationId ?? null,
      title: body.title,
      description: body.description,
      goal_category: body.goalCategory,
      status: "active",
      progress_pct: 0,
      target_date: body.targetDate ?? null,
      completed_at: null,
      is_public: body.isPublic,
    });

    await refreshUserGamificationAndRankings({ data, ai, image, appUrl: env.appUrl }, actor.userId);

    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
