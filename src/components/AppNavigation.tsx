"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CalendarCheck2,
  Compass,
  Gamepad2,
  Home,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageSquareText,
  PlusSquare,
  Settings,
  Trophy,
  User,
} from "lucide-react";
import type { CharacterIdentity } from "@/types/domain";
import { PixelAvatarSvg } from "@/components/PixelAvatarSvg";

export interface NavUserSummary {
  id: string;
  username: string;
  displayName: string;
  character: CharacterIdentity;
  unreadNotificationsCount: number;
}

export function AppNavigation({
  user,
  isDemoMode,
  isLiveAI,
}: {
  user: NavUserSummary | null;
  isDemoMode: boolean;
  isLiveAI: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const publicNav = [
    { href: "/", label: "Home", icon: Home },
    { href: "/explore", label: "Explore", icon: Compass },
    { href: "/create", label: "Create", icon: PlusSquare },
    { href: "/play", label: "Play", icon: Gamepad2 },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
    {
      href: user ? `/u/${user.username}` : "/login",
      label: "Profile",
      icon: User,
    },
    {
      href: "/notifications",
      label: "Notifications",
      icon: Bell,
      badgeCount: user?.unreadNotificationsCount ?? 0,
    },
  ];

  const privateVaultNav = [
    { href: "/dashboard", label: "Personal Dashboard", icon: LayoutDashboard },
    { href: "/ask", label: "Ask Your Life", icon: MessageSquareText },
    { href: "/planner", label: "Next Year Planner", icon: CalendarCheck2 },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="border-b border-slate-800 bg-slate-950 text-slate-100">
      {(isDemoMode || !isLiveAI) && (
        <div
          role="status"
          className="border-b border-amber-800/60 bg-amber-950/80 px-4 py-1.5 text-center text-xs text-amber-100"
        >
          <strong>Development / Demo Transparency:</strong>{" "}
          {isDemoMode ? "Local Demo Storage Active (Supabase keys not configured). " : ""}
          {!isLiveAI
            ? "Deterministic Rule-Based Engine Active (Configure GEMINI_API_KEY in .env.local for live Gemini AI)."
            : ""}
        </div>
      )}

      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-lg font-black tracking-tight text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400 font-mono text-sm font-black text-slate-950">
              LV
            </span>
            <span>LIFEVERSE</span>
          </Link>
          <span className="hidden text-xs text-slate-300 lg:inline">
            Playable Life Experiences &amp; Personal Intelligence
          </span>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link
                href={`/u/${user.username}`}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-100 hover:border-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <PixelAvatarSvg character={user.character} size={28} label={`${user.displayName} avatar`} />
                <span>@{user.username}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In / Demo Access
            </Link>
          )}
        </div>
      </div>

      <nav
        aria-label="Primary platform navigation"
        className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-slate-900 px-4 py-2"
      >
        <ul className="flex flex-wrap items-center gap-1" aria-label="Public social navigation">
          {publicNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <li key={item.label}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-sky-400 text-slate-950"
                      : "text-slate-200 hover:bg-slate-900 hover:text-white"
                  } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badgeCount && item.badgeCount > 0 ? (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.2 text-[11px] font-bold text-white">
                      {item.badgeCount}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-indigo-900/80 bg-indigo-950/40 px-2 py-1">
          <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-bold tracking-wide text-indigo-300 uppercase">
            <Lock className="h-3 w-3" />
            Private Vault
          </span>
          <ul className="flex flex-wrap items-center gap-1" aria-label="Private personal intelligence navigation">
            {privateVaultNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? "bg-indigo-400 text-slate-950"
                        : "text-indigo-100 hover:bg-indigo-900/60"
                    } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </header>
  );
}
