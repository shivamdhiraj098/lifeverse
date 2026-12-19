import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { data, env } = getProviders();
    const periodId = request.nextUrl.searchParams.get("periodId") ?? undefined;
    const jobs = await data.listProcessingJobs(actor.userId, periodId);

    return NextResponse.json({
      queueMode: env.dataBackendMode === "supabase" ? "persistent_supabase_ready" : "inline_demo",
      jobs,
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
