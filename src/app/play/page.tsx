import React, { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Gamepad2 } from "lucide-react";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { getProviders } from "@/providers/registry";

async function PlayDirectoryContent() {
  await connection();
  const { data } = getProviders();
  const [lifeGames, goalQuests] = await Promise.all([
    data.listExplorePublicExperiences("life_game", 20),
    data.listExplorePublicExperiences("goal_quest", 20),
  ]);

  const allGames = [...lifeGames, ...goalQuests];

  if (allGames.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
        No published games yet. Create and publish one from <Link href="/create" className="text-sky-300 underline">Create</Link>.
      </div>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {allGames.map(({ experience, creator }) => (
        <article
          key={experience.id}
          className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5"
        >
          <div>
            <Link
              href={`/play/${experience.public_slug}`}
              className="block overflow-hidden rounded-xl border border-slate-800"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/media/${experience.id}/og`}
                alt={experience.title}
                className="aspect-[1200/630] w-full bg-slate-950 object-contain"
              />
            </Link>
            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PixelAvatarSvg character={creator.character_identity_json} size={28} />
                <Link href={`/u/${creator.username}`} className="text-xs font-bold text-sky-300 hover:underline">
                  @{creator.username}
                </Link>
              </div>
              <ProvenancePill source={experience.generation_source} />
            </div>
            <h2 className="mt-2 text-lg font-bold text-white">{experience.title}</h2>
            <p className="mt-1 text-xs text-slate-300">{experience.short_description}</p>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
            <span className="text-xs text-slate-300">{experience.plays_count} plays</span>
            <Link
              href={`/play/${experience.public_slug}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-sky-300"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Launch Game
            </Link>
          </div>
        </article>
      ))}
    </div>
  );
}

export default function PlayDirectoryPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-white">
            <Gamepad2 className="h-6 w-6 text-sky-400" />
            Playable 16-Bit Journeys &amp; Goal Quests
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Step into real-life achievements, obstacles, and turning points directly in your browser.
          </p>
        </div>
        <Link
          href="/create"
          className="rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-sky-300"
        >
          Build Your Own Game →
        </Link>
      </div>

      <Suspense fallback={<p className="text-xs text-slate-300">Loading playable journeys...</p>}>
        <PlayDirectoryContent />
      </Suspense>
    </div>
  );
}
