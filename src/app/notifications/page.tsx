"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Lock } from "lucide-react";
import type { NotificationRecord } from "@/types/domain";

export default function NotificationsPage() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/notifications");
      if (res.status === 401) {
        setUnauthenticated(true);
        setLoading(false);
        return;
      }
      if (res.ok) {
        const json = (await res.json()) as { notifications: NotificationRecord[] };
        setNotifications(json.notifications);
      }
      setLoading(false);
    })();
  }, []);

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    }
  };

  if (loading) return <p className="text-sm text-slate-300">Loading notifications...</p>;

  if (unauthenticated) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-sky-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Sign In to View Notifications</h1>
        <Link href="/login" className="mt-5 inline-flex rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950">
          Sign In
        </Link>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-black text-white">
          <Bell className="h-6 w-6 text-sky-400" />
          Notifications
        </h1>
        {notifications.some((n) => !n.is_read) && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <CheckCheck className="h-4 w-4 text-emerald-400" />
            Mark All Read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-300">
          You&apos;re all caught up! New followers, badge unlocks, comments, and completed analysis jobs appear here.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`rounded-2xl border p-4 text-xs ${
                n.is_read
                  ? "border-slate-800 bg-slate-900 text-slate-300"
                  : "border-sky-700 bg-sky-950/30 text-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-sky-300 uppercase">
                  {n.kind.replace(/_/g, " ")}
                </span>
                <span className="text-slate-400">{n.created_at.slice(0, 16).replace("T", " ")}</span>
              </div>
              <p className="mt-1.5 text-sm">
                {n.kind === "new_follower" &&
                  `@${String(n.payload_json.actorUsername ?? "someone")} started following your journey.`}
                {n.kind === "experience_reaction" &&
                  `@${String(n.payload_json.actorUsername ?? "someone")} reacted (${String(n.payload_json.reactionKind)}) to "${String(n.payload_json.experienceTitle)}".`}
                {n.kind === "experience_comment" &&
                  `@${String(n.payload_json.actorUsername ?? "someone")} commented on "${String(n.payload_json.experienceTitle)}": "${String(n.payload_json.commentPreview)}"`}
                {n.kind === "badge_unlocked" &&
                  `Unlocked Gaming Badge: ${String(n.payload_json.badgeTitle)}!`}
                {n.kind === "job_completed" &&
                  `Completed Personal History Analysis for "${String(n.payload_json.periodTitle)}".`}
                {n.kind === "goal_milestone" && "Reached a new goal milestone!"}
              </p>
              <Link href={n.target_url} className="mt-2 inline-block font-bold text-sky-300 underline">
                Open →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
