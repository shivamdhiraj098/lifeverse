"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, UserCheck, UserPlus } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setBusy(true);
    try {
      const endpoint = tab === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        tab === "login"
          ? { email, password }
          : { email, password, username, displayName };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMessage(json.error?.message ?? "Authentication failed.");
        return;
      }
      router.push("/create");
      router.refresh();
    } catch {
      setErrorMessage("Network error while contacting authentication server.");
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string) => {
    setErrorMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: "DemoQuest2026!" }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMessage(json.error?.message ?? "Demo sign-in unavailable in production Supabase mode.");
        return;
      }
      router.push("/create");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <h1 className="text-2xl font-black text-white">Welcome to LIFEVERSE</h1>
        <p className="mt-1 text-sm text-slate-300">
          Turn your real-life journals, logs, and milestones into private personal intelligence and playable 16-bit
          experiences.
        </p>

        <div className="mt-5 flex gap-2" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "login"}
            onClick={() => {
              setTab("login");
              setErrorMessage(null);
            }}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-bold ${
              tab === "login"
                ? "bg-sky-400 text-slate-950"
                : "border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "register"}
            onClick={() => {
              setTab("register");
              setErrorMessage(null);
            }}
            className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-bold ${
              tab === "register"
                ? "bg-sky-400 text-slate-950"
                : "border border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800"
            }`}
          >
            Create Account
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-700 bg-rose-950/90 px-4 py-3 text-sm font-medium text-rose-100"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={submitForm} className="mt-5 space-y-4">
          {tab === "register" && (
            <>
              <div>
                <label htmlFor="auth-username" className="block text-xs font-bold text-slate-200">
                  Username (letters, numbers, underscores)
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={30}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="jordan_quest"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-400"
                />
              </div>
              <div>
                <label htmlFor="auth-displayname" className="block text-xs font-bold text-slate-200">
                  Display Name
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-400"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-bold text-slate-200">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-400"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-bold text-slate-200">
              Password (minimum 8 characters)
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={tab === "register" ? 8 : 1}
              autoComplete={tab === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus-visible:outline-2 focus-visible:outline-sky-400"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-black text-slate-950 hover:bg-sky-300 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            {tab === "login" ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {busy ? "Working..." : tab === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>
      </div>

      <section
        aria-labelledby="demo-accounts-heading"
        className="rounded-2xl border border-amber-800/70 bg-amber-950/30 p-5"
      >
        <div className="flex items-center gap-2 text-amber-200">
          <Sparkles className="h-4 w-4" />
          <h2 id="demo-accounts-heading" className="text-sm font-bold">
            Local Development / Demo Sample Accounts
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-300">
          Explore LIFEVERSE immediately without external API credentials using seeded sample creators, or create a brand
          new account above.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => quickDemoLogin("maya@demo.lifeverse.local")}
            className="rounded-xl border border-amber-700 bg-slate-900 px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <div className="font-bold text-amber-200">Enter as @maya_pixel</div>
            <div className="text-slate-300">Published Q1 16-bit Maker Game</div>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => quickDemoLogin("alex@demo.lifeverse.local")}
            className="rounded-xl border border-amber-700 bg-slate-900 px-3.5 py-2.5 text-left text-xs font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <div className="font-bold text-amber-200">Enter as @alex_runner</div>
            <div className="text-slate-300">Published Marathon Story Post</div>
          </button>
        </div>
      </section>
    </div>
  );
}
