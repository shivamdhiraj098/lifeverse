"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { UserCheck, UserPlus } from "lucide-react";

export function FollowButton({
  targetUserId,
  initialFollowing,
  disabled,
}: {
  targetUserId: string;
  initialFollowing: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(initialFollowing);
  const [loading, setLoading] = useState(false);

  const toggle = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/social/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId,
          action: following ? "unfollow" : "follow",
        }),
      });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        setFollowing(!following);
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={toggle}
      aria-pressed={following}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
        following
          ? "border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
          : "bg-sky-400 text-slate-950 hover:bg-sky-300"
      } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400`}
    >
      {following ? <UserCheck className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
      {following ? "Following" : "Follow"}
    </button>
  );
}
