"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart, MessageCircle, Share2, Sparkles } from "lucide-react";
import type { CharacterIdentity, ReactionKind } from "@/types/domain";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import { ShareExperienceModal } from "@/components/ShareExperienceModal";

export interface CommentItemDTO {
  id: string;
  body: string;
  createdAt: string;
  author: {
    username: string;
    displayName: string;
    character: CharacterIdentity;
  };
}

export function ExperienceSocialBar({
  experienceId,
  experienceType,
  title,
  shareUrl,
  storyImageUrl,
  initialLikesCount,
  initialComments,
  canInteract,
}: {
  experienceId: string;
  experienceType: "life_game" | "goal_quest" | "illustrated_post";
  title: string;
  shareUrl: string;
  storyImageUrl: string;
  initialLikesCount: number;
  initialComments: CommentItemDTO[];
  canInteract: boolean;
}) {
  const router = useRouter();
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [activeReaction, setActiveReaction] = useState<ReactionKind | null>(null);
  const [comments, setComments] = useState<CommentItemDTO[]>(initialComments);
  const [commentBody, setCommentBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const sendReaction = async (reactionKind: ReactionKind) => {
    if (!canInteract) {
      router.push("/login");
      return;
    }
    setFeedbackError(null);
    const res = await fetch(`/api/experiences/${experienceId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reactionKind }),
    });
    if (res.ok) {
      const json = (await res.json()) as { reactionsCount: number; viewerReaction: ReactionKind };
      setLikesCount(json.reactionsCount);
      setActiveReaction(json.viewerReaction);
    } else {
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setFeedbackError(json.error?.message ?? "Unable to save reaction.");
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    if (!canInteract) {
      router.push("/login");
      return;
    }
    setFeedbackError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/experiences/${experienceId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      if (res.ok) {
        const json = (await res.json()) as { comment: CommentItemDTO };
        setComments((prev) => [...prev, json.comment]);
        setCommentBody("");
      } else {
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setFeedbackError(json.error?.message ?? "Unable to post comment.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Reactions, sharing, and community comments"
      className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { kind: "like", label: "Like", icon: Heart },
              { kind: "celebrate", label: "Celebrate", icon: Sparkles },
              { kind: "inspired", label: "Inspired", icon: Sparkles },
              { kind: "cheer", label: "Cheer", icon: Heart },
            ] as const
          ).map(({ kind, label, icon: Icon }) => (
            <button
              key={kind}
              type="button"
              onClick={() => sendReaction(kind)}
              aria-pressed={activeReaction === kind}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                activeReaction === kind
                  ? "bg-sky-400 text-slate-950"
                  : "border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800"
              } focus-visible:outline-2 focus-visible:outline-sky-400`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
          <span className="ml-2 text-xs font-semibold text-slate-300">
            {likesCount} reaction{likesCount === 1 ? "" : "s"} · {comments.length} comment
            {comments.length === 1 ? "" : "s"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          <Share2 className="h-4 w-4" />
          Share &amp; 9:16 Instagram Story
        </button>
      </div>

      <div className="space-y-3 border-t border-slate-800 pt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
          <MessageCircle className="h-4 w-4 text-sky-400" />
          Community Reflections ({comments.length})
        </h3>
        {feedbackError && (
          <div role="alert" className="rounded-lg border border-rose-700 bg-rose-950 px-3 py-2 text-xs text-rose-100">
            {feedbackError}
          </div>
        )}

        {comments.length === 0 ? (
          <p className="text-xs text-slate-400">No comments yet. Be the first to encourage this journey!</p>
        ) : (
          <ul className="space-y-2.5">
            {comments.map((c) => (
              <li key={c.id} className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3">
                <PixelAvatarSvg character={c.author.character} size={34} label={`${c.author.displayName} avatar`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/u/${c.author.username}`}
                      className="text-xs font-bold text-sky-300 hover:underline"
                    >
                      @{c.author.username}
                    </Link>
                    <span className="text-[11px] text-slate-400">{c.createdAt.slice(0, 10)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-200">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submitComment} className="flex gap-2">
          <label htmlFor={`comment-input-${experienceId}`} className="sr-only">
            Write a supportive comment
          </label>
          <input
            id={`comment-input-${experienceId}`}
            type="text"
            maxLength={1000}
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder={canInteract ? "Share encouragement on this journey..." : "Sign in to leave a comment"}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus-visible:outline-2 focus-visible:outline-sky-400"
          />
          <button
            type="submit"
            disabled={submitting}
            className="shrink-0 rounded-xl border border-sky-500 bg-sky-950 px-4 py-2 text-xs font-bold text-sky-100 hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            {submitting ? "Posting..." : "Post"}
          </button>
        </form>
      </div>

      <ShareExperienceModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        title={title}
        shareUrl={shareUrl}
        storyImageUrl={storyImageUrl}
        experienceType={experienceType}
      />
    </section>
  );
}
