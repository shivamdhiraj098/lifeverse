import { NextRequest, NextResponse } from "next/server";
import { DEMO_SESSION_COOKIE } from "@/lib/crypto-session";
import { NotFoundError, toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { refreshUserGamificationAndRankings } from "@/services/lifeverse-service";
import { ProfileUpdateSchema } from "@/types/schemas";

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data, env } = getProviders();
    const profile = await data.getProfileById(actor.userId);
    if (!profile) throw new NotFoundError("Profile not found.");
    return NextResponse.json({ actor, profile, mode: env.dataBackendMode });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    const { data, ai, image, env } = getProviders();
    const parsed = ProfileUpdateSchema.parse(await request.json());

    const updated = await data.updateProfile(actor.userId, {
      ...(parsed.displayName !== undefined ? { display_name: parsed.displayName } : {}),
      ...(parsed.bio !== undefined ? { bio: parsed.bio } : {}),
      ...(parsed.profileVisibility !== undefined ? { profile_visibility: parsed.profileVisibility } : {}),
      ...(parsed.leaderboardOptIn !== undefined ? { leaderboard_opt_in: parsed.leaderboardOptIn } : {}),
      ...(parsed.showProgressStats !== undefined ? { show_progress_stats: parsed.showProgressStats } : {}),
      ...(parsed.showBadges !== undefined ? { show_badges: parsed.showBadges } : {}),
      ...(parsed.characterIdentity !== undefined
        ? { character_identity_json: parsed.characterIdentity }
        : {}),
    });

    if (parsed.leaderboardOptIn !== undefined) {
      await refreshUserGamificationAndRankings(
        { data, ai, image, appUrl: env.appUrl },
        actor.userId,
      );
    }

    return NextResponse.json({ profile: updated });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}

export async function DELETE() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data, env } = getProviders();
    await data.deleteAccountAndAllData(actor.userId);

    const response = NextResponse.json({ deleted: true });
    response.cookies.set(DEMO_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProduction,
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
