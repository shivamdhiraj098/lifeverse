import React, { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Gamepad2, Image as ImageIcon, Lock, Sparkles, Trophy } from "lucide-react";
import { getEnvConfig } from "@/config/env";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

async function FeedStream({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  await connection();
  const { cursor } = await searchParams;
  const viewer = await getOptionalAuthenticatedActor();
  const { data } = getProviders();
  const feed = await data.listFeedItems({
    viewerUserId: viewer?.userId ?? null,
    cursor: cursor ?? null,
    limit: 10,
  });

  const feedKindLabels: Record<string, string> = {
    published_life_game: "Playable 16-Bit Life Game",
    published_goal_quest: "Goal Quest Journey",
    published_illustrated_post: "Illustrated Milestone Post",
    new_milestone: "Achieved Milestone",
    unlocked_badge: "Unlocked Gaming Badge",
    completed_goal: "Completed Goal",
    progress_update: "Verified Progress Update",
  };

  return (
    <>
      {feed.items.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
          No published experiences yet. Head to{" "}
          <Link href="/create" className="font-bold text-sky-300 underline">
            Create
          </Link>{" "}
          to publish the first playable journey!
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {feed.items.map(({ feedItem, actor, experience }) => {
            const targetHref = experience
              ? experience.experience_type === "illustrated_post"
                ? `/post/${experience.public_slug}`
                : `/play/${experience.public_slug}`
              : `/u/${actor.username}`;

            return (
              <article
                key={feedItem.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <Link href={`/u/${actor.username}`} className="flex items-center gap-2.5">
                      <PixelAvatarSvg
                        character={actor.character_identity_json}
                        size={40}
                        label={`${actor.display_name} pixel character`}
                      />
                      <div>
                        <div className="text-sm font-bold text-white">{actor.display_name}</div>
                        <div className="text-xs text-slate-300">@{actor.username}</div>
                      </div>
                    </Link>
                    <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-sky-200 ring-1 ring-slate-700">
                      {feedKindLabels[feedItem.feed_kind] ?? feedItem.feed_kind}
                    </span>
                  </div>

                  {experience && (
                    <Link href={targetHref} className="mt-4 block overflow-hidden rounded-xl border border-slate-800">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/media/${experience.id}/og`}
                        alt={experience.title}
                        className="aspect-[1200/630] w-full bg-slate-950 object-contain"
                      />
                    </Link>
                  )}

                  <div className="mt-4 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-white">{feedItem.summary_json.headline}</h3>
                      {experience && <ProvenancePill source={experience.generation_source} />}
                    </div>
                    <p className="text-xs text-slate-300">{feedItem.summary_json.subtext}</p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-3">
                  <div className="text-xs text-slate-300">
                    {experience
                      ? `${experience.likes_count} reactions · ${experience.comments_count} comments · ${experience.plays_count} plays`
                      : feedItem.created_at.slice(0, 10)}
                  </div>
                  <Link
                    href={targetHref}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                  >
                    {experience?.experience_type === "illustrated_post" ? (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" />
                        View Story
                      </>
                    ) : experience ? (
                      <>
                        <Gamepad2 className="h-3.5 w-3.5" />
                        Play Journey
                      </>
                    ) : (
                      <>
                        <Trophy className="h-3.5 w-3.5" />
                        View Profile
                      </>
                    )}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {feed.nextCursor && (
        <div className="pt-2 text-center">
          <Link
            href={`/?cursor=${encodeURIComponent(feed.nextCursor)}`}
            className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            Load Earlier Experiences
          </Link>
        </div>
      )}
    </>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const env = getEnvConfig();
  if (env.dataBackendMode === "unconfigured_production") {
    return (
      <section className="rounded-2xl border border-rose-800 bg-rose-950/50 p-6">
        <h1 className="text-xl font-bold text-white">Production Configuration Required</h1>
        <p className="mt-2 text-sm text-rose-100">
          Configure <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> to launch LIFEVERSE in production mode.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 md:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-950 px-3 py-1 text-xs font-bold text-sky-200 ring-1 ring-sky-500">
              <Sparkles className="h-3.5 w-3.5" />
              Don&apos;t just tell your story — let others play through your journey
            </span>
            <h1 className="text-3xl font-black tracking-tight text-white md:text-4xl">
              Transform Real-Life Experiences into Playable 2D Worlds
            </h1>
            <p className="max-w-2xl text-sm text-slate-200">
              Analyze your journals, calendars, and project logs inside a strictly private{" "}
              <strong>Personal Intelligence Vault</strong>, chat with your history via <strong>Ask Your Life</strong>,
              plan next year, and publish selected milestones as retro 16-bit games or character-consistent illustrated
              stories.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/create"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                Create Your Journey
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/play"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <Gamepad2 className="h-4 w-4 text-sky-400" />
                Play Community Journeys
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-700 bg-indigo-950/70 px-5 py-2.5 text-sm font-bold text-indigo-100 hover:bg-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <Lock className="h-4 w-4 text-indigo-300" />
                Private Intelligence Vault
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-5 text-xs text-slate-200">
            <h2 className="text-sm font-bold text-white">Two Strictly Separated Sides</h2>
            <ul className="mt-3 space-y-2.5">
              <li className="rounded-xl border border-indigo-900 bg-indigo-950/40 p-3">
                <strong className="text-indigo-200">Private Personal Intelligence:</strong> Original uploads, date
                coverage, 15 evidence-linked dashboard insights, Ask Your Life chatbot, and Next Year Planner stay
                100% owner-only.
              </li>
              <li className="rounded-xl border border-sky-900 bg-sky-950/30 p-3">
                <strong className="text-sky-200">Public Social Experience:</strong> Only games, Goal Quests, and
                illustrated posts you explicitly preview and approve appear in the feed or shareable URLs—revocable at
                any time.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Purpose-Driven Social Feed */}
      <section aria-labelledby="social-feed-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="social-feed-heading" className="text-xl font-bold text-white">
              Purpose-Driven Journey Feed
            </h2>
            <p className="text-xs text-slate-300">
              Curated strictly around published life games, illustrated milestones, unlocked badges, and verified goal
              completions.
            </p>
          </div>
          <Link
            href="/explore"
            className="text-xs font-bold text-sky-300 hover:underline focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            Discover Creators →
          </Link>
        </div>

        <Suspense fallback={<p className="text-xs text-slate-300">Loading journey feed...</p>}>
          <FeedStream searchParams={searchParams} />
        </Suspense>
      </section>
    </div>
  );
}
