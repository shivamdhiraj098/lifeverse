import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { CreatePeriodInputSchema } from "@/types/schemas";

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const periods = await data.listAnalysisPeriods(actor.userId);
    return NextResponse.json({ periods });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const body = CreatePeriodInputSchema.parse(await request.json());

    const period = await data.createAnalysisPeriod(actor.userId, {
      title: body.title,
      selected_start_date: body.selectedStartDate,
      selected_end_date: body.selectedEndDate,
      optional_goal_input: body.optionalGoalInput?.trim() ? body.optionalGoalInput.trim() : null,
    });

    return NextResponse.json({ period }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
