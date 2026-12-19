import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

export async function GET(request: NextRequest) {
  try {
    const viewer = await getOptionalAuthenticatedActor();
    const { data } = getProviders();

    const cursor = request.nextUrl.searchParams.get("cursor");
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "12");
    const limit = Number.isFinite(limitParam) ? Math.min(30, Math.max(1, limitParam)) : 12;

    const feed = await data.listFeedItems({
      viewerUserId: viewer?.userId ?? null,
      cursor,
      limit,
    });

    return NextResponse.json({
      items: feed.items.map(({ feedItem, actor, experience }) => ({
        id: feedItem.id,
        feedKind: feedItem.feed_kind,
        createdAt: feedItem.created_at,
        summary: feedItem.summary_json,
        actor: {
          id: actor.id,
          username: actor.username,
          displayName: actor.display_name,
          character: actor.character_identity_json,
        },
        experience: experience
          ? {
              id: experience.id,
              publicSlug: experience.public_slug,
              experienceType: experience.experience_type,
              title: experience.title,
              shortDescription: experience.short_description,
              dateRangeLabel: experience.date_range_label,
              coverMediaUrl: `/api/media/${experience.id}/cover`,
              likesCount: experience.likes_count,
              commentsCount: experience.comments_count,
              playsCount: experience.plays_count,
            }
          : null,
      })),
      nextCursor: feed.nextCursor,
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
