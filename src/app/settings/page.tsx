"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Settings, ShieldOff, Trash2, Upload } from "lucide-react";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";
import type { ProfileRecord, ProfileVisibility, PublishedExperienceRecord } from "@/types/domain";

interface RuntimeFlags {
  dataBackendMode: string;
  aiBackendMode: string;
  imageBackendMode: string;
  hasSupabaseCredentials: boolean;
  hasGeminiApiKey: boolean;
  hasImageGenerationKey: boolean;
  hasEmailProviderKey: boolean;
}

export default function SettingsAndPrivacyPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [runtime, setRuntime] = useState<RuntimeFlags | null>(null);
  const [experiences, setExperiences] = useState<PublishedExperienceRecord[]>([]);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>("public");
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(false);
  const [showProgressStats, setShowProgressStats] = useState(false);
  const [showBadges, setShowBadges] = useState(true);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    void (async () => {
      const [statusRes, accRes] = await Promise.all([fetch("/api/status"), fetch("/api/account")]);
      if (statusRes.ok) {
        const sJson = (await statusRes.json()) as { runtime: RuntimeFlags };
        setRuntime(sJson.runtime);
      }
      if (accRes.status === 401) {
        setLoading(false);
        return;
      }
      if (accRes.ok) {
        const aJson = (await accRes.json()) as { profile: ProfileRecord };
        const p = aJson.profile;
        setProfile(p);
        setDisplayName(p.display_name);
        setBio(p.bio);
        setProfileVisibility(p.profile_visibility);
        setLeaderboardOptIn(p.leaderboard_opt_in);
        setShowProgressStats(p.show_progress_stats);
        setShowBadges(p.show_badges);

        // Fetch owner's experiences for link management & revocation
        const feedRes = await fetch("/api/account/experiences");
        if (feedRes.ok) {
          const eJson = (await feedRes.json()) as { experiences: PublishedExperienceRecord[] };
          setExperiences(eJson.experiences);
        }
      }
      setLoading(false);
    })();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        bio,
        profileVisibility,
        leaderboardOptIn,
        showProgressStats,
        showBadges,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { profile: ProfileRecord };
      setProfile(json.profile);
      setStatusMsg("Profile and privacy settings saved.");
      router.refresh();
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg("Uploading avatar & deriving consistent 2D character traits...");
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/account/avatar", {
      method: "POST",
      body: formData,
    });
    const json = (await res.json()) as { profile?: ProfileRecord; error?: { message: string } };
    if (res.ok && json.profile) {
      setProfile(json.profile);
      setStatusMsg("Profile photo stored privately and 2D character identity updated!");
      router.refresh();
    } else {
      setStatusMsg(json.error?.message ?? "Avatar upload failed.");
    }
  };

  const revokeLink = async (experienceId: string) => {
    const res = await fetch(`/api/experiences/${experienceId}/revoke`, { method: "POST" });
    if (res.ok) {
      const json = (await res.json()) as { experience: PublishedExperienceRecord };
      setExperiences((prev) => prev.map((x) => (x.id === experienceId ? json.experience : x)));
      setStatusMsg("Public experience link and media access revoked immediately.");
    }
  };

  const deleteEntireAccount = async () => {
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
      router.push("/login");
      router.refresh();
    }
  };

  if (loading) return <p className="text-sm text-slate-300">Loading settings...</p>;

  if (!profile) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-sky-400" />
        <h1 className="mt-3 text-xl font-bold text-white">Sign In to Manage Settings &amp; Privacy</h1>
        <Link href="/login" className="mt-5 inline-flex rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950">
          Sign In
        </Link>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-white">
          <Settings className="h-6 w-6 text-sky-400" />
          Account, Character Identity &amp; Privacy Controls
        </h1>
        <p className="mt-1 text-xs text-slate-300">
          Control your public profile visibility, opt-in leaderboard participation, revocable links, and external
          provider integrations.
        </p>
      </div>

      {statusMsg && (
        <div role="status" className="rounded-xl border border-sky-700 bg-sky-950/60 p-3 text-xs font-semibold text-sky-100">
          {statusMsg}
        </div>
      )}

      {/* Profile Photo & Consistent 2D Character Identity */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center gap-4">
          <PixelAvatarSvg
            character={profile.character_identity_json}
            size={64}
            label="Your anchored 2D pixel character"
          />
          <div>
            <h2 className="text-base font-bold text-white">
              Character Identity Reference (v{profile.character_identity_json.referenceVersion})
            </h2>
            <p className="text-xs text-slate-300">
              Upload a profile picture (PNG, JPEG, WebP, or SVG) to anchor a consistent 2D character across your games
              and illustrated posts. Original photos remain in private storage.
            </p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300">
          <Upload className="h-4 w-4" />
          Upload Profile Picture
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg"
            onChange={handleAvatarUpload}
            className="sr-only"
          />
        </label>
      </section>

      {/* Profile & Privacy Preferences */}
      <form onSubmit={saveSettings} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-base font-bold text-white">Profile &amp; Privacy Boundaries</h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-displayname" className="block text-xs font-bold text-slate-200">
              Display Name
            </label>
            <input
              id="settings-displayname"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="settings-visibility" className="block text-xs font-bold text-slate-200">
              Social Profile Visibility
            </label>
            <select
              id="settings-visibility"
              value={profileVisibility}
              onChange={(e) => setProfileVisibility(e.target.value as ProfileVisibility)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="public">Public</option>
              <option value="followers_only">Followers Only</option>
              <option value="private">Private (Only Me)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="settings-bio" className="block text-xs font-bold text-slate-200">
            Public Bio
          </label>
          <textarea
            id="settings-bio"
            rows={2}
            maxLength={400}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white"
          />
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-200">
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={leaderboardOptIn}
              onChange={(e) => setLeaderboardOptIn(e.target.checked)}
            />
            <span>
              <strong>Opt in to Normalized Leaderboards</strong> (Off by default; unchecking immediately removes your
              public ranking snapshots)
            </span>
          </label>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={showProgressStats}
              onChange={(e) => setShowProgressStats(e.target.checked)}
            />
            <span>Show summary progress statistics on my public profile</span>
          </label>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={showBadges}
              onChange={(e) => setShowBadges(e.target.checked)}
            />
            <span>Display my unlocked gaming badges on my profile</span>
          </label>
        </div>

        <button
          type="submit"
          className="rounded-xl bg-sky-400 px-5 py-2.5 text-xs font-black text-slate-950 hover:bg-sky-300"
        >
          Save Profile &amp; Privacy Settings
        </button>
      </form>

      {/* Shared Experiences & Instant Link Revocation */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-base font-bold text-white">Shared Experience Links &amp; Instant Revocation</h2>
        <p className="text-xs text-slate-300">
          Revoking a link immediately disables public viewing, playing, and private media streaming (
          <code>410 Gone</code>).
        </p>

        {experiences.length === 0 ? (
          <p className="text-xs text-slate-400">You have not generated any draft or published experiences yet.</p>
        ) : (
          <div className="space-y-2.5">
            {experiences.map((exp) => (
              <div
                key={exp.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs"
              >
                <div>
                  <div className="font-bold text-white">{exp.title}</div>
                  <div className="font-mono text-slate-400">
                    /{exp.experience_type === "illustrated_post" ? "post" : "play"}/{exp.public_slug} · Status:{" "}
                    <strong className="text-sky-300">{exp.visibility}</strong>
                  </div>
                </div>
                {(exp.visibility === "public" || exp.visibility === "followers_only") && (
                  <button
                    type="button"
                    onClick={() => revokeLink(exp.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-700 bg-rose-950 px-3 py-1.5 font-bold text-rose-100 hover:bg-rose-900"
                  >
                    <ShieldOff className="h-3.5 w-3.5" />
                    Revoke Access
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* External Provider Integration Readiness */}
      {runtime && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-xs">
          <h2 className="text-base font-bold text-white">External Provider Configuration Status</h2>
          <p className="text-slate-300">
            Configure environment variables in <code>.env.local</code> (documented in <code>.env.example</code>) when
            live credentials are ready.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="font-bold text-white">Database &amp; Auth Backend</div>
              <div className="mt-1 text-sky-300">
                {runtime.hasSupabaseCredentials
                  ? "Connected to Supabase"
                  : "Isolated Local Demo Mode (Add NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY)"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="font-bold text-white">Gemini Analysis &amp; RAG Chatbot</div>
              <div className="mt-1 text-sky-300">
                {runtime.hasGeminiApiKey
                  ? "Live Gemini API Active"
                  : "Deterministic Rule-Based Engine (Add GEMINI_API_KEY)"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="font-bold text-white">AI Illustration Generator</div>
              <div className="mt-1 text-sky-300">
                {runtime.hasImageGenerationKey
                  ? "Live AI Image Provider Active"
                  : "Deterministic 16-Bit SVG Renderer (Add IMAGE_GENERATION_API_KEY or GEMINI_API_KEY)"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="font-bold text-white">Transactional Email</div>
              <div className="mt-1 text-sky-300">
                {runtime.hasEmailProviderKey ? "Configured" : "Optional (Add EMAIL_PROVIDER_API_KEY)"}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Secure Account & Data Deletion */}
      <section className="space-y-3 rounded-2xl border border-rose-900 bg-rose-950/30 p-5 text-xs">
        <h2 className="text-base font-bold text-white">Secure Account &amp; Personal Data Deletion</h2>
        <p className="text-slate-300">
          Permanently deletes your account, raw uploaded files, extracted records, private insights, Ask Your Life chat
          history, goals, and published experiences.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-700 bg-rose-950 px-4 py-2 font-bold text-rose-100 hover:bg-rose-900"
          >
            <Trash2 className="h-4 w-4" />
            Delete Account &amp; All Personal Data
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={deleteEntireAccount}
              className="rounded-xl bg-rose-500 px-4 py-2 font-black text-slate-950 hover:bg-rose-400"
            >
              Confirm Permanent Deletion
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 font-bold text-white"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
