import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  try {
    const { jobId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();

    const jobs = await data.listProcessingJobs(actor.userId);
    const job = jobs.find((j) => j.id === jobId);
    if (!job) {
      throw new NotFoundError("Processing job not found.");
    }

    return NextResponse.json({ job });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
