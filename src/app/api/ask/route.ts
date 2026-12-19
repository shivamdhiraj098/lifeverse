import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { askPersonalHistoryChatbot } from "@/services/lifeverse-service";
import { AskQuestionInputSchema } from "@/types/schemas";

export async function GET(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const periodId = request.nextUrl.searchParams.get("periodId") ?? undefined;
    const threadId = request.nextUrl.searchParams.get("threadId");

    const threads = await data.listChatThreads(actor.userId, periodId);
    const activeThreadId = threadId ?? threads[0]?.id ?? null;
    const messages = activeThreadId ? await data.listChatMessages(actor.userId, activeThreadId) : [];

    return NextResponse.json({ threads, activeThreadId, messages });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.chat);

    const body = AskQuestionInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const result = await askPersonalHistoryChatbot(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        periodId: body.periodId,
        threadId: body.threadId,
        question: body.question,
      },
    );

    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
