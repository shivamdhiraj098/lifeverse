import React from "react";
import type { EpistemicClass, EvidenceStrength, GenerationSource } from "@/types/domain";

export function EpistemicBadge({
  epistemicClass,
  evidenceStrength,
}: {
  epistemicClass: EpistemicClass;
  evidenceStrength?: EvidenceStrength;
}) {
  if (evidenceStrength === "insufficient_data") {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300 ring-1 ring-slate-600">
        Insufficient Data
      </span>
    );
  }

  const styles: Record<EpistemicClass, { label: string; cls: string }> = {
    verified_fact: {
      label: "Verified Fact",
      cls: "bg-emerald-950 text-emerald-200 ring-emerald-600",
    },
    interpretation: {
      label: "Interpretation",
      cls: "bg-sky-950 text-sky-200 ring-sky-600",
    },
    hypothesis: {
      label: "Hypothesis",
      cls: "bg-amber-950 text-amber-200 ring-amber-600",
    },
  };

  const info = styles[epistemicClass];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${info.cls}`}>
      {info.label}
      {evidenceStrength ? ` · ${evidenceStrength}` : ""}
    </span>
  );
}

export function ProvenancePill({ source }: { source: GenerationSource }) {
  if (source === "gemini_live") {
    return (
      <span className="inline-flex items-center rounded-md bg-indigo-950 px-2 py-0.5 text-xs font-medium text-indigo-200 ring-1 ring-indigo-500">
        Live Gemini AI
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-amber-950 px-2 py-0.5 text-xs font-medium text-amber-200 ring-1 ring-amber-600">
      Rule-Based Demo Engine
    </span>
  );
}
