"use client";

import dynamic from "next/dynamic";

export const LazyPhaserLifeGame = dynamic(
  () => import("@/modules/game-engine/PhaserLifeGame").then((mod) => mod.PhaserLifeGame),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex aspect-[800/420] w-full max-w-[800px] items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-sm font-semibold text-sky-300"
      >
        Loading 16-bit Phaser 4.3 Engine...
      </div>
    ),
  },
);
