"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Info, Trophy, Users } from "lucide-react";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import type {
  CharacterIdentity,
  GoalCategory,
  LeaderboardBoardType,
  LeaderboardFormulaExplanation,
} from "@/types/domain";

interface LeaderboardRowDTO {
  rank: number;
  normalizedScore: number;
  formula: LeaderboardFormulaExplanation;
  computedAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    character: CharacterIdentity;
  };
}

export default function LeaderboardPage() {
  const [boardType, setBoardType] = useState<LeaderboardBoardType>("personal_improvement");
  const [goalCategory, setGoalCategory] = useState<GoalCategory>("fitness");
  const [friendsOnly, setFriendsOnly] = useState(false);
  const [entries, setEntries] = useState<LeaderboardRowDTO[]>([]);
  const [openFormulaIdx, setOpenFormulaIdx] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      boardType,
      goalCategory,
      window: "year",
      friendsOnly: String(friendsOnly),
    });

    void (async () => {
      try {
        const res = await fetch(`/api/leaderboards?${params.toString()}`);
        if (!cancelled && res.ok) {
          const json = (await res.json()) as { entries: LeaderboardRowDTO[] };
          setEntries(json.entries);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [boardType, friendsOnly, goalCategory]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-white">
            <Trophy className="h-6 w-6 text-amber-400" />
            Normalized Growth Leaderboards
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            No universal goal-count boards and zero reward for raw upload volume. Participation is{" "}
            <strong>explicitly opt-in by default</strong>; manage your opt-in status in{" "}
            <Link href="/settings" className="font-bold text-sky-300 underline">
              Settings
            </Link>
            .
          </p>
        </div>

        <button
          type="button"
          aria-pressed={friendsOnly}
          onClick={() => setFriendsOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            friendsOnly
              ? "bg-sky-400 text-slate-950"
              : "border border-slate-700 bg-slate-950 text-slate-200"
          }`}
        >
          <Users className="h-4 w-4" />
          {friendsOnly ? "Friends Leaderboard Active" : "Filter to Friends Only"}
        </button>
      </div>

      {/* Board Selector */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Leaderboard dimension">
        <button
          type="button"
          role="tab"
          aria-selected={boardType === "personal_improvement"}
          onClick={() => setBoardType("personal_improvement")}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            boardType === "personal_improvement"
              ? "bg-sky-400 text-slate-950"
              : "border border-slate-700 bg-slate-900 text-slate-200"
          }`}
        >
          Personal Improvement Ranking
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={boardType === "goal_category"}
          onClick={() => setBoardType("goal_category")}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            boardType === "goal_category"
              ? "bg-sky-400 text-slate-950"
              : "border border-slate-700 bg-slate-900 text-slate-200"
          }`}
        >
          Goal-Specific Category Ranking
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={boardType === "consistency"}
          onClick={() => setBoardType("consistency")}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            boardType === "consistency"
              ? "bg-sky-400 text-slate-950"
              : "border border-slate-700 bg-slate-900 text-slate-200"
          }`}
        >
          Consistency Ranking
        </button>

        {boardType === "goal_category" && (
          <div className="ml-auto">
            <label htmlFor="leaderboard-cat-select" className="sr-only">
              Select comparable goal category
            </label>
            <select
              id="leaderboard-cat-select"
              value={goalCategory}
              onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="fitness">Fitness</option>
              <option value="entrepreneurship">Entrepreneurship</option>
              <option value="education">Education</option>
              <option value="creativity">Creativity</option>
              <option value="personal_development">Personal Development</option>
              <option value="financial_discipline">Financial Discipline</option>
            </select>
          </div>
        )}
      </div>

      {/* Rankings Table */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        {loading ? (
          <p className="text-xs text-slate-300">Computing normalized rankings...</p>
        ) : entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-300">
            No opted-in participants in this category yet. Enable Leaderboard Participation in{" "}
            <Link href="/settings" className="font-bold text-sky-300 underline">
              Settings
            </Link>{" "}
            and track a goal in{" "}
            <Link href="/planner" className="font-bold text-sky-300 underline">
              Next Year Planner
            </Link>
            .
          </p>
        ) : (
          entries.map((entry, idx) => (
            <div key={`${entry.user.id}-${idx}`} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 font-mono text-sm font-black text-amber-300">
                    #{entry.rank}
                  </span>
                  <PixelAvatarSvg character={entry.user.character} size={40} />
                  <div>
                    <Link href={`/u/${entry.user.username}`} className="text-sm font-bold text-white hover:underline">
                      {entry.user.displayName}
                    </Link>
                    <div className="text-xs text-sky-300">@{entry.user.username}</div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-mono text-lg font-black text-emerald-300">
                      {entry.normalizedScore.toFixed(1)} / 100
                    </div>
                    <div className="text-[11px] text-slate-400">Normalized Progress Index</div>
                  </div>
                  <button
                    type="button"
                    aria-expanded={openFormulaIdx === idx}
                    onClick={() => setOpenFormulaIdx(openFormulaIdx === idx ? null : idx)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Info className="h-3.5 w-3.5 text-sky-400" />
                    How Score Is Calculated
                  </button>
                </div>
              </div>

              {openFormulaIdx === idx && (
                <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs text-slate-300">
                  <div className="font-bold text-white">{entry.formula.formulaName}</div>
                  <p>{entry.formula.description}</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(entry.formula.inputs).map(([k, v]) => (
                      <span key={k} className="rounded-md bg-slate-900 px-2 py-1 font-mono text-[11px] text-sky-200">
                        {k}: {String(v)}
                      </span>
                    ))}
                  </div>
                  <p className="text-amber-200">
                    <strong>Anti-Manipulation Rule:</strong> {entry.formula.antiGamingNote}
                  </p>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
