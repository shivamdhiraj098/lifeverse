import React, { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";
import { getEnvConfig } from "@/config/env";
import { AppNavigation, type NavUserSummary } from "@/components/AppNavigation";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";

export const metadata: Metadata = {
  title: "LIFEVERSE — AI-Powered Social Network for Playable Life Experiences",
  description:
    "Transform real-life journeys, achievements, and personal growth into playable 16-bit pixel-art games, illustrated stories, and private personal intelligence.",
};

async function AuthenticatedNavigationHeader() {
  await connection();
  const env = getEnvConfig();
  let navUser: NavUserSummary | null = null;

  if (env.dataBackendMode !== "unconfigured_production") {
    try {
      const actor = await getOptionalAuthenticatedActor();
      if (actor) {
        const { data } = getProviders();
        const [profile, notifications] = await Promise.all([
          data.getProfileById(actor.userId),
          data.listNotifications(actor.userId),
        ]);
        if (profile) {
          navUser = {
            id: profile.id,
            username: profile.username,
            displayName: profile.display_name,
            character: profile.character_identity_json,
            unreadNotificationsCount: notifications.filter((n) => !n.is_read).length,
          };
        }
      }
    } catch {
      navUser = null;
    }
  }

  return (
    <AppNavigation
      user={navUser}
      isDemoMode={env.dataBackendMode === "local_demo"}
      isLiveAI={env.aiBackendMode === "gemini_live"}
    />
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-slate-950 text-slate-100">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-sky-400 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-slate-950"
        >
          Skip to main content
        </a>
        <Suspense fallback={<header className="h-24 border-b border-slate-800 bg-slate-950" />}>
          <AuthenticatedNavigationHeader />
        </Suspense>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">
          <Suspense fallback={<p className="text-sm text-slate-300">Loading LIFEVERSE...</p>}>
            {children}
          </Suspense>
        </main>
        <footer className="border-t border-slate-900 bg-slate-950 px-4 py-6 text-center text-xs text-slate-400">
          LIFEVERSE · Private Personal Intelligence stays locked in your Private Vault; only experiences you explicitly
          publish appear on public profiles or links.
        </footer>
      </body>
    </html>
  );
}
