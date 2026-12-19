import { AuthorizationError, NotFoundError, RevokedExperienceError } from "@/lib/errors";
import type {
  BadgeDefinitionRecord,
  GameBlueprintRecord,
  IllustratedPostRecord,
  ProfileRecord,
  PublicExperienceDTO,
  PublicProfileDTO,
  PublishedExperienceRecord,
  UserBadgeRecord,
} from "@/types/domain";

export function canViewerAccessProfile(
  profile: ProfileRecord,
  viewerUserId: string | null,
  isViewerFollower: boolean,
): boolean {
  if (viewerUserId && viewerUserId === profile.id) return true;
  if (profile.profile_visibility === "public") return true;
  if (profile.profile_visibility === "followers_only" && isViewerFollower) return true;
  return false;
}

export function assertViewerCanAccessExperience(
  experience: PublishedExperienceRecord,
  viewerUserId: string | null,
  isViewerFollower: boolean,
): void {
  const isOwner = Boolean(viewerUserId && viewerUserId === experience.user_id);

  if (experience.visibility === "revoked" || experience.revoked_at !== null) {
    if (!isOwner) {
      throw new RevokedExperienceError();
    }
    return;
  }

  if (experience.visibility === "private_draft") {
    if (!isOwner) {
      throw new AuthorizationError("This experience is a private draft and has not been published.");
    }
    return;
  }

  if (experience.visibility === "followers_only") {
    if (!isOwner && !isViewerFollower) {
      throw new AuthorizationError("This experience is shared with approved followers only.");
    }
    return;
  }

  if (experience.visibility !== "public" && !isOwner) {
    throw new NotFoundError("Experience not available.");
  }
}

export function toPublicProfileDTO(params: {
  profile: ProfileRecord;
  viewerUserId: string | null;
  isViewerFollower: boolean;
  publishedGamesCount: number;
  publishedPostsCount: number;
  completedPublicGoalsCount: number;
  unlockedPublicBadgesCount: number;
}): PublicProfileDTO {
  if (!canViewerAccessProfile(params.profile, params.viewerUserId, params.isViewerFollower)) {
    throw new AuthorizationError("This user profile is private.");
  }

  const isOwner = params.viewerUserId === params.profile.id;
  const includeStats = isOwner || params.profile.show_progress_stats;

  return {
    id: params.profile.id,
    username: params.profile.username,
    displayName: params.profile.display_name,
    bio: params.profile.bio,
    character: params.profile.character_identity_json,
    avatarUrl: params.profile.avatar_storage_path ? `/api/profile-avatar/${params.profile.id}` : null,
    profileVisibility: params.profile.profile_visibility,
    followersCount: params.profile.followers_count,
    followingCount: params.profile.following_count,
    isFollowedByViewer: params.isViewerFollower,
    publicProgressStats: includeStats
      ? {
          publishedGamesCount: params.publishedGamesCount,
          publishedPostsCount: params.publishedPostsCount,
          completedPublicGoalsCount: params.completedPublicGoalsCount,
          unlockedPublicBadgesCount: params.unlockedPublicBadgesCount,
        }
      : null,
    leaderboardOptIn: params.profile.leaderboard_opt_in,
  };
}

/**
 * Produces a strictly sanitized public DTO for `/play/[slug]` and `/post/[slug]`.
 * Strips raw `period_id`, storage keys, private notes, and private evidence IDs,
 * and serves revocable media exclusively via `/api/media/[experienceId]/[assetKind]`.
 */
export function toPublicExperienceDTO(params: {
  experience: PublishedExperienceRecord;
  creator: ProfileRecord;
  blueprint?: GameBlueprintRecord | null;
  post?: IllustratedPostRecord | null;
  attachedBadges?: Array<{ userBadge: UserBadgeRecord; definition: BadgeDefinitionRecord }>;
  viewerUserId: string | null;
  isViewerFollower: boolean;
}): PublicExperienceDTO {
  assertViewerCanAccessExperience(params.experience, params.viewerUserId, params.isViewerFollower);

  const expId = params.experience.id;
  const effectiveVisibility: "public" | "followers_only" =
    params.experience.visibility === "followers_only" ? "followers_only" : "public";

  return {
    id: expId,
    publicSlug: params.experience.public_slug,
    experienceType: params.experience.experience_type,
    title: params.experience.title,
    shortDescription: params.experience.short_description,
    dateRangeLabel: params.experience.date_range_label,
    visibility: effectiveVisibility,
    generationSource: params.experience.generation_source,
    publishedAt: params.experience.published_at,
    likesCount: params.experience.likes_count,
    commentsCount: params.experience.comments_count,
    playsCount: params.experience.plays_count,
    coverMediaUrl: `/api/media/${expId}/cover`,
    story9x16MediaUrl: `/api/media/${expId}/story-png`,
    ogMediaUrl: `/api/media/${expId}/og`,
    creator: {
      id: params.creator.id,
      username: params.creator.username,
      displayName: params.creator.display_name,
      character: params.creator.character_identity_json,
    },
    gameBlueprint: params.blueprint ? params.blueprint.blueprint_json : undefined,
    illustratedPost: params.post
      ? {
          headline: params.post.headline,
          caption: params.post.caption,
          dateLabel: params.post.date_label,
          illustrationUrl: `/api/media/${expId}/illustration`,
          stylePreset: params.post.style_preset,
          badges: (params.attachedBadges ?? [])
            .filter(
              (b) =>
                b.userBadge.is_public &&
                params.creator.show_badges &&
                params.post!.attached_badge_ids.includes(b.userBadge.id),
            )
            .map((b) => ({
              slug: b.definition.slug,
              title: b.definition.title,
              spriteKey: b.definition.sprite_key,
            })),
        }
      : undefined,
  };
}
