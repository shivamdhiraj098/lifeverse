import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getOptionalAuthenticatedActor, getProviders } from "@/providers/registry";
import type { GoalCategory, LeaderboardBoardType, LeaderboardWindowKey } from "@/types/domain";

export async function GET(request: NextRequest) {
  try {
    const viewer = await getOptionalAuthenticatedActor();
    const { data } = getProviders();

    const boardParam = request.nextUrl.searchParams.get("boardType") ?? "personal_improvement";
    const boardType: LeaderboardBoardType =
      boardParam === "goal_category" || boardParam === "consistency"
        ? boardParam
        : "personal_improvement";

    const goalCategory = (request.nextUrl.searchParams.get("goalCategory") ?? "fitness") as GoalCategory;
    const windowKey = (request.nextUrl.searchParams.get("window") ?? "year") as LeaderboardWindowKey;
    const friendsOnly = request.nextUrl.searchParams.get("friendsOnly") === "true";

    const rankings = await data.queryLeaderboard({
      boardType,
      goalCategory: boardType === "goal_category" ? goalCategory : null,
      windowKey,
      friendsOnlyForUserId: friendsOnly && viewer ? viewer.userId : null,
    });

    return NextResponse.json({
      boardType,
      goalCategory: boardType === "goal_category" ? goalCategory : null,
      windowKey,
      friendsOnly,
      entries: rankings.map(({ snapshot, profile, rank }) => ({
        rank,
        normalizedScore: snapshot.normalized_score,
        formula: snapshot.formula_explanation_json,
        computedAt: snapshot.computed_at,
        user: {
          id: profile.id,
          username: profile.username,
          displayName: profile.display_name,
          character: profile.character_identity_json,
        },
      })),
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
