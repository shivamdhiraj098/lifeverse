import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

const FollowSchema = z.object({
  targetUserId: z.string().uuid(),
  action: z.enum(["follow", "unfollow"]),
});

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.socialWrite);

    const { targetUserId, action } = FollowSchema.parse(await request.json());
    const { data } = getProviders();

    if (action === "follow") {
      await data.followUser(actor.userId, targetUserId);
    } else {
      await data.unfollowUser(actor.userId, targetUserId);
    }

    const updatedTarget = await data.getProfileById(targetUserId);
    return NextResponse.json({
      isFollowing: action === "follow",
      followersCount: updatedTarget?.followers_count ?? 0,
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
