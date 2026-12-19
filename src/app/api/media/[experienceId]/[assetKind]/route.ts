import { NextRequest, NextResponse } from "next/server";
import { NotFoundError, toApiErrorResponse, ValidationError } from "@/lib/errors";
import { assertViewerCanAccessExperience } from "@/modules/privacy/sanitizers";
import { renderInstagramStory9x16Png } from "@/providers/image/story-png-renderer";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

/**
 * Controlled Private Media Delivery Endpoint (Architecture Correction #4):
 * Experience media is NEVER stored in a publicly readable storage bucket.
 * Every request validates current publishing status, revocation timestamp,
 * and follower/owner permissions before streaming bytes with `no-store` headers.
 *
 * Supports:
 * - `cover`        -> stored cover SVG/PNG
 * - `illustration` -> stored illustrated post SVG/PNG
 * - `story`        -> stored 9:16 Story SVG preview (or `?format=png` for 1080×1920 PNG download)
 * - `story-png`    -> rendered 1080×1920 PNG attachment ready for Instagram Stories camera roll
 * - `og`           -> stored 1200×630 Open Graph preview
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ experienceId: string; assetKind: string }> },
) {
  try {
    const { experienceId, assetKind } = await context.params;
    const formatQuery = request.nextUrl.searchParams.get("format");
    const viewer = await getOptionalAuthenticatedActor();
    const { data, env } = getProviders();

    const found = await data.getExperienceById(experienceId);
    if (!found) throw new NotFoundError("Experience not found.");

    const isFollower = viewer ? await data.isFollowing(viewer.userId, found.creator.id) : false;
    assertViewerCanAccessExperience(found.experience, viewer?.userId ?? null, isFollower);

    if (assetKind === "story-png" || (assetKind === "story" && formatQuery === "png")) {
      const sharePath =
        found.experience.experience_type === "illustrated_post"
          ? `/post/${found.experience.public_slug}`
          : `/play/${found.experience.public_slug}`;
      const shareUrl = `${env.appUrl}${sharePath}`;
      const invitationText =
        found.experience.experience_type === "goal_quest"
          ? "Play my Goal Quest"
          : found.experience.experience_type === "life_game"
            ? `Play my ${found.experience.date_range_label.slice(0, 4) || "2026"} journey`
            : "View my full milestone story";

      const pngBytes = await renderInstagramStory9x16Png({
        experienceType: found.experience.experience_type,
        title: found.experience.title,
        subtitle: found.experience.short_description,
        creatorUsername: found.creator.username,
        invitationText,
        shareUrl,
        character: found.creator.character_identity_json,
        isDemoGenerated: found.experience.generation_source === "local_deterministic_demo",
      });

      return new NextResponse(new Uint8Array(pngBytes), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Disposition": `attachment; filename="lifeverse-story-${found.experience.public_slug}.png"`,
          "Cache-Control": "private, no-store, max-age=0, must-revalidate",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    let key: string | null = null;
    if (assetKind === "cover") {
      key = found.experience.cover_media_key;
    } else if (assetKind === "illustration") {
      key = found.post?.illustration_media_key ?? found.experience.cover_media_key;
    } else if (assetKind === "story") {
      key = found.experience.story_9x16_media_key;
    } else if (assetKind === "og") {
      key = found.experience.og_1200x630_media_key;
    } else {
      throw new ValidationError("Unknown media asset kind.");
    }

    if (!key) {
      throw new NotFoundError("Media asset is not available.");
    }

    const media = await data.getPrivateMedia("experience-media", key);
    if (!media) {
      throw new NotFoundError("Stored media file could not be loaded.");
    }

    return new NextResponse(new Uint8Array(media.bytes), {
      status: 200,
      headers: {
        "Content-Type": media.mimeType,
        "Cache-Control": "private, no-store, max-age=0, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      },
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
