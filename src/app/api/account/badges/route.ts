import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";

export async function GET() {
  try {
    const actor = await requireAuthenticatedActor();
    const { data } = getProviders();
    const earned = await data.listUserBadges(actor.userId, actor.userId);

    return NextResponse.json({
      badges: earned.map(({ userBadge, definition }) => ({
        id: userBadge.id,
        badgeDefinitionId: definition.id,
        slug: definition.slug,
        title: definition.title,
        description: definition.description,
        badgeCategory: definition.badge_category,
        spriteKey: definition.sprite_key,
        publicAwardSummary: userBadge.public_award_summary,
        awardedAt: userBadge.awarded_at,
      })),
    });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
