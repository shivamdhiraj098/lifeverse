"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Calendar, Clock, FileText, Lock, Users, X } from "lucide-react";
import { EpistemicBadge, ProvenancePill } from "@/components/EpistemicBadge";
import type {
  AIInsightRecord,
  AnalysisPeriodRecord,
  ExtractedRecord,
  InsightEvidenceLinkRecord,
  LifeEventRecord,
  MentionedEntityRecord,
  SourceDocumentRecord,
  TimeInvestmentRecord,
} from "@/types/domain";

const SLOT_TITLES: Record<string, string> = {
  hardest_month: "Hardest Month",
  happiest_period: "Happiest Period",
  most_productive_period: "Most Productive Period",
  least_productive_period: "Least Productive Period",
  biggest_achievement: "Biggest Achievement",
  biggest_challenge: "Biggest Problem or Challenge",
  significant_turning_point: "Most Significant Turning Point",
  most_time_consuming_activity: "Most Time-Consuming Activity",
  important_projects: "Most Important Projects",
  important_people: "Important People",
  repeated_ambitions: "Repeated Ambitions",
  abandoned_projects: "Abandoned Projects",
  areas_of_improvement: "Areas of Improvement",
  behavioral_patterns: "Major Behavioural Patterns",
  skills_learned: "Skills Learned",
};

function PersonalDashboardInner() {
  const searchParams = useSearchParams();
  const requestedPeriodId = searchParams.get("periodId");

  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [periods, setPeriods] = useState<AnalysisPeriodRecord[]>([]);
  const [activePeriodId, setActivePeriodId] = useState<string>("");

  const [period, setPeriod] = useState<AnalysisPeriodRecord | null>(null);
  const [documents, setDocuments] = useState<SourceDocumentRecord[]>([]);
  const [records, setRecords] = useState<ExtractedRecord[]>([]);
  const [events, setEvents] = useState<LifeEventRecord[]>([]);
  const [insights, setInsights] = useState<AIInsightRecord[]>([]);
  const [evidenceLinks, setEvidenceLinks] = useState<InsightEvidenceLinkRecord[]>([]);
  const [timeInvestments, setTimeInvestments] = useState<TimeInvestmentRecord[]>([]);
  const [entities, setEntities] = useState<MentionedEntityRecord[]>([]);

  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>("all");
  const [inspectedInsight, setInspectedInsight] = useState<AIInsightRecord | null>(null);
  const [inspectedTimeCategory, setInspectedTimeCategory] = useState<TimeInvestmentRecord | null>(null);

  const loadBundle = useCallback(async (pid: string) => {
    const res = await fetch(`/api/periods/${pid}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      period: AnalysisPeriodRecord;
      documents: SourceDocumentRecord[];
      records: ExtractedRecord[];
      events: LifeEventRecord[];
      insights: AIInsightRecord[];
      evidenceLinks: InsightEvidenceLinkRecord[];
      timeInvestments: TimeInvestmentRecord[];
      entities: MentionedEntityRecord[];
    };
    setPeriod(json.period);
    setDocuments(json.documents);
    setRecords(json.records);
    setEvents(json.events);
    setInsights(json.insights);
    setEvidenceLinks(json.evidenceLinks);
    setTimeInvestments(json.timeInvestments);
    setEntities(json.entities);
    setSelectedMonthFilter("all");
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
        const initialId =
          (requestedPeriodId && json.periods.some((p) => p.id === requestedPeriodId)
            ? requestedPeriodId
            : json.periods[0]?.id) ?? "";
        if (initialId) {
          setActivePeriodId(initialId);
          await loadBundle(initialId);
        }
      }
      setLoading(false);
    })();
  }, [loadBundle, requestedPeriodId]);

  const docMap = useMemo(() => new Map(documents.map((d) => [d.id, d])), [documents]);
  const recordMap = useMemo(() => new Map(records.map((r) => [r.id, r])), [records]);

  const timelineMonths = useMemo(
    () => Array.from(new Set(events.map((e) => e.month_key))).sort(),
    [events],
  );

  const filteredEvents = useMemo(
    () =>
      selectedMonthFilter === "all"
        ? events
        : events.filter((e) => e.month_key === selectedMonthFilter),
    [events, selectedMonthFilter],
  );

  const fullPeriodTimeInvestments = useMemo(
    () => timeInvestments.filter((t) => t.month_key === null),
    [timeInvestments],
  );

  if (loading) {
    return <p className="text-sm text-slate-300">Loading Private Intelligence Vault...</p>;
  }

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-indigo-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-indigo-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Private Personal Intelligence Vault</h1>
        <p className="mt-2 text-sm text-slate-300">
          Only the account owner can view personal history insights, timelines, and time-investment breakdowns.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-300"
        >
          Sign In to Access Vault
        </Link>
      </section>
    );
  }

  if (!period) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h1 className="text-xl font-bold text-white">No Analyzed Periods Yet</h1>
        <p className="mt-2 text-sm text-slate-300">
          Upload personal journals, CSV logs, or calendar exports in{" "}
          <Link href="/create" className="font-bold text-sky-300 underline">
            Create
          </Link>{" "}
          and click Analyze Personal History.
        </p>
      </section>
    );
  }

  const inspectedEvidenceLinks = inspectedInsight
    ? evidenceLinks.filter((l) => l.insight_id === inspectedInsight.id)
    : [];

  return (
    <div className="space-y-8">
      {/* Header & Vault Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-800 bg-indigo-950/40 p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-900 px-2.5 py-0.5 text-xs font-bold text-indigo-100">
              <Lock className="h-3 w-3" />
              PRIVATE OWNER-ONLY VAULT
            </span>
            <ProvenancePill source={period.generation_source} />
          </div>
          <h1 className="mt-2 text-2xl font-black text-white">Personal Intelligence Dashboard</h1>
          <p className="text-xs text-slate-300">
            Selected Window: <strong>{period.selected_start_date}</strong> to{" "}
            <strong>{period.selected_end_date}</strong> ({period.selected_days_count} days) · Actual Evidence Coverage:{" "}
            <strong className="text-sky-300">
              {period.covered_days_count} day(s) ({(period.coverage_ratio * 100).toFixed(1)}%)
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="dashboard-period-picker" className="sr-only">
            Switch review period
          </label>
          <select
            id="dashboard-period-picker"
            value={activePeriodId}
            onChange={(e) => {
              setActivePeriodId(e.target.value);
              void loadBundle(e.target.value);
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Link
            href={`/ask?periodId=${period.id}`}
            className="rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-sky-300"
          >
            Ask Your Life →
          </Link>
          <Link
            href={`/planner?periodId=${period.id}`}
            className="rounded-xl border border-indigo-500 bg-indigo-950 px-3.5 py-2 text-xs font-bold text-indigo-100 hover:bg-indigo-900"
          >
            Next Year Planner →
          </Link>
        </div>
      </div>

      {/* Monthly Coverage Strip */}
      {period.coverage_months_json.length > 0 && (
        <section aria-label="Monthly uploaded evidence coverage" className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-sm font-bold text-white">
            Selected Window vs. Uploaded Evidence Coverage ({documents.length} source document
            {documents.length === 1 ? "" : "s"})
          </h2>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
            {period.coverage_months_json.map((m) => (
              <div
                key={m.monthKey}
                className={`rounded-xl border p-2 text-center text-xs ${
                  m.hasData
                    ? "border-emerald-700 bg-emerald-950/50 text-emerald-100"
                    : "border-slate-800 bg-slate-950 text-slate-400"
                }`}
              >
                <div className="font-mono font-bold">{m.monthKey}</div>
                <div className="mt-0.5 text-[11px]">
                  {m.hasData ? `${m.recordCount} rec · ${m.coveredDaysInMonth}d` : "No data"}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4.1 OVERVIEW INSIGHT CARDS (CLICKABLE FOR EVIDENCE) */}
      <section aria-labelledby="overview-insights-heading" className="space-y-4">
        <div>
          <h2 id="overview-insights-heading" className="text-lg font-bold text-white">
            Evidence-Backed Life Insights (Click Any Card to Inspect Source Records)
          </h2>
          <p className="text-xs text-slate-300">
            Every card distinguishes Verified Facts, Interpretations, Hypotheses, and Insufficient Data.
          </p>
        </div>

        {insights.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-xs text-slate-300">
            Run <strong>Analyze Personal History</strong> in{" "}
            <Link href="/create" className="font-bold text-sky-300 underline">
              Create
            </Link>{" "}
            to populate insights for this period.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {insights.map((ins) => (
              <button
                key={ins.id}
                type="button"
                onClick={() => setInspectedInsight(ins)}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900 p-4 text-left transition hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-sky-300 uppercase">
                      {SLOT_TITLES[ins.slot_key] ?? ins.slot_key.replace(/_/g, " ")}
                    </span>
                    <EpistemicBadge
                      epistemicClass={ins.epistemic_class}
                      evidenceStrength={ins.evidence_strength}
                    />
                  </div>
                  <h3 className="mt-2.5 text-base font-bold text-white">{ins.headline}</h3>
                  <p className="mt-1.5 text-xs text-slate-300">{ins.explanation}</p>
                </div>
                <div className="mt-3 border-t border-slate-800 pt-2 text-[11px] font-semibold text-sky-300">
                  {ins.relevant_start_date ? `Dates: ${ins.relevant_start_date}` : "Inspect evidence & missing-data notes →"}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* CLICKABLE EVIDENCE PROVENANCE MODAL */}
      {inspectedInsight && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="evidence-drawer-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
        >
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <EpistemicBadge
                  epistemicClass={inspectedInsight.epistemic_class}
                  evidenceStrength={inspectedInsight.evidence_strength}
                />
                <h3 id="evidence-drawer-title" className="mt-2 text-lg font-bold text-white">
                  {SLOT_TITLES[inspectedInsight.slot_key] ?? inspectedInsight.slot_key}: {inspectedInsight.headline}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close evidence inspector"
                onClick={() => setInspectedInsight(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-sm text-slate-200">{inspectedInsight.explanation}</p>

            {inspectedInsight.missing_information && (
              <div className="mt-3 rounded-xl border border-amber-800 bg-amber-950/50 p-3 text-xs text-amber-100">
                <strong>Missing Information / Coverage Note:</strong> {inspectedInsight.missing_information}
              </div>
            )}

            <div className="mt-4 space-y-2">
              <h4 className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                Supporting Uploaded Records ({inspectedEvidenceLinks.length})
              </h4>
              {inspectedEvidenceLinks.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No direct record citations (marked Insufficient Data to avoid speculation).
                </p>
              ) : (
                inspectedEvidenceLinks.map((link) => {
                  const rec = recordMap.get(link.extracted_record_id);
                  const doc = docMap.get(link.source_document_id);
                  return (
                    <div key={link.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
                      <div className="flex flex-wrap justify-between gap-2 text-sky-300">
                        <span className="font-semibold">
                          <FileText className="mr-1 inline h-3.5 w-3.5" />
                          {doc?.original_filename ?? "Uploaded record"}
                        </span>
                        <span>{rec?.occurred_on ?? "Undated"}</span>
                      </div>
                      <p className="mt-1 text-slate-200">&ldquo;{link.evidence_quote}&rdquo;</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4.2 INTERACTIVE MONTHLY LIFE TIMELINE */}
      <section aria-labelledby="timeline-heading" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="timeline-heading" className="flex items-center gap-2 text-lg font-bold text-white">
              <Calendar className="h-5 w-5 text-sky-400" />
              Interactive Chronological Life Timeline
            </h2>
            <p className="text-xs text-slate-300">Filter by month to explore milestones, challenges, projects, and turning points.</p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter timeline by month">
            <button
              type="button"
              onClick={() => setSelectedMonthFilter("all")}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                selectedMonthFilter === "all" ? "bg-sky-400 text-slate-950" : "bg-slate-800 text-slate-200"
              }`}
            >
              All Months ({events.length})
            </button>
            {timelineMonths.map((mk) => (
              <button
                key={mk}
                type="button"
                onClick={() => setSelectedMonthFilter(mk)}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                  selectedMonthFilter === mk ? "bg-sky-400 text-slate-950" : "bg-slate-800 text-slate-200"
                }`}
              >
                {mk}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <p className="text-xs text-slate-400">No dated timeline events extracted for this filter.</p>
        ) : (
          <ol className="space-y-3 border-l-2 border-sky-700 pl-4">
            {filteredEvents.map((ev) => (
              <li key={ev.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-sky-300">{ev.start_date}</span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-200 uppercase">
                      {ev.event_kind.replace(/_/g, " ")}
                      {ev.project_lifecycle ? ` · ${ev.project_lifecycle}` : ""}
                    </span>
                  </div>
                  <EpistemicBadge epistemicClass={ev.epistemic_class} evidenceStrength={ev.evidence_strength} />
                </div>
                <h3 className="mt-2 text-sm font-bold text-white">{ev.title}</h3>
                <p className="mt-1 text-xs text-slate-300">{ev.summary}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* 4.3 TIME-INVESTMENT ANALYSIS (RECORDED VS ESTIMATED VS UNAVAILABLE) */}
      <section aria-labelledby="time-investment-heading" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <h2 id="time-investment-heading" className="flex items-center gap-2 text-lg font-bold text-white">
            <Clock className="h-5 w-5 text-sky-400" />
            Time-Investment Breakdown (Recorded vs. Estimated)
          </h2>
          <p className="text-xs text-slate-300">
            Percentages appear strictly when recorded durations support them. Categories lacking duration data are
            transparently marked unavailable. Click any active bar to inspect underlying records.
          </p>
        </div>

        <div className="space-y-3">
          {fullPeriodTimeInvestments.map((ti) => {
            const pctWidth = ti.recorded_share_pct ?? 0;
            return (
              <div key={ti.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-white uppercase">{ti.category.replace(/_/g, " ")}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    {ti.availability_status === "insufficient_data" ? (
                      <span className="text-slate-400">Unavailable (Insufficient duration data)</span>
                    ) : (
                      <>
                        <span className="text-emerald-300">
                          Recorded: {(ti.recorded_minutes / 60).toFixed(1)}h
                          {ti.recorded_share_pct !== null ? ` (${ti.recorded_share_pct}%)` : ""}
                        </span>
                        {ti.estimated_minutes > 0 && (
                          <span className="text-amber-300">
                            Estimated: ~{(ti.estimated_minutes / 60).toFixed(1)}h
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectedTimeCategory(ti)}
                          className="font-bold text-sky-300 underline"
                        >
                          Inspect {ti.supporting_record_ids.length} record(s)
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-400"
                    style={{ width: `${Math.min(100, pctWidth)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {inspectedTimeCategory && (
          <div className="rounded-xl border border-sky-700 bg-slate-950 p-4 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-white uppercase">
                Records Behind {inspectedTimeCategory.category.replace(/_/g, " ")} Time Chart
              </strong>
              <button
                type="button"
                onClick={() => setInspectedTimeCategory(null)}
                className="text-slate-300 underline"
              >
                Close
              </button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {inspectedTimeCategory.supporting_record_ids.map((rid) => {
                const rec = recordMap.get(rid);
                if (!rec) return null;
                return (
                  <li key={rid} className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-200">
                    <span className="font-mono text-sky-300">{rec.occurred_on ?? "Undated"}</span> ·{" "}
                    <span className="font-semibold uppercase">[{rec.duration_source}]</span>{" "}
                    {rec.duration_minutes ? `${rec.duration_minutes} mins — ` : ""}
                    {rec.normalized_text}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* 4.4 PEOPLE, PROJECTS, SKILLS & POSTPONED AMBITIONS */}
      <section aria-labelledby="entities-heading" className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 id="entities-heading" className="flex items-center gap-2 text-lg font-bold text-white">
          <Users className="h-5 w-5 text-sky-400" />
          People, Projects, Skills &amp; Postponed Ambitions
        </h2>
        {entities.length === 0 ? (
          <p className="text-xs text-slate-400">No named people or projects extracted yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {entities.map((ent) => (
              <div key={ent.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">
                    {ent.name}{" "}
                    <span className="font-normal text-slate-400">
                      ({ent.entity_type.replace(/_/g, " ")}
                      {ent.lifecycle_state ? ` · ${ent.lifecycle_state}` : ""})
                    </span>
                  </span>
                  <EpistemicBadge epistemicClass={ent.epistemic_class} />
                </div>
                <p className="mt-1.5 text-slate-300">{ent.qualitative_role_summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function PersonalDashboardPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading dashboard...</p>}>
      <PersonalDashboardInner />
    </Suspense>
  );
}
