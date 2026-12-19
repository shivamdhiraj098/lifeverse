import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { PublishExperienceInputSchema } from "@/types/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const body = PublishExperienceInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const published = await data.publishExperienceWithConsent(
      actor.userId,
      experienceId,
      body.visibility,
    );

    await refreshUserGamificationAndRankings({ data, ai, image, appUrl: env.appUrl }, actor.userId);

    const shareUrl =
      published.experience_type === "illustrated_post"
        ? `${env.appUrl}/post/${published.public_slug}`
        : `${env.appUrl}/play/${published.public_slug}`;

    return NextResponse.json({ experience: published, shareUrl });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
