import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { UpdateGoalInputSchema } from "@/types/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ goalId: string }> },
) {
  try {
    const { goalId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const body = UpdateGoalInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const goal = await data.updateGoal(
      actor.userId,
      goalId,
      {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.goalCategory !== undefined ? { goal_category: body.goalCategory } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.progressPct !== undefined ? { progress_pct: body.progressPct } : {}),
        ...(body.targetDate !== undefined ? { target_date: body.targetDate } : {}),
        ...(body.isPublic !== undefined ? { is_public: body.isPublic } : {}),
      },
      body.checkinNote,
    );

    await refreshUserGamificationAndRankings({ data, ai, image, appUrl: env.appUrl }, actor.userId);

    return NextResponse.json({ goal });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
