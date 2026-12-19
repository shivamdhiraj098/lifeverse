import { NextRequest, NextResponse } from "next/server";
import { AuthorizationError, NotFoundError, toApiErrorResponse } from "@/lib/errors";
import { canViewerAccessProfile } from "@/modules/privacy/sanitizers";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const { userId } = await context.params;
    const viewer = await getOptionalAuthenticatedActor();
    const { data } = getProviders();

    const profile = await data.getProfileById(userId);
    if (!profile || !profile.avatar_storage_path) {
      throw new NotFoundError("Avatar not found.");
    }

    const isFollower = viewer ? await data.isFollowing(viewer.userId, profile.id) : false;
    if (!canViewerAccessProfile(profile, viewer?.userId ?? null, isFollower)) {
      throw new AuthorizationError("Profile avatar is private.");
    }

    const media = await data.getPrivateMedia("character-refs", profile.avatar_storage_path);
    if (!media) {
      throw new NotFoundError("Avatar asset missing.");
    }

    return new NextResponse(new Uint8Array(media.bytes), {
      status: 200,
      headers: {
        "Content-Type": media.mimeType,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      },
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
