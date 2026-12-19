import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { generatePlayableGameExperience } from "@/services/lifeverse-service";
import { GenerateGameInputSchema } from "@/types/schemas";

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.aiHeavy);

    const body = GenerateGameInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const draft = await generatePlayableGameExperience(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        periodId: body.periodId,
        gameMode: body.gameMode,
        customTitle: body.customTitle,
        themeId: body.themeId,
        desiredLevelCount: body.desiredLevelCount,
        stagesPerLevel: body.stagesPerLevel,
        goalOverride: body.goalOverride,
      },
    );

    return NextResponse.json(draft, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
