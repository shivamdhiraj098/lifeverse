import React, { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Compass, Gamepad2, Image as ImageIcon } from "lucide-react";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { FollowButton } from "@/components/FollowButton";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

async function ExploreContent() {
  await connection();
  const viewer = await getOptionalAuthenticatedActor();
  const { data } = getProviders();

  const [profiles, publicExperiences, followingIds] = await Promise.all([
    data.listDiscoverableProfiles(viewer?.userId ?? null, 20),
    data.listExplorePublicExperiences(undefined, 20),
    viewer ? data.listFollowingIds(viewer.userId) : Promise.resolve([]),
  ]);

  const followingSet = new Set(followingIds);

  return (
    <>
      {/* Creators Directory */}
      <section aria-labelledby="creators-heading" className="space-y-4">
        <h2 id="creators-heading" className="text-lg font-bold text-white">
          Community Creators
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {profiles.map((p) => {
            const isSelf = viewer?.userId === p.id;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex items-start gap-3">
                  <PixelAvatarSvg
                    character={p.character_identity_json}
                    size={48}
                    label={`${p.display_name} avatar`}
                  />
                  <div className="min-w-0 flex-1">
                    <Link href={`/u/${p.username}`} className="font-bold text-white hover:underline">
                      {p.display_name}
                    </Link>
                    <div className="text-xs text-sky-300">@{p.username}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-300">
                      {p.bio || "Sharing playable life milestones on LIFEVERSE."}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-xs">
                  <span className="text-slate-300">
                    {p.followers_count} {p.followers_count === 1 ? "follower" : "followers"} · {p.following_count} following
                  </span>
                  {!isSelf && (
                    <FollowButton
                      targetUserId={p.id}
                      initialFollowing={followingSet.has(p.id)}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Public Experiences */}
      <section aria-labelledby="public-experiences-heading" className="space-y-4">
        <h2 id="public-experiences-heading" className="text-lg font-bold text-white">
          Published Experiences ({publicExperiences.length})
        </h2>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {publicExperiences.map(({ experience, creator }) => {
            const href =
              experience.experience_type === "illustrated_post"
                ? `/post/${experience.public_slug}`
                : `/play/${experience.public_slug}`;
            return (
              <article
                key={experience.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div>
                  <Link href={href} className="block overflow-hidden rounded-xl border border-slate-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/media/${experience.id}/og`}
                      alt={experience.title}
                      className="aspect-[1200/630] w-full bg-slate-950 object-contain"
                    />
                  </Link>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-sky-300">@{creator.username}</span>
                    <ProvenancePill source={experience.generation_source} />
                  </div>
                  <h3 className="mt-1 text-base font-bold text-white">{experience.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-300">{experience.short_description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
                  <span className="text-xs text-slate-400">{experience.date_range_label}</span>
                  <Link
                    href={href}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-300"
                  >
                    {experience.experience_type === "illustrated_post" ? (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" />
                        View Post
                      </>
                    ) : (
                      <>
                        <Gamepad2 className="h-3.5 w-3.5" />
                        Play
                      </>
                    )}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

export default function ExplorePage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-white">
          <Compass className="h-6 w-6 text-sky-400" />
          Explore Creators &amp; Public Journeys
        </h1>
        <p className="mt-1 text-sm text-slate-300">
          Follow creators, play through their real-life milestones, and discover illustrated achievements.
        </p>
      </div>

      <Suspense fallback={<p className="text-xs text-slate-300">Loading creators and published journeys...</p>}>
        <ExploreContent />
      </Suspense>
    </div>
  );
}
