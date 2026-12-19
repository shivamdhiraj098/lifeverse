import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Award, ShieldOff } from "lucide-react";
import { getEnvConfig } from "@/config/env";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { ExperienceSocialBar } from "@/components/ExperienceSocialBar";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { AuthorizationError, RevokedExperienceError } from "@/lib/errors";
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
      title: "Post Unavailable — LIFEVERSE",
      robots: { index: false, follow: false },
    };
  }
  const ogImageUrl = `${env.appUrl}/api/media/${found.experience.id}/og`;
  return {
    title: `${found.experience.title} — Illustrated Story on LIFEVERSE`,
    description: found.experience.short_description,
    openGraph: {
      title: found.experience.title,
      description: found.experience.short_description,
      type: "article",
      url: `${env.appUrl}/post/${found.experience.public_slug}`,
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

async function IllustratedPostContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const viewer = await getOptionalAuthenticatedActor();
  const { data, env } = getProviders();

  const found = await data.getExperienceBySlug(slug);
  if (!found || !found.post) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-xl font-bold text-white">Illustrated Post Not Found</h1>
        <Link href="/explore" className="mt-5 inline-flex rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950">
          Explore Stories
        </Link>
      </section>
    );
  }

  const isFollower = viewer ? await data.isFollowing(viewer.userId, found.creator.id) : false;
  const creatorBadges = await data.listUserBadges(found.creator.id, viewer?.userId ?? null);

  let dto;
  try {
    dto = toPublicExperienceDTO({
      experience: found.experience,
      creator: found.creator,
      post: found.post,
      attachedBadges: creatorBadges,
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
            The creator has revoked public access to this shared story link.
          </p>
          <Link
            href="/explore"
            className="mt-5 inline-flex rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950"
          >
            Explore Public Experiences
          </Link>
        </section>
      );
    }
    if (err instanceof AuthorizationError) {
      return (
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Private or Followers-Only Post</h1>
          <p className="mt-2 text-sm text-slate-300">{err.message}</p>
        </section>
      );
    }
    throw err;
  }

  const [rawComments, discoverMore] = await Promise.all([
    data.listComments(dto.id),
    data.listExplorePublicExperiences("illustrated_post", 4),
  ]);
  const shareUrl = `${env.appUrl}/post/${dto.publicSlug}`;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <article className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5">
          <Link href={`/u/${dto.creator.username}`} className="flex items-center gap-3">
            <PixelAvatarSvg
              character={dto.creator.character}
              size={44}
              label={`${dto.creator.displayName} avatar`}
            />
            <div>
              <div className="text-sm font-bold text-white">{dto.creator.displayName}</div>
              <div className="text-xs text-sky-300">@{dto.creator.username}</div>
            </div>
          </Link>
          <ProvenancePill source={dto.generationSource} />
        </div>

        {dto.illustratedPost && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dto.illustratedPost.illustrationUrl}
              alt={dto.illustratedPost.headline}
              className="aspect-square w-full bg-slate-950 object-cover"
            />
            <div className="space-y-3 p-6">
              <div className="font-mono text-xs font-bold text-sky-300">{dto.illustratedPost.dateLabel}</div>
              <h1 className="text-2xl font-black text-white">{dto.illustratedPost.headline}</h1>
              <p className="text-sm leading-relaxed text-slate-200">{dto.illustratedPost.caption}</p>
              {dto.illustratedPost.badges.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {dto.illustratedPost.badges.map((b) => (
                    <span
                      key={b.slug}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-950 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-600"
                    >
                      <Award className="h-3.5 w-3.5" />
                      {b.title}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </article>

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

      {discoverMore.filter((x) => x.experience.id !== dto.id).length > 0 && (
        <section aria-labelledby="more-posts-heading" className="space-y-3">
          <h2 id="more-posts-heading" className="text-base font-bold text-white">
            More Illustrated Milestones
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {discoverMore
              .filter((x) => x.experience.id !== dto.id)
              .slice(0, 2)
              .map(({ experience, creator }) => (
                <Link
                  key={experience.id}
                  href={`/post/${experience.public_slug}`}
                  className="rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-sky-500"
                >
                  <div className="text-xs font-bold text-sky-300">@{creator.username}</div>
                  <div className="mt-1 text-sm font-bold text-white">{experience.title}</div>
                </Link>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function IllustratedPostSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading illustrated story...</p>}>
      <IllustratedPostContent params={params} />
    </Suspense>
  );
}
