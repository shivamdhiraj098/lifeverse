import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse } from "@/lib/errors";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";

const PlaySessionSchema = z.object({
  highestLevelReached: z.number().int().min(1).max(20),
  stagesCleared: z.number().int().min(0).max(50),
  completedGame: z.boolean(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const viewer = await getOptionalAuthenticatedActor();
    const body = PlaySessionSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const session = await data.recordGamePlaySession({
      experienceId,
      playerUserId: viewer?.userId ?? null,
      highestLevelReached: body.highestLevelReached,
      stagesCleared: body.stagesCleared,
      completedGame: body.completedGame,
    });

    if (viewer) {
      await refreshUserGamificationAndRankings(
        { data, ai, image, appUrl: env.appUrl },
        viewer.userId,
      );
    }

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
