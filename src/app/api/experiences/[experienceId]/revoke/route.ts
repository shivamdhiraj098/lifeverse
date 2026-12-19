import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();

    const revoked = await data.revokePublishedExperience(actor.userId, experienceId);
    return NextResponse.json({ experience: revoked });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
