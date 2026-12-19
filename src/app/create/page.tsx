"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  FileUp,
  Gamepad2,
  Image as ImageIcon,
  Lock,
  Rocket,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ProvenancePill } from "@/components/EpistemicBadge";
import { ShareExperienceModal } from "@/components/ShareExperienceModal";
import { LazyPhaserLifeGame } from "@/modules/game-engine/LazyPhaserLifeGame";
import { SAMPLE_DEMO_JOURNAL_MD } from "@/providers/data/seed-data";
import type {
  AnalysisPeriodRecord,
  GameBlueprintRecord,
  GameThemeId,
  IllustratedPostRecord,
  IllustrationStylePreset,
  ProcessingJobRecord,
  PublishedExperienceRecord,
  SourceDocumentRecord,
  SourceKind,
} from "@/types/domain";

interface EarnedBadgeOption {
  id: string;
  slug: string;
  title: string;
  badgeCategory: string;
  publicAwardSummary: string;
}

export default function CreateExperiencePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  const [periods, setPeriods] = useState<AnalysisPeriodRecord[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [documents, setDocuments] = useState<SourceDocumentRecord[]>([]);
  const [jobs, setJobs] = useState<ProcessingJobRecord[]>([]);
  const [earnedBadges, setEarnedBadges] = useState<EarnedBadgeOption[]>([]);
  const [selectedBadgeIds, setSelectedBadgeIds] = useState<string[]>([]);

  // New period form
  const [periodTitle, setPeriodTitle] = useState("My 2026 Life Review");
  const [startDate, setStartDate] = useState("2026-01-01");
  const [endDate, setEndDate] = useState("2026-12-31");
  const [optionalGoal, setOptionalGoal] = useState("");

  // Upload form
  const [sourceKind, setSourceKind] = useState<SourceKind>("journal");
  const [inlineFilename, setInlineFilename] = useState("2026-journal.md");
  const [inlineContent, setInlineContent] = useState("");
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  // Analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<string | null>(null);

  // Creation studio tabs
  const [studioTab, setStudioTab] = useState<"life_game" | "illustrated_post" | "goal_quest">("life_game");

  // Option A: Life Game & Optional Goal Quest customization
  const [gameTitle, setGameTitle] = useState("");
  const [gameTheme, setGameTheme] = useState<GameThemeId>("retro_city");
  const [levelCount, setLevelCount] = useState(4);
  const [stagesPerLevel, setStagesPerLevel] = useState(1);
  const [goalQuestPrompt, setGoalQuestPrompt] = useState("");

  // Option B: Illustrated Post customization
  const [postHeadline, setPostHeadline] = useState("Shipped My Flagship 2026 Project");
  const [postCaption, setPostCaption] = useState(
    "Focused on one priority at a time and delivered a real milestone with supportive teammates.",
  );
  const [postDateLabel, setPostDateLabel] = useState("Q1 2026");
  const [postStyle, setPostStyle] = useState<IllustrationStylePreset>("pixel_16bit");

  // Generated Draft Preview & Explicit Consent Publishing
  const [generatingExperience, setGeneratingExperience] = useState(false);
  const [draftExperience, setDraftExperience] = useState<PublishedExperienceRecord | null>(null);
  const [draftBlueprint, setDraftBlueprint] = useState<GameBlueprintRecord | null>(null);
  const [draftPost, setDraftPost] = useState<IllustratedPostRecord | null>(null);

  const [publishVisibility, setPublishVisibility] = useState<"public" | "followers_only">("public");
  const [consentChecked, setConsentChecked] = useState(false);
  const [publishedShareUrl, setPublishedShareUrl] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadEarnedBadges = useCallback(async () => {
    const res = await fetch("/api/account/badges");
    if (!res.ok) return;
    const json = (await res.json()) as { badges: EarnedBadgeOption[] };
    setEarnedBadges(json.badges);
  }, []);

  const loadPeriodDetails = useCallback(async (pid: string) => {
    const res = await fetch(`/api/periods/${pid}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      period: AnalysisPeriodRecord;
      documents: SourceDocumentRecord[];
      jobs?: ProcessingJobRecord[];
    };
    setDocuments(json.documents);
    setJobs(json.jobs ?? []);
    setPeriods((prev) => prev.map((p) => (p.id === pid ? json.period : p)));
    if (json.period.optional_goal_input) {
      setGoalQuestPrompt(json.period.optional_goal_input);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const statusRes = await fetch("/api/status");
      const statusJson = (await statusRes.json()) as { actor: { userId: string } | null };
      if (!statusJson.actor) {
        setIsSignedIn(false);
        setAuthChecked(true);
        return;
      }
      setIsSignedIn(true);
      const [pRes] = await Promise.all([fetch("/api/periods"), loadEarnedBadges()]);
      if (pRes.ok) {
        const pJson = (await pRes.json()) as { periods: AnalysisPeriodRecord[] };
        setPeriods(pJson.periods);
        if (pJson.periods[0]) {
          setSelectedPeriodId(pJson.periods[0].id);
          await loadPeriodDetails(pJson.periods[0].id);
        }
      }
      setAuthChecked(true);
    })();
  }, [loadEarnedBadges, loadPeriodDetails]);

  const activePeriod = periods.find((p) => p.id === selectedPeriodId) ?? null;

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch("/api/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: periodTitle,
        selectedStartDate: startDate,
        selectedEndDate: endDate,
        optionalGoalInput: optionalGoal.trim() || null,
      }),
    });
    const json = (await res.json()) as { period?: AnalysisPeriodRecord; error?: { message: string } };
    if (!res.ok || !json.period) {
      setErrorMsg(json.error?.message ?? "Unable to create date range.");
      return;
    }
    setPeriods((prev) => [json.period!, ...prev]);
    setSelectedPeriodId(json.period.id);
    setDocuments([]);
    if (json.period.optional_goal_input) {
      setGoalQuestPrompt(json.period.optional_goal_input);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !selectedPeriodId) return;
    setErrorMsg(null);
    setUploadStatusMsg("Uploading & validating files...");

    const formData = new FormData();
    formData.append("sourceKind", sourceKind);
    for (const f of Array.from(files)) {
      formData.append("files", f);
    }

    const res = await fetch(`/api/periods/${selectedPeriodId}/upload`, {
      method: "POST",
      body: formData,
    });
    const json = (await res.json()) as {
      uploads?: Array<{ insertedRecordsCount: number; duplicatesSkippedCount: number; coverage: { humanSummary: string } }>;
      error?: { message: string };
    };
    if (!res.ok || !json.uploads) {
      setErrorMsg(json.error?.message ?? "Upload failed validation.");
      setUploadStatusMsg(null);
      return;
    }

    const totalInserted = json.uploads.reduce((s, u) => s + u.insertedRecordsCount, 0);
    const totalDupes = json.uploads.reduce((s, u) => s + u.duplicatesSkippedCount, 0);
    const cov = json.uploads[json.uploads.length - 1]?.coverage.humanSummary ?? "";
    setUploadStatusMsg(
      `Extracted ${totalInserted} normalized record(s) (${totalDupes} duplicate(s) skipped). ${cov}`,
    );
    await loadPeriodDetails(selectedPeriodId);
  };

  const handleInlineUpload = async (contentOverride?: string, filenameOverride?: string) => {
    if (!selectedPeriodId) return;
    const content = contentOverride ?? inlineContent;
    if (!content.trim()) {
      setErrorMsg("Enter journal/log text or choose a file first.");
      return;
    }
    setErrorMsg(null);
    const res = await fetch(`/api/periods/${selectedPeriodId}/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: filenameOverride ?? inlineFilename,
        sourceKind,
        content,
      }),
    });
    const json = (await res.json()) as {
      uploads?: Array<{ insertedRecordsCount: number; duplicatesSkippedCount: number; coverage: { humanSummary: string } }>;
      error?: { message: string };
    };
    if (!res.ok || !json.uploads?.[0]) {
      setErrorMsg(json.error?.message ?? "Unable to extract records.");
      return;
    }
    const u = json.uploads[0];
    setUploadStatusMsg(
      `Indexed ${u.insertedRecordsCount} record(s) (${u.duplicatesSkippedCount} duplicate(s) skipped). ${u.coverage.humanSummary}`,
    );
    if (!contentOverride) setInlineContent("");
    await loadPeriodDetails(selectedPeriodId);
  };

  const handleRunAnalysis = async () => {
    if (!selectedPeriodId) return;
    setErrorMsg(null);
    setAnalyzing(true);
    try {
      const res = await fetch(`/api/periods/${selectedPeriodId}/analyze`, { method: "POST" });
      const json = (await res.json()) as {
        coverageAcknowledgment?: string;
        events?: Array<{ title: string; start_date: string }>;
        error?: { message: string };
      };
      if (!res.ok) {
        setErrorMsg(json.error?.message ?? "Analysis failed.");
        return;
      }
      setAnalysisSummary(json.coverageAcknowledgment ?? "Analysis completed.");
      if (json.events?.[0]) {
        setPostHeadline(json.events[0].title);
        setPostDateLabel(json.events[0].start_date);
      }
      await Promise.all([loadPeriodDetails(selectedPeriodId), loadEarnedBadges()]);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateGame = async (mode: "life_game" | "goal_quest") => {
    if (!selectedPeriodId) return;
    setErrorMsg(null);
    setGeneratingExperience(true);
    setPublishedShareUrl(null);
    setConsentChecked(false);
    try {
      const res = await fetch("/api/experiences/generate-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId: selectedPeriodId,
          gameMode: mode,
          customTitle: gameTitle.trim() || undefined,
          themeId: gameTheme,
          desiredLevelCount: levelCount,
          stagesPerLevel,
          goalOverride: mode === "goal_quest" ? goalQuestPrompt : undefined,
        }),
      });
      const json = (await res.json()) as {
        experience?: PublishedExperienceRecord;
        blueprint?: GameBlueprintRecord;
        error?: { message: string };
      };
      if (!res.ok || !json.experience || !json.blueprint) {
        setErrorMsg(json.error?.message ?? "Unable to generate game blueprint.");
        return;
      }
      setDraftExperience(json.experience);
      setDraftBlueprint(json.blueprint);
      setDraftPost(null);
    } finally {
      setGeneratingExperience(false);
    }
  };

  const handleGeneratePost = async () => {
    if (!selectedPeriodId) return;
    setErrorMsg(null);
    setGeneratingExperience(true);
    setPublishedShareUrl(null);
    setConsentChecked(false);
    try {
      const res = await fetch("/api/experiences/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId: selectedPeriodId,
          headline: postHeadline,
          caption: postCaption,
          dateLabel: postDateLabel,
          stylePreset: postStyle,
          attachedBadgeIds: selectedBadgeIds,
        }),
      });
      const json = (await res.json()) as {
        experience?: PublishedExperienceRecord;
        post?: IllustratedPostRecord;
        error?: { message: string };
      };
      if (!res.ok || !json.experience || !json.post) {
        setErrorMsg(json.error?.message ?? "Unable to generate illustrated post.");
        return;
      }
      setDraftExperience(json.experience);
      setDraftPost(json.post);
      setDraftBlueprint(null);
    } finally {
      setGeneratingExperience(false);
    }
  };

  const handleSavePostEdits = async () => {
    if (!draftExperience || !draftPost) return;
    setErrorMsg(null);
    const res = await fetch(`/api/experiences/${draftExperience.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        headline: postHeadline,
        caption: postCaption,
        dateLabel: postDateLabel,
        stylePreset: postStyle,
        attachedBadgeIds: selectedBadgeIds,
      }),
    });
    const json = (await res.json()) as {
      experience?: PublishedExperienceRecord;
      post?: IllustratedPostRecord;
      error?: { message?: string };
    };
    if (!res.ok || !json.experience || !json.post) {
      setErrorMsg(json.error?.message ?? "Unable to update illustrated post.");
      return;
    }
    setDraftExperience(json.experience);
    setDraftPost(json.post);
  };

  const togglePostBadge = (badgeId: string) => {
    setSelectedBadgeIds((prev) => {
      if (prev.includes(badgeId)) return prev.filter((id) => id !== badgeId);
      if (prev.length >= 6) return prev;
      return [...prev, badgeId];
    });
  };

  const handlePublish = async () => {
    if (!draftExperience || !consentChecked) return;
    setErrorMsg(null);
    const res = await fetch(`/api/experiences/${draftExperience.id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        visibility: publishVisibility,
        explicitConsentConfirmed: true,
      }),
    });
    const json = (await res.json()) as {
      experience?: PublishedExperienceRecord;
      shareUrl?: string;
      error?: { message: string };
    };
    if (!res.ok || !json.experience || !json.shareUrl) {
      setErrorMsg(json.error?.message ?? "Publishing failed.");
      return;
    }
    setDraftExperience(json.experience);
    setPublishedShareUrl(json.shareUrl);
    setShareModalOpen(true);
  };

  if (!authChecked) {
    return <p className="text-sm text-slate-300">Checking session...</p>;
  }

  if (!isSignedIn) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-sky-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Sign In to Create &amp; Analyze Your History</h1>
        <p className="mt-2 text-sm text-slate-300">
          Your uploaded journals, calendar exports, and private intelligence stay strictly locked to your account.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex items-center rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-300"
        >
          Go to Sign In / Demo Access
        </Link>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-black text-white">Create Experience &amp; Upload Personal History</h1>
        <p className="mt-1 text-sm text-slate-300">
          1. Select your review date range · 2. Upload journals/CSVs/calendars (stored privately) · 3. Run AI analysis ·
          4. Preview &amp; explicitly publish a playable 2D Life Game, Illustrated Post, or Optional Goal Quest.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-700 bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-100"
        >
          {errorMsg}
        </div>
      )}

      {/* STEP 1: SELECT OR CREATE DATE RANGE */}
      <section className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreatePeriod}
          className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
        >
          <h2 className="text-base font-bold text-white">1. New Custom Date Range</h2>
          <div>
            <label htmlFor="period-title" className="block text-xs font-bold text-slate-200">
              Review Period Title
            </label>
            <input
              id="period-title"
              type="text"
              required
              value={periodTitle}
              onChange={(e) => setPeriodTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="period-start" className="block text-xs font-bold text-slate-200">
                Start Date
              </label>
              <input
                id="period-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="period-end" className="block text-xs font-bold text-slate-200">
                End Date
              </label>
              <input
                id="period-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="optional-goal-input" className="block text-xs font-bold text-slate-200">
              Optional Future Goal (Unlocks Independent Goal Quest Game — Leave Blank for Normal Flow)
            </label>
            <input
              id="optional-goal-input"
              type="text"
              maxLength={300}
              value={optionalGoal}
              onChange={(e) => setOptionalGoal(e.target.value)}
              placeholder="e.g., Launch my first SaaS product or Run a full marathon"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            className="rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300"
          >
            Create Review Period
          </button>
        </form>

        {/* ACTIVE PERIOD & DATA COVERAGE SUMMARY */}
        <div className="space-y-4 rounded-2xl border border-indigo-900 bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Active Review Window &amp; Data Coverage</h2>
            {activePeriod && <ProvenancePill source={activePeriod.generation_source} />}
          </div>

          {periods.length === 0 ? (
            <p className="text-xs text-slate-300">
              Create your first date range on the left to start uploading records.
            </p>
          ) : (
            <>
              <div>
                <label htmlFor="select-active-period" className="block text-xs font-bold text-slate-200">
                  Selected Period
                </label>
                <select
                  id="select-active-period"
                  value={selectedPeriodId}
                  onChange={(e) => {
                    setSelectedPeriodId(e.target.value);
                    void loadPeriodDetails(e.target.value);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.selected_start_date} → {p.selected_end_date})
                    </option>
                  ))}
                </select>
              </div>

              {activePeriod && (
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-200">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-400">Selected Window:</span>
                      <div className="font-bold text-white">
                        {activePeriod.selected_start_date} → {activePeriod.selected_end_date} (
                        {activePeriod.selected_days_count} days)
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400">Actual Uploaded Coverage:</span>
                      <div className="font-bold text-sky-300">
                        {activePeriod.covered_days_count} covered day(s) (
                        {(activePeriod.coverage_ratio * 100).toFixed(1)}%)
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-slate-300">
                    Covered Span:{" "}
                    {activePeriod.covered_start_date
                      ? `${activePeriod.covered_start_date} to ${activePeriod.covered_end_date}`
                      : "No dated records uploaded yet"}
                  </p>
                  <p className="mt-1 text-slate-300">
                    Contributing Sources ({documents.length}):{" "}
                    {documents.length > 0
                      ? documents.map((d) => `${d.original_filename} (${d.extracted_records_count})`).join(", ")
                      : "None yet"}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* STEP 2 & 3: DATA UPLOAD + AI ANALYSIS */}
      {activePeriod && (
        <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                2. Upload Personal Records (.md, .txt, .csv, .ics, .json, .log, .pdf, .docx)
              </h2>
              <p className="text-xs text-slate-300">
                Original files are validated via non-executing parsers (macro-free DOCX &amp; PDF supported) and stored
                inside a private bucket.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleInlineUpload(SAMPLE_DEMO_JOURNAL_MD, "sample-q1-2026-journal.md")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-600 bg-amber-950 px-3.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-900"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Sample Q1 2026 Journal (3-Month Partial Coverage)
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div>
                <label htmlFor="upload-source-kind" className="block text-xs font-bold text-slate-200">
                  Source Category
                </label>
                <select
                  id="upload-source-kind"
                  value={sourceKind}
                  onChange={(e) => setSourceKind(e.target.value as SourceKind)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  <option value="journal">Personal Journal Entries</option>
                  <option value="calendar">Calendar Export (.ics)</option>
                  <option value="csv">CSV Activity / Time Log (.csv)</option>
                  <option value="project_log">Project Log</option>
                  <option value="personal_note">Personal Notes</option>
                  <option value="activity_record">Activity Record</option>
                  <option value="achievement_record">Achievement Record</option>
                  <option value="other">Other Supported Text Document</option>
                </select>
              </div>

              <div>
                <label htmlFor="file-upload-input" className="block text-xs font-bold text-slate-200">
                  Upload File(s) (Max 10 MB; text, CSV, ICS, JSON, PDF, or macro-free DOCX)
                </label>
                <input
                  id="file-upload-input"
                  type="file"
                  multiple
                  accept=".txt,.md,.csv,.ics,.json,.log,.pdf,.docx"
                  onChange={handleFileUpload}
                  className="mt-1 block w-full text-xs text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-400 file:px-3 file:py-2 file:text-xs file:font-bold file:text-slate-950"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div className="flex items-center justify-between">
                <label htmlFor="inline-journal-textarea" className="text-xs font-bold text-slate-200">
                  Or Paste Dated Journal / Project Log Directly
                </label>
                <input
                  type="text"
                  aria-label="Inline entry filename"
                  value={inlineFilename}
                  onChange={(e) => setInlineFilename(e.target.value)}
                  className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200"
                />
              </div>
              <textarea
                id="inline-journal-textarea"
                rows={4}
                value={inlineContent}
                onChange={(e) => setInlineContent(e.target.value)}
                placeholder="2026-02-14 — Spent 2 hours building Project: Atlas with Sam. Shipped first milestone!"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => handleInlineUpload()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500 bg-sky-950 px-3.5 py-1.5 text-xs font-bold text-sky-100 hover:bg-sky-900"
              >
                <FileUp className="h-3.5 w-3.5" />
                Extract &amp; Index Text Entry
              </button>
            </div>
          </div>

          {uploadStatusMsg && (
            <div role="status" className="rounded-xl border border-emerald-800 bg-emerald-950/60 p-3 text-xs text-emerald-100">
              {uploadStatusMsg}
            </div>
          )}

          {/* STEP 3: RUN AI PERSONAL HISTORY ANALYSIS */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
            <div>
              <h3 className="text-sm font-bold text-white">3. Run Personal History Analysis Engine</h3>
              <p className="text-xs text-slate-300">
                Extracts timeline events, time-investment charts, and 15 epistemic insights without fabricating missing
                months.
              </p>
            </div>
            <button
              type="button"
              disabled={analyzing}
              onClick={handleRunAnalysis}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-indigo-300 disabled:opacity-60"
            >
              <Rocket className="h-4 w-4" />
              {analyzing ? "Analyzing Records..." : "Analyze Personal History"}
            </button>
          </div>

          {analysisSummary && (
            <div className="space-y-3 rounded-xl border border-indigo-700 bg-indigo-950/50 p-4 text-xs text-indigo-100">
              <div className="flex items-center gap-2 font-bold text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Personal Intelligence Updated
              </div>
              <p>{analysisSummary}</p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/dashboard?periodId=${activePeriod.id}`}
                  className="rounded-lg bg-indigo-400 px-3 py-1.5 font-bold text-slate-950 hover:bg-indigo-300"
                >
                  Open Private Dashboard →
                </Link>
                <Link
                  href={`/ask?periodId=${activePeriod.id}`}
                  className="rounded-lg border border-indigo-500 px-3 py-1.5 font-bold text-indigo-100 hover:bg-indigo-900"
                >
                  Ask Your Life Chatbot →
                </Link>
                <Link
                  href={`/planner?periodId=${activePeriod.id}`}
                  className="rounded-lg border border-indigo-500 px-3 py-1.5 font-bold text-indigo-100 hover:bg-indigo-900"
                >
                  Open Next Year Planner →
                </Link>
              </div>
            </div>
          )}

          {jobs.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
              <div className="font-bold text-slate-200">Recent Processing Jobs ({jobs.length})</div>
              <ul className="mt-2 space-y-1.5">
                {jobs.slice(0, 4).map((job) => (
                  <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                    <span className="font-mono text-[11px] text-sky-300">
                      {job.job_type} · {job.status.toUpperCase()} ({job.progress_pct}%)
                    </span>
                    <span>{job.step_message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* STEP 4: CONTENT CREATION STUDIO (OPTION A, OPTION B, OPTIONAL GOAL QUEST) */}
      {activePeriod && (
        <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div>
            <h2 className="text-base font-bold text-white">
              4. Transform Analyzed Experiences into Playable Games or Illustrated Stories
            </h2>
            <p className="text-xs text-slate-300">
              Every generated creation starts as a <strong>Private Draft</strong> until you preview and explicitly
              approve public publishing.
            </p>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Experience format selector">
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === "life_game"}
              onClick={() => setStudioTab("life_game")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                studioTab === "life_game"
                  ? "bg-sky-400 text-slate-950"
                  : "border border-slate-700 bg-slate-950 text-slate-200"
              }`}
            >
              <Gamepad2 className="h-4 w-4" />
              Option A: Playable 2D Life Game
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === "illustrated_post"}
              onClick={() => setStudioTab("illustrated_post")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                studioTab === "illustrated_post"
                  ? "bg-sky-400 text-slate-950"
                  : "border border-slate-700 bg-slate-950 text-slate-200"
              }`}
            >
              <ImageIcon className="h-4 w-4" />
              Option B: Illustrated Social Post
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === "goal_quest"}
              onClick={() => setStudioTab("goal_quest")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                studioTab === "goal_quest"
                  ? "bg-emerald-400 text-slate-950"
                  : "border border-slate-700 bg-slate-950 text-slate-200"
              }`}
            >
              <Sparkles className="h-4 w-4" />
              Optional: Independent Goal Quest
            </button>
          </div>

          {studioTab === "life_game" && (
            <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950 p-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label htmlFor="life-game-title" className="block text-xs font-bold text-slate-200">
                  Custom Game Title (Optional)
                </label>
                <input
                  id="life-game-title"
                  type="text"
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                  placeholder={`${activePeriod.title} — 16-Bit Journey`}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="life-game-theme" className="block text-xs font-bold text-slate-200">
                  16-Bit Pixel Theme
                </label>
                <select
                  id="life-game-theme"
                  value={gameTheme}
                  onChange={(e) => setGameTheme(e.target.value as GameThemeId)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  <option value="retro_city">Retro City Skyline</option>
                  <option value="emerald_valley">Emerald Valley</option>
                  <option value="midnight_lab">Midnight Cyber Lab</option>
                  <option value="sunset_harbor">Sunset Harbor</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="life-game-levels" className="block text-xs font-bold text-slate-200">
                    Levels (1–6)
                  </label>
                  <input
                    id="life-game-levels"
                    type="number"
                    min={1}
                    max={6}
                    value={levelCount}
                    onChange={(e) => setLevelCount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="life-game-stages" className="block text-xs font-bold text-slate-200">
                    Stages/Lvl
                  </label>
                  <input
                    id="life-game-stages"
                    type="number"
                    min={1}
                    max={3}
                    value={stagesPerLevel}
                    onChange={(e) => setStagesPerLevel(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div className="md:col-span-4">
                <button
                  type="button"
                  disabled={generatingExperience}
                  onClick={() => handleGenerateGame("life_game")}
                  className="rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                >
                  {generatingExperience ? "Generating Blueprint..." : "Generate Playable 2D Life Game Draft"}
                </button>
              </div>
            </div>
          )}

          {studioTab === "illustrated_post" && (
            <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950 p-4 md:grid-cols-2">
              <div>
                <label htmlFor="post-headline" className="block text-xs font-bold text-slate-200">
                  Milestone Headline
                </label>
                <input
                  id="post-headline"
                  type="text"
                  value={postHeadline}
                  onChange={(e) => setPostHeadline(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="post-date-label" className="block text-xs font-bold text-slate-200">
                    Date / Range Label
                  </label>
                  <input
                    id="post-date-label"
                    type="text"
                    value={postDateLabel}
                    onChange={(e) => setPostDateLabel(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="post-style" className="block text-xs font-bold text-slate-200">
                    Visual Style
                  </label>
                  <select
                    id="post-style"
                    value={postStyle}
                    onChange={(e) => setPostStyle(e.target.value as IllustrationStylePreset)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="pixel_16bit">16-Bit Pixel Scene</option>
                    <option value="retro_storybook">Retro Storybook</option>
                    <option value="arcade_poster">Arcade Achievement Poster</option>
                  </select>
                </div>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="post-caption" className="block text-xs font-bold text-slate-200">
                  Story Description
                </label>
                <textarea
                  id="post-caption"
                  rows={3}
                  value={postCaption}
                  onChange={(e) => setPostCaption(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-white"
                />
              </div>

              <fieldset className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3 md:col-span-2">
                <legend className="px-1 text-xs font-bold text-slate-200">
                  Attach Earned Achievement Badges (optional, {selectedBadgeIds.length}/6 selected)
                </legend>
                {earnedBadges.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No earned badges yet. Analyze your personal records, complete goals, or play community games to
                    unlock deterministic badges you can display on illustrated posts.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {earnedBadges.map((badge) => {
                      const checked = selectedBadgeIds.includes(badge.id);
                      const disabled = !checked && selectedBadgeIds.length >= 6;
                      return (
                        <label
                          key={badge.id}
                          className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-xs ${
                            checked
                              ? "border-amber-500 bg-amber-950/40 text-amber-100"
                              : "border-slate-700 bg-slate-950 text-slate-200"
                          } ${disabled ? "opacity-50" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => togglePostBadge(badge.id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-600"
                          />
                          <span>
                            <span className="block font-bold">★ {badge.title}</span>
                            <span className="block text-[11px] text-slate-400">
                              {badge.badgeCategory.replace(/_/g, " ")}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              <div className="flex flex-wrap gap-2 md:col-span-2">
                <button
                  type="button"
                  disabled={generatingExperience}
                  onClick={handleGeneratePost}
                  className="rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                >
                  {generatingExperience ? "Generating Illustration..." : "Generate Character-Consistent Illustrated Post"}
                </button>
                {draftPost && (
                  <button
                    type="button"
                    onClick={handleSavePostEdits}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700"
                  >
                    Save &amp; Regenerate Draft Post
                  </button>
                )}
              </div>
            </div>
          )}

          {studioTab === "goal_quest" && (
            <div className="space-y-3 rounded-xl border border-emerald-900 bg-slate-950 p-4">
              <p className="text-xs text-slate-300">
                <strong>Optional Independent Goal Quest:</strong> Generates a separate playable projection toward a
                future goal without altering your Life Game, Illustrated Posts, Dashboard, Chatbot, or Planner. Future
                steps without historical precedent are transparently labeled <em>Hypothetical</em>.
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label htmlFor="goal-quest-input" className="block text-xs font-bold text-slate-200">
                    Future Goal Prompt
                  </label>
                  <input
                    id="goal-quest-input"
                    type="text"
                    value={goalQuestPrompt}
                    onChange={(e) => setGoalQuestPrompt(e.target.value)}
                    placeholder="e.g., Launch my indie SaaS to 100 paying customers"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label htmlFor="goal-quest-theme" className="block text-xs font-bold text-slate-200">
                    Pixel Theme
                  </label>
                  <select
                    id="goal-quest-theme"
                    value={gameTheme}
                    onChange={(e) => setGameTheme(e.target.value as GameThemeId)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="emerald_valley">Emerald Valley</option>
                    <option value="retro_city">Retro City Skyline</option>
                    <option value="midnight_lab">Midnight Cyber Lab</option>
                    <option value="sunset_harbor">Sunset Harbor</option>
                  </select>
                </div>
              </div>
              <button
                type="button"
                disabled={generatingExperience}
                onClick={() => handleGenerateGame("goal_quest")}
                className="rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
              >
                {generatingExperience ? "Building Goal Quest..." : "Generate Independent Goal Quest Draft"}
              </button>
            </div>
          )}

          {/* STEP 5: PREVIEW & EXPLICIT CONSENT PUBLISHING GATE */}
          {draftExperience && (
            <div className="space-y-5 rounded-2xl border border-sky-800 bg-slate-950 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-xs font-bold text-sky-300">
                    STATUS: {draftExperience.visibility.toUpperCase()}
                  </span>
                  <h3 className="mt-1 text-lg font-bold text-white">5. Preview &amp; Explicit Publishing Consent</h3>
                </div>
                <ProvenancePill source={draftExperience.generation_source} />
              </div>

              {draftBlueprint && (
                <LazyPhaserLifeGame
                  blueprint={draftBlueprint.blueprint_json}
                  experienceId={draftExperience.id}
                />
              )}

              {draftPost && (
                <div className="mx-auto max-w-xl space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/media/${draftExperience.id}/illustration?t=${encodeURIComponent(draftPost.updated_at)}`}
                    alt={draftPost.headline}
                    className="aspect-square w-full rounded-xl border border-slate-700 object-cover"
                  />
                  <div className="text-xs font-bold text-sky-300">{draftPost.date_label}</div>
                  <h4 className="text-lg font-black text-white">{draftPost.headline}</h4>
                  <p className="text-xs text-slate-200">{draftPost.caption}</p>
                </div>
              )}

              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <label htmlFor="publish-visibility" className="block text-xs font-bold text-slate-200">
                      Audience Visibility
                    </label>
                    <select
                      id="publish-visibility"
                      value={publishVisibility}
                      onChange={(e) => setPublishVisibility(e.target.value as "public" | "followers_only")}
                      className="mt-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="public">Public (Shareable Link &amp; Community Feed)</option>
                      <option value="followers_only">Followers Only</option>
                    </select>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-600"
                  />
                  <span>
                    <strong>Explicit Publishing Consent:</strong> I have previewed this sanitized experience and approve
                    publishing it under the selected visibility. Raw uploaded files and private dashboard insights remain
                    private, and I can revoke this link at any time.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!consentChecked}
                    onClick={handlePublish}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300 disabled:opacity-40"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Publish Experience
                  </button>

                  {publishedShareUrl && (
                    <>
                      <Link
                        href={
                          draftExperience.experience_type === "illustrated_post"
                            ? `/post/${draftExperience.public_slug}`
                            : `/play/${draftExperience.public_slug}`
                        }
                        className="rounded-xl border border-emerald-600 bg-emerald-950 px-4 py-2.5 text-xs font-bold text-emerald-100 hover:bg-emerald-900"
                      >
                        Open Live Public Page →
                      </Link>
                      <button
                        type="button"
                        onClick={() => setShareModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500 bg-sky-950 px-4 py-2.5 text-xs font-bold text-sky-100 hover:bg-sky-900"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        9:16 Instagram Story &amp; Share Link
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {draftExperience && publishedShareUrl && (
        <ShareExperienceModal
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          title={draftExperience.title}
          shareUrl={publishedShareUrl}
          storyImageUrl={`/api/media/${draftExperience.id}/story-png`}
          experienceType={draftExperience.experience_type}
        />
      )}
    </div>
  );
}
