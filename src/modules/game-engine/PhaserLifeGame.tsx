"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Phaser from "phaser";
import { BookOpen, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { BlueprintStage, GameBlueprintPayload, GameThemeId } from "@/types/domain";

const THEME_PALETTES: Record<
  GameThemeId,
  { sky: string; horizon: string; ground: string; platform: string; accent: string }
> = {
  retro_city: {
    sky: "#0f172a",
    horizon: "#1e293b",
    ground: "#334155",
    platform: "#38bdf8",
    accent: "#facc15",
  },
  emerald_valley: {
    sky: "#052e16",
    horizon: "#14532d",
    ground: "#15803d",
    platform: "#4ade80",
    accent: "#fde047",
  },
  midnight_lab: {
    sky: "#1e1b4b",
    horizon: "#312e81",
    ground: "#4338ca",
    platform: "#a78bfa",
    accent: "#38bdf8",
  },
  sunset_harbor: {
    sky: "#451a03",
    horizon: "#7c2d12",
    ground: "#9a3412",
    platform: "#fb923c",
    accent: "#fde047",
  },
};

interface FlattenedStageEntry {
  flatIndex: number;
  levelNumber: number;
  levelTitle: string;
  stage: BlueprintStage;
}

function paintPlayerSpriteCanvas(blueprint: GameBlueprintPayload): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 44;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const c = blueprint.character;

  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, w * 2, h * 2);
  };

  px(4, 1, 8, 3, c.hairColor);
  px(3, 2, 1, 4, c.hairColor);
  px(12, 2, 1, 4, c.hairColor);
  px(4, 4, 8, 5, c.skinTone);
  if (c.hasGlasses) {
    px(4, 5, 3, 2, "#0f172a");
    px(9, 5, 3, 2, "#0f172a");
    px(7, 5, 2, 1, "#38bdf8");
  } else {
    px(5, 5, 2, 2, "#0f172a");
    px(9, 5, 2, 2, "#0f172a");
  }
  px(6, 7, 4, 1, "#7c2d12");
  px(4, 10, 8, 6, c.outfitPrimary);
  px(6, 11, 4, 3, c.outfitAccent);
  px(2, 10, 2, 5, c.skinTone);
  px(12, 10, 2, 5, c.skinTone);
  px(4, 16, 3, 5, "#0f172a");
  px(9, 16, 3, 5, "#0f172a");
  return canvas;
}

function paintSolidSpriteCanvas(w: number, h: number, fill: string, border?: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }
  return canvas;
}

export function PhaserLifeGame({
  blueprint,
  experienceId,
  onProgressReported,
}: {
  blueprint: GameBlueprintPayload;
  experienceId?: string;
  onProgressReported?: (summary: {
    highestLevelReached: number;
    stagesCleared: number;
    completedGame: boolean;
  }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const touchStateRef = useRef({ left: false, right: false, jump: false });
  const pausedRef = useRef(false);

  const flattenedStages = useMemo<FlattenedStageEntry[]>(() => {
    const list: FlattenedStageEntry[] = [];
    for (const lvl of blueprint.levels) {
      for (const st of lvl.stages) {
        list.push({
          flatIndex: list.length,
          levelNumber: lvl.levelNumber,
          levelTitle: lvl.title,
          stage: st,
        });
      }
    }
    return list;
  }, [blueprint]);

  const [currentFlatIdx, setCurrentFlatIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [collectedLabels, setCollectedLabels] = useState<string[]>([]);
  const [activeStoryPopup, setActiveStoryPopup] = useState<string>(
    flattenedStages[0]?.stage.narrativeSummary ?? "",
  );
  const [completedAll, setCompletedAll] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }
  }, []);

  const currentEntry = flattenedStages[currentFlatIdx] ?? flattenedStages[0];

  const reportPlaySession = useCallback(
    async (highestLevelReached: number, stagesCleared: number, completedGame: boolean) => {
      onProgressReported?.({ highestLevelReached, stagesCleared, completedGame });
      if (!experienceId) return;
      try {
        await fetch(`/api/experiences/${experienceId}/play-session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ highestLevelReached, stagesCleared, completedGame }),
        });
      } catch {
        // Non-blocking telemetry
      }
    },
    [experienceId, onProgressReported],
  );

  const advanceStage = useCallback(() => {
    const nextIdx = currentFlatIdx + 1;
    if (nextIdx >= flattenedStages.length) {
      setCompletedAll(true);
      const maxLvl = blueprint.levels[blueprint.levels.length - 1]?.levelNumber ?? 1;
      setActiveStoryPopup(
        `Journey Complete! Cleared all ${flattenedStages.length} stage(s) of "${blueprint.title}".`,
      );
      void reportPlaySession(maxLvl, flattenedStages.length, true);
    } else {
      const nextEntry = flattenedStages[nextIdx]!;
      setCurrentFlatIdx(nextIdx);
      setActiveStoryPopup(`${nextEntry.levelTitle} — ${nextEntry.stage.narrativeSummary}`);
      void reportPlaySession(nextEntry.levelNumber, nextIdx, false);
    }
  }, [blueprint.levels, blueprint.title, currentFlatIdx, flattenedStages, reportPlaySession]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      const scene = gameRef.current?.scene.getScene("LifeStageScene");
      if (scene) {
        if (next) scene.physics.pause();
        else scene.physics.resume();
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!containerRef.current || !currentEntry) return;

    const palette = THEME_PALETTES[blueprint.themeId] ?? THEME_PALETTES.retro_city;
    const stageData = currentEntry.stage;
    const levelTitle = currentEntry.levelTitle;
    let stageFinished = false;

    class LifeStageScene extends Phaser.Scene {
      private player!: Phaser.Types.Physics.Arcade.SpriteWithDynamicBody;
      private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
      private keyA?: Phaser.Input.Keyboard.Key;
      private keyD?: Phaser.Input.Keyboard.Key;
      private keyW?: Phaser.Input.Keyboard.Key;
      private keyP?: Phaser.Input.Keyboard.Key;

      constructor() {
        super("LifeStageScene");
      }

      public create() {
        const height = 420;

        this.cameras.main.setBackgroundColor(palette.sky);

        // Background skyline blocks
        for (let i = 0; i < 7; i += 1) {
          const bh = 90 + ((i * 37) % 120);
          this.add.rectangle(70 + i * 115, height - 44 - bh / 2, 76, bh, Number(`0x${palette.horizon.slice(1)}`));
        }

        // Register dynamic pixel textures
        if (this.textures.exists("player_tex")) this.textures.remove("player_tex");
        if (this.textures.exists("ground_tex")) this.textures.remove("ground_tex");
        if (this.textures.exists("plat_tex")) this.textures.remove("plat_tex");
        if (this.textures.exists("star_tex")) this.textures.remove("star_tex");
        if (this.textures.exists("hazard_tex")) this.textures.remove("hazard_tex");
        if (this.textures.exists("npc_tex")) this.textures.remove("npc_tex");
        if (this.textures.exists("flag_tex")) this.textures.remove("flag_tex");

        this.textures.addCanvas("player_tex", paintPlayerSpriteCanvas(blueprint));
        this.textures.addCanvas("ground_tex", paintSolidSpriteCanvas(800, 44, palette.ground, palette.platform));
        this.textures.addCanvas("plat_tex", paintSolidSpriteCanvas(130, 18, palette.platform, "#0f172a"));
        this.textures.addCanvas("star_tex", paintSolidSpriteCanvas(22, 22, palette.accent, "#ffffff"));
        this.textures.addCanvas("hazard_tex", paintSolidSpriteCanvas(30, 26, "#ef4444", "#fca5a5"));
        this.textures.addCanvas("npc_tex", paintSolidSpriteCanvas(26, 38, "#38bdf8", "#e0f2fe"));
        this.textures.addCanvas("flag_tex", paintSolidSpriteCanvas(24, 68, "#22c55e", "#bbf7d0"));

        const platforms = this.physics.add.staticGroup();
        platforms.create(400, 398, "ground_tex");

        // Preset elevated platforms
        const presetCoords: Record<BlueprintStage["platformPreset"], Array<[number, number]>> = {
          flat_sprint: [
            [290, 310],
            [540, 285],
          ],
          stepping_stones: [
            [230, 315],
            [420, 265],
            [610, 230],
          ],
          bridge_crossing: [
            [260, 290],
            [430, 290],
            [600, 290],
          ],
          summit_climb: [
            [220, 320],
            [390, 275],
            [560, 225],
          ],
        };

        for (const [px, py] of presetCoords[stageData.platformPreset]) {
          platforms.create(px, py, "plat_tex");
        }

        // Player
        this.player = this.physics.add.sprite(56, 320, "player_tex");
        this.player.setCollideWorldBounds(true);
        this.physics.add.collider(this.player, platforms);

        // NPCs
        for (const npc of stageData.npcs) {
          const nx = Math.round((npc.xPct / 100) * 720) + 40;
          const npcSprite = this.physics.add.staticSprite(nx, 357, "npc_tex");
          this.add
            .text(nx, 320, npc.name, {
              fontFamily: "monospace",
              fontSize: "12px",
              color: "#e0f2fe",
              backgroundColor: "#0f172acc",
              padding: { x: 4, y: 2 },
            })
            .setOrigin(0.5);

          this.physics.add.overlap(this.player, npcSprite, () => {
            setActiveStoryPopup(`${npc.name} (${npc.roleLabel}): "${npc.dialogue}"`);
          });
        }

        // Obstacles
        for (const obs of stageData.obstacles) {
          const ox = Math.round((obs.xPct / 100) * 680) + 60;
          const hazard = this.physics.add.staticSprite(ox, 363, "hazard_tex");
          const tag = obs.isHypothetical ? `${obs.label} [Hypothetical]` : obs.label;
          this.add
            .text(ox, 332, tag.slice(0, 26), {
              fontFamily: "monospace",
              fontSize: "11px",
              color: "#fecaca",
              backgroundColor: "#450a0acc",
              padding: { x: 4, y: 2 },
            })
            .setOrigin(0.5);

          this.physics.add.collider(this.player, hazard, () => {
            this.player.setPosition(Math.max(48, this.player.x - 42), 310);
            this.player.setVelocityY(-180);
            setActiveStoryPopup(`Obstacle: ${tag} — ${obs.overcomeTip}`);
            if (!reducedMotion) {
              this.cameras.main.shake(110, 0.004);
            }
          });
        }

        // Collectibles
        for (const col of stageData.collectibles) {
          const cx = Math.round((col.xPct / 100) * 700) + 50;
          const cy = Math.max(120, 330 - col.yOffset);
          const star = this.physics.add.staticSprite(cx, cy, "star_tex");
          const label = col.isHypothetical ? `${col.label} (Hypothetical)` : col.label;

          this.physics.add.overlap(this.player, star, () => {
            star.destroy();
            setCollectedLabels((prev) => (prev.includes(label) ? prev : [...prev, label]));
            setActiveStoryPopup(`Unlocked: ${label} — ${col.storyNote}`);
          });
        }

        // Stage Goal Checkpoint Flag
        const flag = this.physics.add.staticSprite(752, 342, "flag_tex");
        this.add
          .text(746, 292, "GOAL", {
            fontFamily: "monospace",
            fontSize: "12px",
            color: "#bbf7d0",
            backgroundColor: "#052e16dd",
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5);

        this.physics.add.overlap(this.player, flag, () => {
          if (stageFinished) return;
          stageFinished = true;
          advanceStage();
        });

        // HUD Title inside canvas
        this.add.text(
          16,
          14,
          `${levelTitle} · ${stageData.title}${stageData.isHypothetical ? " [HYPOTHETICAL]" : ""}`,
          {
            fontFamily: "monospace",
            fontSize: "14px",
            color: "#f8fafc",
            backgroundColor: "#090d16cc",
            padding: { x: 8, y: 4 },
          },
        );

        if (this.input.keyboard) {
          this.cursors = this.input.keyboard.createCursorKeys();
          this.keyA = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
          this.keyD = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
          this.keyW = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);
          this.keyP = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P);
        }
      }

      public override update() {
        if (this.keyP && Phaser.Input.Keyboard.JustDown(this.keyP)) {
          togglePause();
        }
        if (pausedRef.current || !this.player?.body) return;

        const moveLeft =
          Boolean(this.cursors?.left.isDown) ||
          Boolean(this.keyA?.isDown) ||
          touchStateRef.current.left;
        const moveRight =
          Boolean(this.cursors?.right.isDown) ||
          Boolean(this.keyD?.isDown) ||
          touchStateRef.current.right;
        const wantJump =
          Boolean(this.cursors?.up.isDown) ||
          Boolean(this.cursors?.space.isDown) ||
          Boolean(this.keyW?.isDown) ||
          touchStateRef.current.jump;

        if (moveLeft) {
          this.player.setVelocityX(-230);
        } else if (moveRight) {
          this.player.setVelocityX(230);
        } else {
          this.player.setVelocityX(0);
        }

        if (wantJump && this.player.body.blocked.down) {
          this.player.setVelocityY(-430);
          touchStateRef.current.jump = false;
        }
      }
    }

    containerRef.current.innerHTML = "";
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: containerRef.current,
      width: 800,
      height: 420,
      pixelArt: true,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: "arcade",
        arcade: {
          gravity: { x: 0, y: 920 },
          debug: false,
        },
      },
      scene: [LifeStageScene],
    });

    gameRef.current = game;
    return () => {
      game.destroy(true);
      gameRef.current = null;
    };
  }, [advanceStage, blueprint, currentEntry, reducedMotion, togglePause]);

  const restartGame = () => {
    setCompletedAll(false);
    setCollectedLabels([]);
    setIsPaused(false);
    pausedRef.current = false;
    setCurrentFlatIdx(0);
    setActiveStoryPopup(flattenedStages[0]?.stage.narrativeSummary ?? "");
  };

  return (
    <section
      aria-label={`Playable 2D game: ${blueprint.title}`}
      className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-slate-100 shadow-xl"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-sky-950 px-2.5 py-0.5 font-mono text-xs font-bold text-sky-200 ring-1 ring-sky-500">
              {blueprint.gameMode === "goal_quest" ? "OPTIONAL GOAL QUEST" : "16-BIT LIFE GAME"}
            </span>
            <span className="text-xs text-slate-300">
              Stage {currentFlatIdx + 1} of {flattenedStages.length} · Theme:{" "}
              {blueprint.themeId.replace(/_/g, " ")}
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">{blueprint.title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={togglePause}
            aria-pressed={isPaused}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {isPaused ? "Resume (P)" : "Pause (P)"}
          </button>
          <button
            type="button"
            onClick={advanceStage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <SkipForward className="h-3.5 w-3.5" />
            {currentFlatIdx + 1 >= flattenedStages.length ? "Complete Final Checkpoint" : "Next Stage"}
          </button>
          <button
            type="button"
            onClick={restartGame}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restart
          </button>
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            aria-expanded={showTranscript}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-600 bg-indigo-950 px-3 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {showTranscript ? "Hide Story Transcript" : "Accessible Story Transcript"}
          </button>
        </div>
      </div>

      <p className="mb-2 text-xs text-slate-300">
        <strong>Controls:</strong> Arrow Keys or A/D to walk · Space, Up Arrow, or W to jump · P to pause ·
        Reach the green GOAL flag on the right to unlock the checkpoint!
      </p>

      <div
        ref={containerRef}
        data-testid="phaser-canvas-container"
        role="region"
        tabIndex={0}
        aria-label="Interactive 2D pixel-art game viewport. Use keyboard arrow keys and spacebar, or use the Accessible Story Transcript button for full text access."
        className="mx-auto aspect-[800/420] w-full max-w-[800px] overflow-hidden rounded-xl border-2 border-slate-700 bg-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
      />

      {/* Mobile Touch Controls */}
      <div
        className="mt-3 flex items-center justify-between gap-2 sm:justify-center"
        aria-label="Mobile touch game controls"
      >
        <div className="flex gap-2">
          <button
            type="button"
            onPointerDown={() => {
              touchStateRef.current.left = true;
            }}
            onPointerUp={() => {
              touchStateRef.current.left = false;
            }}
            onPointerLeave={() => {
              touchStateRef.current.left = false;
            }}
            aria-label="Move character left"
            className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 font-mono text-sm font-bold text-white active:bg-sky-500 active:text-slate-950"
          >
            ◀ LEFT
          </button>
          <button
            type="button"
            onPointerDown={() => {
              touchStateRef.current.right = true;
            }}
            onPointerUp={() => {
              touchStateRef.current.right = false;
            }}
            onPointerLeave={() => {
              touchStateRef.current.right = false;
            }}
            aria-label="Move character right"
            className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-2.5 font-mono text-sm font-bold text-white active:bg-sky-500 active:text-slate-950"
          >
            RIGHT ▶
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            touchStateRef.current.jump = true;
          }}
          aria-label="Jump"
          className="rounded-xl bg-sky-400 px-6 py-2.5 font-mono text-sm font-black text-slate-950 hover:bg-sky-300"
        >
          ▲ JUMP
        </button>
      </div>

      {/* Live Narrative & Collectibles Status */}
      <div
        role="status"
        aria-live="polite"
        className="mt-3 rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm text-slate-100"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-sky-300">
            {completedAll ? "★ All Stages Completed!" : isPaused ? "⏸ Game Paused" : "Story Log:"}
          </span>
          <span className="text-xs text-slate-300">
            Collectibles Unlocked: {collectedLabels.length}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-200">{activeStoryPopup}</p>
        {collectedLabels.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {collectedLabels.map((item) => (
              <span
                key={item}
                className="rounded-full bg-amber-950 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-600"
              >
                ★ {item}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* WCAG 2.2 AA Accessible Text Alternative for All Game Story Content */}
      {showTranscript && (
        <div
          aria-label="Full accessible story transcript of game levels"
          className="mt-4 space-y-3 rounded-xl border border-indigo-800 bg-slate-950 p-4 text-xs text-slate-200"
        >
          <h3 className="text-sm font-bold text-white">
            Accessible Text Transcript — {blueprint.title}
          </h3>
          {blueprint.levels.map((lvl) => (
            <div key={lvl.id} className="rounded-lg border border-slate-800 bg-slate-900 p-3">
              <h4 className="font-bold text-sky-300">
                {lvl.title} — {lvl.subtitle}
              </h4>
              {lvl.stages.map((st) => (
                <div key={st.id} className="mt-2 space-y-1 border-l-2 border-slate-700 pl-3">
                  <p className="font-semibold text-white">
                    Stage {st.stageNumber}: {st.title} ({st.dateLabel}){" "}
                    {st.isHypothetical ? "[Hypothetical Future Projection]" : ""}
                  </p>
                  <p>{st.narrativeSummary}</p>
                  {st.npcs.map((n) => (
                    <p key={n.id} className="text-sky-200">
                      Ally — {n.name} ({n.roleLabel}): &ldquo;{n.dialogue}&rdquo;
                    </p>
                  ))}
                  {st.obstacles.map((o) => (
                    <p key={o.id} className="text-rose-200">
                      Obstacle — {o.label} {o.isHypothetical ? "(Hypothetical)" : ""}: {o.overcomeTip}
                    </p>
                  ))}
                  {st.collectibles.map((c) => (
                    <p key={c.id} className="text-amber-200">
                      Milestone Collectible — {c.label}: {c.storyNote}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
