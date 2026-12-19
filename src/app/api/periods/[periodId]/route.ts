import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ periodId: string }> },
) {
  try {
    const { periodId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();

    const [bundle, jobs] = await Promise.all([
      data.getPeriodIntelligenceBundle(actor.userId, periodId),
      data.listProcessingJobs(actor.userId, periodId),
    ]);

    return NextResponse.json({ ...bundle, jobs });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
