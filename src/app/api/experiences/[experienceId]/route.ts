import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, toApiErrorResponse } from "@/lib/errors";
import { toPublicExperienceDTO } from "@/modules/privacy/sanitizers";
import {
  getOptionalAuthenticatedActor,
  getProviders,
  requireAuthenticatedActor,
} from "@/providers/registry";
import { updateIllustratedPostContent } from "@/services/lifeverse-service";
import { UpdateIllustratedPostInputSchema } from "@/types/schemas";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const viewer = await getOptionalAuthenticatedActor();
    const { data } = getProviders();

    const found =
      (await data.getExperienceById(experienceId)) ??
      (await data.getExperienceBySlug(experienceId));
    if (!found) throw new NotFoundError("Experience not found.");

    const isFollower = viewer ? await data.isFollowing(viewer.userId, found.creator.id) : false;
    const badges = found.post
      ? await data.listUserBadges(found.creator.id, viewer?.userId ?? null)
      : [];

    const dto = toPublicExperienceDTO({
      experience: found.experience,
      creator: found.creator,
      blueprint: found.blueprint,
      post: found.post,
      attachedBadges: badges,
      viewerUserId: viewer?.userId ?? null,
      isViewerFollower: isFollower,
    });

    return NextResponse.json({
      experience: dto,
      isOwner: viewer?.userId === found.creator.id,
      rawVisibility: viewer?.userId === found.creator.id ? found.experience.visibility : undefined,
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string }> },
) {
  try {
    const { experienceId } = await context.params;
    const actor = await requireAuthenticatedActor();
    const body = UpdateIllustratedPostInputSchema.parse(await request.json());
    const { data, ai, image, env } = getProviders();

    const updated = await updateIllustratedPostContent(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        experienceId,
        headline: body.headline,
        caption: body.caption,
        dateLabel: body.dateLabel,
        stylePreset: body.stylePreset,
        attachedBadgeIds: body.attachedBadgeIds,
      },
    );

    return NextResponse.json(updated);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
