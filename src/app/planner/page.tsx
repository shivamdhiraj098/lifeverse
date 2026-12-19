"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bookmark, CalendarCheck2, CheckCircle2, Lock, Plus, Sparkles } from "lucide-react";
import { EpistemicBadge, ProvenancePill } from "@/components/EpistemicBadge";
import type {
  AnalysisPeriodRecord,
  GoalCategory,
  GoalStatus,
  PlannerBucket,
  PlannerRecommendationRecord,
  UserGoalRecord,
} from "@/types/domain";

const BUCKET_STYLES: Record<PlannerBucket, { title: string; subtitle: string; border: string }> = {
  START: {
    title: "START",
    subtitle: "High-leverage habits & postponed ambitions worth scheduling",
    border: "border-emerald-700",
  },
  STOP: {
    title: "STOP",
    subtitle: "Patterns, WIP overload, or drains to reduce or retire",
    border: "border-rose-700",
  },
  CONTINUE: {
    title: "CONTINUE",
    subtitle: "Proven strengths & routines backed by your wins",
    border: "border-sky-700",
  },
  IMPROVE: {
    title: "IMPROVE",
    subtitle: "Bottlenecks where targeted adjustments unlock momentum",
    border: "border-amber-700",
  },
};

function NextYearPlannerInner() {
  const searchParams = useSearchParams();
  const requestedPeriodId = searchParams.get("periodId");

  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [periods, setPeriods] = useState<AnalysisPeriodRecord[]>([]);
  const [periodId, setPeriodId] = useState<string>("");
  const [recommendations, setRecommendations] = useState<PlannerRecommendationRecord[]>([]);
  const [goals, setGoals] = useState<UserGoalRecord[]>([]);
  const [generating, setGenerating] = useState(false);

  // Custom goal form
  const [newGoalTitle, setNewGoalTitle] = useState("");
  const [newGoalCategory, setNewGoalCategory] = useState<GoalCategory>("personal_development");
  const [newGoalTargetDate, setNewGoalTargetDate] = useState("2027-06-30");
  const [newGoalPublic, setNewGoalPublic] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editGoalTitle, setEditGoalTitle] = useState("");
  const [editGoalTargetDate, setEditGoalTargetDate] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPlannerData = useCallback(async (pid: string) => {
    const res = await fetch(`/api/planner?periodId=${encodeURIComponent(pid)}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      recommendations: PlannerRecommendationRecord[];
      goals: UserGoalRecord[];
    };
    setRecommendations(json.recommendations);
    setGoals(json.goals);
  }, []);

  useEffect(() => {
    void (async () => {
      const pRes = await fetch("/api/periods");
      if (pRes.status === 401) {
        setUnauthenticated(true);
        setLoading(false);
        return;
      }
      if (pRes.ok) {
        const json = (await pRes.json()) as { periods: AnalysisPeriodRecord[] };
        setPeriods(json.periods);
        const initialPid =
          (requestedPeriodId && json.periods.some((p) => p.id === requestedPeriodId)
            ? requestedPeriodId
            : json.periods[0]?.id) ?? "";
        if (initialPid) {
          setPeriodId(initialPid);
          await loadPlannerData(initialPid);
        }
      }
      setLoading(false);
    })();
  }, [loadPlannerData, requestedPeriodId]);

  const handleGeneratePlan = async () => {
    if (!periodId) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodId }),
      });
      if (res.ok) {
        const json = (await res.json()) as { recommendations: PlannerRecommendationRecord[] };
        setRecommendations(json.recommendations);
      }
    } finally {
      setGenerating(false);
    }
  };

  const toggleSaveRec = async (rec: PlannerRecommendationRecord) => {
    const res = await fetch(`/api/planner/recommendations/${rec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSaved: !rec.is_saved }),
    });
    if (res.ok) {
      setRecommendations((prev) =>
        prev.map((r) => (r.id === rec.id ? { ...r, is_saved: !rec.is_saved } : r)),
      );
    }
  };

  const convertRecToGoal = async (rec: PlannerRecommendationRecord) => {
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceRecommendationId: rec.id,
        title: rec.title.slice(0, 150),
        description: `${rec.suggested_action} (${rec.historical_evidence_summary})`.slice(0, 750),
        goalCategory: "personal_development",
        targetDate: "2027-06-30",
        isPublic: false,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { goal: UserGoalRecord };
      setGoals((prev) => [json.goal, ...prev]);
      setRecommendations((prev) => prev.map((r) => (r.id === rec.id ? { ...r, is_saved: true } : r)));
    }
  };

  const createCustomGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newGoalTitle.trim(),
        description: "",
        goalCategory: newGoalCategory,
        targetDate: newGoalTargetDate || null,
        isPublic: newGoalPublic,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { goal: UserGoalRecord };
      setGoals((prev) => [json.goal, ...prev]);
      setNewGoalTitle("");
    }
  };

  const updateGoal = async (
    goalId: string,
    patch: {
      title?: string;
      targetDate?: string | null;
      status?: GoalStatus;
      progressPct?: number;
      isPublic?: boolean;
      checkinNote?: string;
    },
  ) => {
    setErrorMsg(null);
    const res = await fetch(`/api/goals/${goalId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const json = (await res.json()) as { goal: UserGoalRecord };
      setGoals((prev) => prev.map((g) => (g.id === goalId ? json.goal : g)));
      if (editingGoalId === goalId) setEditingGoalId(null);
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setErrorMsg(json.error?.message ?? "Unable to update goal.");
    }
  };

  if (loading) return <p className="text-sm text-slate-300">Loading Next Year Planner...</p>;

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-indigo-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-indigo-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Next Year Planner</h1>
        <p className="mt-2 text-sm text-slate-300">Sign in to turn your personal history into actionable goals.</p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950"
        >
          Sign In
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-800 bg-indigo-950/40 p-5">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-900 px-2.5 py-0.5 text-xs font-bold text-indigo-100">
            <Lock className="h-3 w-3" />
            PRIVATE REFLECTION-TO-ACTION ENGINE
          </span>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-black text-white">
            <CalendarCheck2 className="h-6 w-6 text-sky-400" />
            Next Year Planner
          </h1>
          <p className="text-xs text-slate-300">
            Generates START / STOP / CONTINUE / IMPROVE decisions tied directly to your verified history—never generic
            motivational advice.
          </p>
        </div>

        {periods.length > 0 && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <label htmlFor="planner-period-select" className="sr-only">
              Select review period
            </label>
            <select
              id="planner-period-select"
              value={periodId}
              onChange={(e) => {
                setPeriodId(e.target.value);
                void loadPlannerData(e.target.value);
              }}
              className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:w-auto"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={generating}
              onClick={handleGeneratePlan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {generating ? "Generating Plan..." : "Generate START / STOP / CONTINUE / IMPROVE Plan"}
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-700 bg-rose-950 p-3 text-xs font-semibold text-rose-100">
          {errorMsg}
        </div>
      )}

      {/* START / STOP / CONTINUE / IMPROVE GRID */}
      {recommendations.length > 0 && (
        <section aria-label="Next Year Planner recommendations" className="grid gap-5 md:grid-cols-2">
          {(["START", "STOP", "CONTINUE", "IMPROVE"] as const).map((bucket) => {
            const items = recommendations.filter((r) => r.action_bucket === bucket);
            const meta = BUCKET_STYLES[bucket];
            return (
              <div
                key={bucket}
                className={`space-y-3 rounded-2xl border-2 ${meta.border} bg-slate-900 p-5`}
              >
                <div>
                  <h2 className="text-lg font-black text-white">{meta.title}</h2>
                  <p className="text-xs text-slate-300">{meta.subtitle}</p>
                </div>

                {items.map((rec) => (
                  <article key={rec.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <EpistemicBadge epistemicClass={rec.epistemic_class} />
                      <ProvenancePill source={rec.generation_source} />
                    </div>
                    <h3 className="text-sm font-bold text-white">{rec.title}</h3>
                    <p className="text-slate-200">{rec.explanation}</p>
                    <p className="rounded-lg bg-slate-900 p-2 text-slate-300">
                      <strong className="text-sky-300">Evidence from History:</strong> {rec.historical_evidence_summary}
                    </p>
                    <p className="text-slate-300">
                      <strong>Why it matters:</strong> {rec.why_it_matters}
                    </p>
                    <p className="text-emerald-200">
                      <strong>Suggested Action ({rec.suggested_timeframe ?? "Flexible"}):</strong> {rec.suggested_action}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => toggleSaveRec(rec)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold ${
                          rec.is_saved
                            ? "bg-amber-400 text-slate-950"
                            : "border border-slate-700 bg-slate-900 text-slate-200"
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        {rec.is_saved ? "Saved" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => convertRecToGoal(rec)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-sky-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Convert to Goal
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            );
          })}
        </section>
      )}

      {/* GOAL TRACKER */}
      <section aria-labelledby="goal-tracker-heading" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <h2 id="goal-tracker-heading" className="text-lg font-bold text-white">
            Actionable Goal Tracker ({goals.length})
          </h2>
          <p className="text-xs text-slate-300">
            Unpublished goals stay <strong>100% private</strong> by default and never appear on your public profile
            unless explicitly toggled public.
          </p>
        </div>

        <form onSubmit={createCustomGoal} className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 md:grid-cols-5">
          <div className="md:col-span-2">
            <label htmlFor="new-goal-title" className="block text-xs font-bold text-slate-200">
              Goal Title
            </label>
            <input
              id="new-goal-title"
              type="text"
              required
              value={newGoalTitle}
              onChange={(e) => setNewGoalTitle(e.target.value)}
              placeholder="Ship SaaS MVP v1.0"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="new-goal-cat" className="block text-xs font-bold text-slate-200">
              Comparable Category
            </label>
            <select
              id="new-goal-cat"
              value={newGoalCategory}
              onChange={(e) => setNewGoalCategory(e.target.value as GoalCategory)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="entrepreneurship">Entrepreneurship</option>
              <option value="fitness">Fitness</option>
              <option value="education">Education</option>
              <option value="creativity">Creativity</option>
              <option value="personal_development">Personal Development</option>
              <option value="financial_discipline">Financial Discipline</option>
            </select>
          </div>
          <div>
            <label htmlFor="new-goal-date" className="block text-xs font-bold text-slate-200">
              Target Date
            </label>
            <input
              id="new-goal-date"
              type="date"
              value={newGoalTargetDate}
              onChange={(e) => setNewGoalTargetDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={newGoalPublic}
                onChange={(e) => setNewGoalPublic(e.target.checked)}
              />
              Share publicly
            </label>
            <button
              type="submit"
              className="rounded-xl bg-sky-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-sky-300"
            >
              Add Goal
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {goals.map((goal) => (
            <div key={goal.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-300 uppercase">
                    {goal.goal_category.replace(/_/g, " ")} · {goal.status}
                  </span>
                  <span className="ml-2 text-slate-400">
                    {goal.is_public ? "Public on Profile" : "Private Vault Only"}
                  </span>
                  {goal.target_date && (
                    <span className="ml-2 font-mono text-slate-400">Due: {goal.target_date}</span>
                  )}
                  <h3 className="mt-1 text-sm font-bold text-white">{goal.title}</h3>
                </div>
                <div className="text-right font-mono text-sm font-black text-sky-300">
                  {goal.progress_pct}%
                </div>
              </div>

              {editingGoalId === goal.id && (
                <div className="mt-3 grid gap-2 rounded-lg border border-slate-700 bg-slate-900 p-3 sm:grid-cols-3">
                  <input
                    type="text"
                    aria-label="Edit goal title"
                    value={editGoalTitle}
                    onChange={(e) => setEditGoalTitle(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                  />
                  <input
                    type="date"
                    aria-label="Edit goal target date"
                    value={editGoalTargetDate}
                    onChange={(e) => setEditGoalTargetDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="flex gap-2 sm:col-span-3">
                    <button
                      type="button"
                      onClick={() =>
                        void updateGoal(goal.id, {
                          title: editGoalTitle.trim() || goal.title,
                          targetDate: editGoalTargetDate || null,
                        })
                      }
                      className="rounded-lg bg-sky-400 px-3 py-1 font-bold text-slate-950"
                    >
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGoalId(null)}
                      className="rounded-lg border border-slate-700 px-3 py-1 font-semibold text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {goal.description && <p className="mt-1 text-slate-300">{goal.description}</p>}

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label htmlFor={`goal-slider-${goal.id}`} className="text-slate-300">
                  Progress:
                </label>
                <input
                  id={`goal-slider-${goal.id}`}
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  value={goal.progress_pct}
                  onChange={(e) =>
                    void updateGoal(goal.id, {
                      progressPct: Number(e.target.value),
                      checkinNote: "Updated progress checkpoint",
                    })
                  }
                  className="w-40"
                />

                <button
                  type="button"
                  onClick={() => {
                    setEditingGoalId(goal.id);
                    setEditGoalTitle(goal.title);
                    setEditGoalTargetDate(goal.target_date ?? "");
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-semibold text-slate-200"
                >
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => void updateGoal(goal.id, { status: "completed", progressPct: 100 })}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-bold text-slate-950"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Mark Completed
                </button>
                <button
                  type="button"
                  onClick={() => void updateGoal(goal.id, { status: "paused" })}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-semibold text-slate-200"
                >
                  Pause
                </button>
                <button
                  type="button"
                  onClick={() => void updateGoal(goal.id, { status: "abandoned" })}
                  className="rounded-lg border border-rose-800 bg-rose-950 px-2.5 py-1 font-semibold text-rose-200"
                >
                  Mark Abandoned
                </button>
                <button
                  type="button"
                  onClick={() => void updateGoal(goal.id, { isPublic: !goal.is_public })}
                  className="rounded-lg border border-indigo-700 bg-indigo-950 px-2.5 py-1 font-semibold text-indigo-100"
                >
                  {goal.is_public ? "Make Private" : "Make Public"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function NextYearPlannerPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading planner...</p>}>
      <NextYearPlannerInner />
    </Suspense>
  );
}
