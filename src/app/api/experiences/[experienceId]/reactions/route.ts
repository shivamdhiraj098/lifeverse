import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { ReactionInputSchema } from "@/types/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.socialWrite);

    const { reactionKind } = ReactionInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const result = await data.upsertReaction(actor.userId, experienceId, reactionKind);
    await refreshUserGamificationAndRankings({ data, ai, image, appUrl: env.appUrl }, actor.userId);

    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
