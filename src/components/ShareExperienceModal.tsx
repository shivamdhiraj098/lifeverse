"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, ExternalLink, Share2, X } from "lucide-react";

export function ShareExperienceModal({
  isOpen,
  onClose,
  title,
  shareUrl,
  storyImageUrl,
  experienceType,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  shareUrl: string;
  storyImageUrl: string;
  experienceType: "life_game" | "goal_quest" | "illustrated_post";
}) {
  const [copied, setCopied] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const fullUrl =
    shareUrl.startsWith("http") || typeof window === "undefined"
      ? shareUrl
      : `${window.location.origin}${shareUrl}`;

  // Ensure the downloadable Story asset is always a real 1080x1920 PNG ready for Instagram Stories.
  const pngDownloadUrl = storyImageUrl.endsWith("/story-png")
    ? storyImageUrl
    : storyImageUrl.endsWith("/story")
      ? `${storyImageUrl}-png`
      : `${storyImageUrl}${storyImageUrl.includes("?") ? "&" : "?"}format=png`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({
          title,
          text:
            experienceType === "illustrated_post"
              ? `View my illustrated milestone "${title}" on LIFEVERSE`
              : `Play my interactive journey "${title}" on LIFEVERSE`,
          url: fullUrl,
        });
      } catch {
        // User dismissed share sheet
      }
    } else {
      await handleCopy();
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${title} — ${fullUrl}`)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(fullUrl)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-heading"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="share-modal-heading" className="text-xl font-bold text-white">
              Share Experience &amp; Instagram Story (9:16)
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Followers can play or view directly in their browser—no app install required.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="flex flex-col items-center rounded-xl border border-slate-800 bg-slate-950 p-4">
            <span className="mb-2 text-xs font-semibold tracking-wider text-sky-300 uppercase">
              9:16 Instagram Story Preview
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pngDownloadUrl}
              alt={`9:16 Instagram Story card for ${title}`}
              className="aspect-[9/16] w-56 rounded-xl border border-slate-700 object-cover shadow-lg"
            />
            <a
              href={pngDownloadUrl}
              download={`lifeverse-story-${experienceType}.png`}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <Download className="h-4 w-4" />
              1. Download 9:16 Story PNG (1080×1920)
            </a>
          </div>

          <div className="flex flex-col justify-between space-y-5">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <h3 className="text-sm font-bold text-white">How to Share on Instagram Stories</h3>
              <ol className="mt-2 list-inside list-decimal space-y-1.5 text-xs text-slate-300">
                <li>Download the 9:16 vertical Story card on the left.</li>
                <li>Copy your unique experience URL below.</li>
                <li>Open Instagram Stories, select the downloaded Story image.</li>
                <li>
                  Tap Instagram&apos;s <strong>Link Sticker</strong> and paste your URL manually
                  (Instagram does not auto-create clickable links from images).
                </li>
              </ol>
            </div>

            <div>
              <label htmlFor="shareable-experience-url" className="block text-xs font-semibold text-slate-300">
                Unique Experience URL
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="shareable-experience-url"
                  type="text"
                  readOnly
                  value={fullUrl}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-sky-200"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-500 bg-sky-950 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied!" : "2. Copy Link"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <Share2 className="h-4 w-4" />
                Native Share
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                WhatsApp
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-700 bg-blue-950 px-3 py-2 text-xs font-semibold text-blue-100 hover:bg-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                Facebook
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
