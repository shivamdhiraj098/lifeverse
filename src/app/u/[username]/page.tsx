import React, { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Award, Gamepad2, Image as ImageIcon, Lock, Trophy } from "lucide-react";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { FollowButton } from "@/components/FollowButton";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { AuthorizationError } from "@/lib/errors";
import { toPublicProfileDTO } from "@/modules/privacy/sanitizers";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

async function UserProfileContent({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  await connection();
  const { username } = await params;
  const viewer = await getOptionalAuthenticatedActor();
  const { data } = getProviders();

  const profile = await data.getProfileByUsername(username);
  if (!profile) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-xl font-bold text-white">Creator Not Found</h1>
        <p className="mt-2 text-sm text-slate-300">No LIFEVERSE profile matches @{username}.</p>
      </section>
    );
  }

  const isFollower = viewer ? await data.isFollowing(viewer.userId, profile.id) : false;
  const [visibleExperiences, publicGoals, badges, personalRanking] = await Promise.all([
    data.listVisibleExperiencesForUser(profile.id, viewer?.userId ?? null),
    data.listPublicGoalsForUser(profile.id),
    data.listUserBadges(profile.id, viewer?.userId ?? null),
    data.queryLeaderboard({ boardType: "personal_improvement", windowKey: "year" }),
  ]);

  const publishedOnly = visibleExperiences.filter(
    (e) => (e.visibility === "public" || e.visibility === "followers_only") && e.revoked_at === null,
  );
  const publishedGames = publishedOnly.filter(
    (e) => e.experience_type === "life_game" || e.experience_type === "goal_quest",
  );
  const publishedPosts = publishedOnly.filter((e) => e.experience_type === "illustrated_post");

  let profileDto;
  try {
    profileDto = toPublicProfileDTO({
      profile,
      viewerUserId: viewer?.userId ?? null,
      isViewerFollower: isFollower,
      publishedGamesCount: publishedGames.length,
      publishedPostsCount: publishedPosts.length,
      completedPublicGoalsCount: publicGoals.filter((g) => g.status === "completed").length,
      unlockedPublicBadgesCount: badges.length,
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return (
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-slate-400" />
          <h1 className="mt-3 text-xl font-bold text-white">@{profile.username} is Private</h1>
          <p className="mt-2 text-sm text-slate-300">{err.message}</p>
        </section>
      );
    }
    throw err;
  }

  const userRank = profileDto.leaderboardOptIn
    ? personalRanking.find((r) => r.profile.id === profileDto.id) ?? null
    : null;
  const isSelf = viewer?.userId === profileDto.id;

  return (
    <div className="space-y-8">
      {/* Profile Identity Header */}
      <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {profileDto.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profileDto.avatarUrl}
                alt={`${profileDto.displayName} profile photo`}
                className="h-16 w-16 rounded-2xl border border-slate-700 object-cover"
              />
            ) : null}
            <PixelAvatarSvg
              character={profileDto.character}
              size={64}
              label={`${profileDto.displayName} personalized pixel character`}
            />
            <div>
              <h1 className="text-2xl font-black text-white">{profileDto.displayName}</h1>
              <div className="text-sm font-bold text-sky-300">@{profileDto.username}</div>
              <p className="mt-1 max-w-xl text-xs text-slate-300">
                {profileDto.bio || "Sharing playable life journeys and verified milestones on LIFEVERSE."}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-200">
                <span>{profileDto.followersCount} Followers</span>
                <span>{profileDto.followingCount} Following</span>
                {userRank && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Trophy className="h-3.5 w-3.5" />
                    Personal Improvement Rank #{userRank.rank} ({userRank.snapshot.normalized_score.toFixed(1)}/100)
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSelf ? (
              <Link
                href="/settings"
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
              >
                Edit Profile &amp; Privacy
              </Link>
            ) : (
              <FollowButton targetUserId={profileDto.id} initialFollowing={profileDto.isFollowedByViewer} />
            )}
          </div>
        </div>

        {profileDto.publicProgressStats && (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-950 p-3 text-center">
              <div className="text-lg font-black text-white">
                {profileDto.publicProgressStats.publishedGamesCount}
              </div>
              <div className="text-xs text-slate-400">Published Games</div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3 text-center">
              <div className="text-lg font-black text-white">
                {profileDto.publicProgressStats.publishedPostsCount}
              </div>
              <div className="text-xs text-slate-400">Illustrated Posts</div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3 text-center">
              <div className="text-lg font-black text-white">
                {profileDto.publicProgressStats.unlockedPublicBadgesCount}
              </div>
              <div className="text-xs text-slate-400">Unlocked Badges</div>
            </div>
            <div className="rounded-xl bg-slate-950 p-3 text-center">
              <div className="text-lg font-black text-white">
                {profileDto.publicProgressStats.completedPublicGoalsCount}
              </div>
              <div className="text-xs text-slate-400">Public Goals Completed</div>
            </div>
          </div>
        )}
      </section>

      {/* Unlocked Badges */}
      <section aria-labelledby="profile-badges-heading" className="space-y-3">
        <h2 id="profile-badges-heading" className="flex items-center gap-2 text-lg font-bold text-white">
          <Award className="h-5 w-5 text-amber-400" />
          Unlocked Gaming Badges ({badges.length})
        </h2>
        {badges.length === 0 ? (
          <p className="text-xs text-slate-400">No public badges displayed yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {badges.map(({ userBadge, definition }) => (
              <div key={userBadge.id} className="rounded-2xl border border-amber-800/60 bg-slate-900 p-4 text-xs">
                <div className="font-bold text-amber-300">★ {definition.title}</div>
                <div className="mt-0.5 text-[11px] text-slate-400 uppercase">
                  {definition.badge_category.replace(/_/g, " ")}
                </div>
                <p className="mt-1.5 text-slate-200">{userBadge.public_award_summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Published Playable Games */}
      <section aria-labelledby="profile-games-heading" className="space-y-3">
        <h2 id="profile-games-heading" className="flex items-center gap-2 text-lg font-bold text-white">
          <Gamepad2 className="h-5 w-5 text-sky-400" />
          Published Playable Games ({publishedGames.length})
        </h2>
        {publishedGames.length === 0 ? (
          <p className="text-xs text-slate-400">No published games yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {publishedGames.map((exp) => (
              <Link
                key={exp.id}
                href={`/play/${exp.public_slug}`}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-sky-500"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-sky-300">{exp.date_range_label}</span>
                  <ProvenancePill source={exp.generation_source} />
                </div>
                <h3 className="mt-1.5 text-base font-bold text-white">{exp.title}</h3>
                <p className="mt-1 text-xs text-slate-300">{exp.short_description}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Published Illustrated Posts */}
      <section aria-labelledby="profile-posts-heading" className="space-y-3">
        <h2 id="profile-posts-heading" className="flex items-center gap-2 text-lg font-bold text-white">
          <ImageIcon className="h-5 w-5 text-sky-400" />
          Published Illustrated Stories ({publishedPosts.length})
        </h2>
        {publishedPosts.length === 0 ? (
          <p className="text-xs text-slate-400">No published illustrated posts yet.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {publishedPosts.map((exp) => (
              <Link
                key={exp.id}
                href={`/post/${exp.public_slug}`}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-sky-500"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-sky-300">{exp.date_range_label}</span>
                  <ProvenancePill source={exp.generation_source} />
                </div>
                <h3 className="mt-1.5 text-base font-bold text-white">{exp.title}</h3>
                <p className="mt-1 text-xs text-slate-300">{exp.short_description}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading creator profile...</p>}>
      <UserProfileContent params={params} />
    </Suspense>
  );
}
