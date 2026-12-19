import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

const SaveSchema = z.object({
  isSaved: z.boolean(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ recommendationId: string }> },
) {
  try {
    const { recommendationId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const { isSaved } = SaveSchema.parse(await request.json());
    const { data } = getProviders();

    const recommendation = await data.toggleSaveRecommendation(
      actor.userId,
      recommendationId,
      isSaved,
    );
    return NextResponse.json({ recommendation });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
