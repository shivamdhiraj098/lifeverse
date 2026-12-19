import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { assertViewerCanAccessExperience } from "@/modules/privacy/sanitizers";
import {
  getOptionalAuthenticatedActor,
  getProviders,
  requireAuthenticatedActor,
} from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { CommentInputSchema } from "@/types/schemas";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const viewer = await getOptionalAuthenticatedActor();
    const { data } = getProviders();

    const found = await data.getExperienceById(experienceId);
    if (!found) throw new NotFoundError("Experience not found.");
    const isFollower = viewer ? await data.isFollowing(viewer.userId, found.creator.id) : false;
    assertViewerCanAccessExperience(found.experience, viewer?.userId ?? null, isFollower);

    const comments = await data.listComments(experienceId);
    return NextResponse.json({
      comments: comments.map(({ comment, author }) => ({
        id: comment.id,
        body: comment.body,
        createdAt: comment.created_at,
        author: {
          username: author.username,
          displayName: author.display_name,
          character: author.character_identity_json,
        },
      })),
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.socialWrite);

    const body = CommentInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const created = await data.addComment(
      actor.userId,
      experienceId,
      body.body,
      body.parentCommentId ?? null,
    );

    await refreshUserGamificationAndRankings({ data, ai, image, appUrl: env.appUrl }, actor.userId);

    return NextResponse.json(
      {
        comment: {
          id: created.comment.id,
          body: created.comment.body,
          createdAt: created.comment.created_at,
          author: {
            username: created.author.username,
            displayName: created.author.display_name,
            character: created.author.character_identity_json,
          },
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
