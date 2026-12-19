import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { generateIllustratedPostExperience } from "@/services/lifeverse-service";
import { GenerateIllustratedPostInputSchema } from "@/types/schemas";

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.aiHeavy);

    const body = GenerateIllustratedPostInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const draft = await generateIllustratedPostExperience(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        periodId: body.periodId,
        headline: body.headline,
        caption: body.caption,
        dateLabel: body.dateLabel,
        stylePreset: body.stylePreset,
        attachedBadgeIds: body.attachedBadgeIds,
      },
    );

    return NextResponse.json(draft, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
