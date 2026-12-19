import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ShieldOff } from "lucide-react";
import { getEnvConfig } from "@/config/env";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { ExperienceSocialBar } from "@/components/ExperienceSocialBar";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { AuthorizationError, RevokedExperienceError } from "@/lib/errors";
import { LazyPhaserLifeGame } from "@/modules/game-engine/LazyPhaserLifeGame";
import { toPublicExperienceDTO } from "@/modules/privacy/sanitizers";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const env = getEnvConfig();
  if (env.dataBackendMode === "unconfigured_production") {
    return { title: "LIFEVERSE" };
  }
  const { data } = getProviders();
  const found = await data.getExperienceBySlug(slug);
  if (!found || found.experience.visibility !== "public" || found.experience.revoked_at !== null) {
    return {
      title: "Experience Unavailable — LIFEVERSE",
      robots: { index: false, follow: false },
    };
  }
  const ogImageUrl = `${env.appUrl}/api/media/${found.experience.id}/og`;
  return {
    title: `${found.experience.title} — Play on LIFEVERSE`,
    description: found.experience.short_description,
    openGraph: {
      title: found.experience.title,
      description: found.experience.short_description,
      type: "website",
      url: `${env.appUrl}/play/${found.experience.public_slug}`,
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: found.experience.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: found.experience.title,
      description: found.experience.short_description,
      images: [ogImageUrl],
    },
  };
}

async function PlayExperienceContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const viewer = await getOptionalAuthenticatedActor();
  const { data, env } = getProviders();

  const found = await data.getExperienceBySlug(slug);
  if (!found || !found.blueprint) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-xl font-bold text-white">Game Not Found</h1>
        <p className="mt-2 text-sm text-slate-300">This playable experience does not exist.</p>
        <Link href="/play" className="mt-5 inline-flex rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950">
          Browse Public Games
        </Link>
      </section>
    );
  }

  const isFollower = viewer ? await data.isFollowing(viewer.userId, found.creator.id) : false;

  let dto;
  try {
    dto = toPublicExperienceDTO({
      experience: found.experience,
      creator: found.creator,
      blueprint: found.blueprint,
      viewerUserId: viewer?.userId ?? null,
      isViewerFollower: isFollower,
    });
  } catch (err) {
    if (err instanceof RevokedExperienceError) {
      return (
        <section
          role="alert"
          className="mx-auto max-w-xl rounded-2xl border border-rose-800 bg-slate-900 p-8 text-center"
        >
          <ShieldOff className="mx-auto h-10 w-10 text-rose-400" />
          <h1 className="mt-3 text-xl font-bold text-white">Access Revoked by Creator</h1>
          <p className="mt-2 text-sm text-slate-300">
            The creator has revoked public access to this shared experience link.
          </p>
          <Link
            href="/explore"
            className="mt-5 inline-flex rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950"
          >
            Explore Other Public Experiences
          </Link>
        </section>
      );
    }
    if (err instanceof AuthorizationError) {
      return (
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Private or Followers-Only Experience</h1>
          <p className="mt-2 text-sm text-slate-300">{err.message}</p>
        </section>
      );
    }
    throw err;
  }

  const [rawComments, discoverMore] = await Promise.all([
    data.listComments(dto.id),
    data.listExplorePublicExperiences("life_game", 4),
  ]);

  const shareUrl = `${env.appUrl}/play/${dto.publicSlug}`;

  return (
    <div className="space-y-8">
      {/* Creator Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <Link href={`/u/${dto.creator.username}`} className="flex items-center gap-3">
          <PixelAvatarSvg character={dto.creator.character} size={48} label={`${dto.creator.displayName} avatar`} />
          <div>
            <div className="text-base font-bold text-white">{dto.creator.displayName}</div>
            <div className="text-xs text-sky-300">@{dto.creator.username} · {dto.dateRangeLabel}</div>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <ProvenancePill source={dto.generationSource} />
          <Link
            href={`/u/${dto.creator.username}`}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-700"
          >
            View Creator Profile
          </Link>
        </div>
      </div>

      {/* Playable Phaser 4.3 Side-Scroller */}
      {dto.gameBlueprint && (
        <LazyPhaserLifeGame blueprint={dto.gameBlueprint} experienceId={dto.id} />
      )}

      {/* Reactions, 9:16 Story Share & Comments */}
      <ExperienceSocialBar
        experienceId={dto.id}
        experienceType={dto.experienceType}
        title={dto.title}
        shareUrl={shareUrl}
        storyImageUrl={dto.story9x16MediaUrl}
        initialLikesCount={dto.likesCount}
        initialComments={rawComments.map(({ comment, author }) => ({
          id: comment.id,
          body: comment.body,
          createdAt: comment.created_at,
          author: {
            username: author.username,
            displayName: author.display_name,
            character: author.character_identity_json,
          },
        }))}
        canInteract={Boolean(viewer)}
      />

      {/* Discover More Public Experiences */}
      <section aria-labelledby="more-journeys-heading" className="space-y-3">
        <h2 id="more-journeys-heading" className="text-base font-bold text-white">
          Discover More Playable Journeys
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {discoverMore
            .filter((x) => x.experience.id !== dto.id)
            .slice(0, 3)
            .map(({ experience, creator }) => (
              <Link
                key={experience.id}
                href={`/play/${experience.public_slug}`}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-sky-500"
              >
                <div className="text-xs font-bold text-sky-300">@{creator.username}</div>
                <div className="mt-1 text-sm font-bold text-white">{experience.title}</div>
                <p className="mt-1 line-clamp-2 text-xs text-slate-300">{experience.short_description}</p>
              </Link>
            ))}
        </div>
      </section>
    </div>
  );
}

export default function PlayExperienceSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading playable journey...</p>}>
      <PlayExperienceContent params={params} />
    </Suspense>
  );
}
