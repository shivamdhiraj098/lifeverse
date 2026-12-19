import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const experiences = await data.listExperiencesForOwner(actor.userId);
    return NextResponse.json({ experiences });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
