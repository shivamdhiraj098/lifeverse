"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Lock, MessageSquareText, Send } from "lucide-react";
import { EpistemicBadge, ProvenancePill } from "@/components/EpistemicBadge";
import type { AnalysisPeriodRecord, ChatMessageRecord, ChatThreadRecord } from "@/types/domain";

const SUGGESTED_QUESTIONS = [
  "Why was March so stressful?",
  "When was I most productive?",
  "What were my biggest achievements?",
  "Which projects did I abandon or postpone?",
  "Who helped me the most?",
  "What patterns do you notice in my behaviour?",
];

function AskYourLifeInner() {
  const searchParams = useSearchParams();
  const requestedPeriodId = searchParams.get("periodId");

  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [periods, setPeriods] = useState<AnalysisPeriodRecord[]>([]);
  const [periodId, setPeriodId] = useState<string>("");

  const [threads, setThreads] = useState<ChatThreadRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadThreads = useCallback(async (pid: string, tid?: string | null) => {
    const url = tid
      ? `/api/ask?periodId=${encodeURIComponent(pid)}&threadId=${encodeURIComponent(tid)}`
      : `/api/ask?periodId=${encodeURIComponent(pid)}`;
    const res = await fetch(url);
    if (!res.ok) return;
    const json = (await res.json()) as {
      threads: ChatThreadRecord[];
      activeThreadId: string | null;
      messages: ChatMessageRecord[];
    };
    setThreads(json.threads);
    setActiveThreadId(json.activeThreadId);
    setMessages(json.messages);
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
          await loadThreads(initialPid);
        }
      }
      setLoading(false);
    })();
  }, [loadThreads, requestedPeriodId]);

  const sendQuestion = async (promptText?: string) => {
    const text = (promptText ?? question).trim();
    if (!text || !periodId) return;
    setErrorMsg(null);
    setAsking(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId,
          threadId: activeThreadId,
          question: text,
        }),
      });
      const json = (await res.json()) as {
        thread?: ChatThreadRecord;
        userMessage?: ChatMessageRecord;
        assistantMessage?: ChatMessageRecord;
        error?: { message: string };
      };
      if (!res.ok || !json.thread || !json.userMessage || !json.assistantMessage) {
        setErrorMsg(json.error?.message ?? "Unable to answer question.");
        return;
      }
      setActiveThreadId(json.thread.id);
      setMessages((prev) => [...prev, json.userMessage!, json.assistantMessage!]);
      if (!threads.some((t) => t.id === json.thread!.id)) {
        setThreads((prev) => [json.thread!, ...prev]);
      }
      if (!promptText) setQuestion("");
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-300">Loading Ask Your Life...</p>;
  }

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-indigo-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-indigo-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Ask Your Life (Private History Chatbot)</h1>
        <p className="mt-2 text-sm text-slate-300">Sign in to query your private uploaded records and insights.</p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950"
        >
          Sign In
        </Link>
      </section>
    );
  }

  if (periods.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h1 className="text-xl font-bold text-white">Ask Your Life</h1>
        <p className="mt-2 text-sm text-slate-300">
          Create a review period and upload records in{" "}
          <Link href="/create" className="font-bold text-sky-300 underline">
            Create
          </Link>{" "}
          first.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-800 bg-indigo-950/40 p-5">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-900 px-2.5 py-0.5 text-xs font-bold text-indigo-100">
            <Lock className="h-3 w-3" />
            PRIVATE RAG PERSONAL HISTORY CHATBOT
          </span>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-black text-white">
            <MessageSquareText className="h-6 w-6 text-sky-400" />
            Ask Your Life
          </h1>
          <p className="text-xs text-slate-300">
            Retrieves relevant dated records &amp; Dashboard insights instead of dumping your whole dataset, separating
            Verified Facts from Interpretations and Hypotheses.
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <label htmlFor="ask-period-select" className="sr-only">
            Select review period
          </label>
          <select
            id="ask-period-select"
            value={periodId}
            onChange={(e) => {
              setPeriodId(e.target.value);
              setActiveThreadId(null);
              void loadThreads(e.target.value, null);
            }}
            className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:w-auto"
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.covered_days_count}/{p.selected_days_count}d covered)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setActiveThreadId(null);
              setMessages([]);
            }}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            + New Thread
          </button>
        </div>
      </div>

      {/* Saved Conversation Thread Switcher */}
      {threads.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Previous chat threads">
          <span className="text-xs font-bold text-slate-400">Saved Threads:</span>
          {threads.slice(0, 6).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={activeThreadId === t.id}
              onClick={() => void loadThreads(periodId, t.id)}
              className={`max-w-[220px] truncate rounded-lg px-2.5 py-1 text-xs font-semibold ${
                activeThreadId === t.id
                  ? "bg-indigo-400 text-slate-950"
                  : "border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
              }`}
            >
              {t.title}
            </button>
          ))}
        </div>
      )}

      {/* Suggested Evidence Questions */}
      <div className="flex flex-wrap gap-2" aria-label="Suggested history questions">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={asking}
            onClick={() => sendQuestion(q)}
            className="rounded-full border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-sky-200 hover:border-sky-500 hover:bg-slate-800"
          >
            {q}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-700 bg-rose-950 p-3 text-xs text-rose-100">
          {errorMsg}
        </div>
      )}

      {/* Conversation Transcript */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Ask a question about your uploaded history above or type below.
          </p>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`rounded-2xl border p-4 text-xs ${
                  msg.role === "user"
                    ? "ml-auto max-w-2xl border-sky-800 bg-sky-950/50 text-white"
                    : "border-slate-800 bg-slate-950 text-slate-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sky-300 uppercase">
                    {msg.role === "user" ? "You" : "Ask Your Life"}
                  </strong>
                  {msg.role === "assistant" && msg.generation_source !== "user_input" && (
                    <ProvenancePill source={msg.generation_source} />
                  )}
                </div>

                <div className="mt-2 whitespace-pre-line break-words text-sm text-slate-100">{msg.content}</div>

                {msg.role === "assistant" && (
                  <div className="mt-4 space-y-3 border-t border-slate-800 pt-3">
                    {msg.epistemic_breakdown.verifiedFacts?.length > 0 && (
                      <div>
                        <EpistemicBadge epistemicClass="verified_fact" />
                        <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-200">
                          {msg.epistemic_breakdown.verifiedFacts.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.epistemic_breakdown.interpretations?.length > 0 && (
                      <div>
                        <EpistemicBadge epistemicClass="interpretation" />
                        <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-200">
                          {msg.epistemic_breakdown.interpretations.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.epistemic_breakdown.hypotheses?.length > 0 && (
                      <div>
                        <EpistemicBadge epistemicClass="hypothesis" />
                        <ul className="mt-1.5 list-inside list-disc space-y-1 text-amber-100">
                          {msg.epistemic_breakdown.hypotheses.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.epistemic_breakdown.missingDataNote && (
                      <div className="rounded-xl border border-amber-800 bg-amber-950/40 p-2.5 text-amber-100">
                        <strong>Missing Data Acknowledged:</strong> {msg.epistemic_breakdown.missingDataNote}
                      </div>
                    )}

                    {msg.citations.length > 0 && (
                      <div>
                        <div className="font-bold text-slate-300">Retrieved Evidence Citations:</div>
                        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                          {msg.citations.map((cit, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-[11px] text-slate-300"
                            >
                              <div className="font-mono font-bold text-sky-300">
                                {cit.occurredOn ?? "Period Insight"}{" "}
                                {cit.sourceFilename ? `· ${cit.sourceFilename}` : ""}
                              </div>
                              <div className="mt-0.5">{cit.excerpt}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion();
          }}
          className="mt-4 flex gap-2 border-t border-slate-800 pt-4"
        >
          <label htmlFor="ask-question-input" className="sr-only">
            Ask a question about your uploaded history
          </label>
          <input
            id="ask-question-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about specific months, stress triggers, achievements, people, or habits..."
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          />
          <button
            type="submit"
            disabled={asking}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-sky-300 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {asking ? "Retrieving..." : "Ask"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AskYourLifePage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-300">Loading chatbot...</p>}>
      <AskYourLifeInner />
    </Suspense>
  );
}
