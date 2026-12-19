import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

const MarkReadSchema = z.object({
  notificationIds: z.array(z.string().uuid()).optional(),
});

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const notifications = await data.listNotifications(actor.userId);
    return NextResponse.json({ notifications });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { notificationIds } = MarkReadSchema.parse(await request.json());
    const { data } = getProviders();
    await data.markNotificationsRead(actor.userId, notificationIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
