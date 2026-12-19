import { describe, expect, it } from "vitest";
import { AuthorizationError, RevokedExperienceError } from "@/lib/errors";
import {
  computeMaxConsecutiveDayStreak,
  computeUserLeaderboardEntries,
  evaluateDeterministicBadges,
} from "@/modules/gamification/badges-and-leaderboards";
import { toPublicExperienceDTO, toPublicProfileDTO } from "@/modules/privacy/sanitizers";
import { DEFAULT_CHARACTER_IDENTITY, SEEDED_BADGE_DEFINITIONS } from "@/providers/data/seed-data";
import type { ProfileRecord, PublishedExperienceRecord } from "@/types/domain";

function makeProfile(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    username: "tester_one",
    display_name: "Tester One",
    bio: "Testing bio",
    avatar_storage_path: "priv/avatar.png",
    character_identity_json: DEFAULT_CHARACTER_IDENTITY,
    profile_visibility: "public",
    leaderboard_opt_in: false,
    show_progress_stats: false,
    show_badges: true,
    followers_count: 0,
    following_count: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Deterministic Badges, Opt-In Normalized Leaderboards & Privacy Sanitizers", () => {
  it("computes consecutive daily streaks accurately and awards deterministic badges", () => {
    const dates = [
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-04",
      "2026-01-05",
      "2026-01-06",
      "2026-01-07",
      "2026-01-07", // duplicate date should not inflate streak
    ];
    expect(computeMaxConsecutiveDayStreak(dates)).toBe(7);

    const awarded = evaluateDeterministicBadges({
      userId: "u1",
      definitions: SEEDED_BADGE_DEFINITIONS,
      existingBadgeSlugs: new Set(),
      records: dates.map((d, i) => ({
        id: `r-${i}`,
        user_id: "u1",
        period_id: "p1",
        source_document_id: "d1",
        record_hash: String(i).padStart(64, "0"),
        occurred_on: d,
        ended_on: null,
        date_precision: "day",
        in_selected_range: true,
        category: "learning",
        duration_minutes: 60,
        duration_source: "recorded",
        raw_excerpt: "Studied TypeScript",
        normalized_text: "Studied TypeScript",
        mentioned_people: [],
        mentioned_projects: [],
        sentiment_score: 0.5,
        embedding: null,
        created_at: "2026-01-08T00:00:00.000Z",
      })),
      events: [],
      goals: [],
      playSessions: [],
      publishedExperiences: [],
      distinctCommunityTargetsHelped: 1,
    });

    const slugs = awarded.map((a) => a.badgeDefinition.slug);
    expect(slugs).toContain("streak-7-days");
    expect(slugs).toContain("coding-explorer");
    expect(slugs).toContain("community-supporter");
    expect(slugs).not.toContain("streak-30-days");
  });

  it("enforces opt-in leaderboard default and resists upload-volume gaming", () => {
    const optedOut = makeProfile({ leaderboard_opt_in: false });
    expect(
      computeUserLeaderboardEntries({
        profile: optedOut,
        records: [],
        events: [],
        goals: [],
        checkins: [],
      }),
    ).toHaveLength(0);

    const optedIn = makeProfile({ leaderboard_opt_in: true });
    // 20 records dumped on the exact same date must only count as 1 distinct active day!
    const sameDaySpam = Array.from({ length: 20 }, (_, i) => ({
      id: `spam-${i}`,
      user_id: optedIn.id,
      period_id: "p1",
      source_document_id: "d1",
      record_hash: String(i).padStart(64, "a"),
      occurred_on: "2026-02-01",
      ended_on: null,
      date_precision: "day" as const,
      in_selected_range: true,
      category: "other" as const,
      duration_minutes: null,
      duration_source: "unavailable" as const,
      raw_excerpt: "spam",
      normalized_text: "spam",
      mentioned_people: [],
      mentioned_projects: [],
      sentiment_score: null,
      embedding: null,
      created_at: "2026-02-01T00:00:00.000Z",
    }));

    const rankings = computeUserLeaderboardEntries({
      profile: optedIn,
      records: sameDaySpam,
      events: [],
      goals: [],
      checkins: [],
    });
    const consistency = rankings.find((r) => r.boardType === "consistency")!;
    expect(consistency.formulaExplanation.inputs.distinctActiveDays).toBe(1);
    expect(consistency.normalizedScore).toBeLessThan(10);
  });

  it("blocks private profiles, private drafts, and revoked links in public sanitizers", () => {
    const privProfile = makeProfile({ profile_visibility: "private" });
    expect(() =>
      toPublicProfileDTO({
        profile: privProfile,
        viewerUserId: "another-user",
        isViewerFollower: false,
        publishedGamesCount: 1,
        publishedPostsCount: 0,
        completedPublicGoalsCount: 0,
        unlockedPublicBadgesCount: 0,
      }),
    ).toThrow(AuthorizationError);

    const draftExp: PublishedExperienceRecord = {
      id: "exp-1",
      public_slug: "draft-1",
      user_id: privProfile.id,
      period_id: "secret-period-id",
      experience_type: "life_game",
      title: "Draft Game",
      short_description: "desc",
      date_range_label: "2026",
      visibility: "private_draft",
      published_consent_at: null,
      revoked_at: null,
      cover_media_key: "secret/key.svg",
      story_9x16_media_key: "secret/story.svg",
      og_1200x630_media_key: "secret/og.svg",
      generation_source: "local_deterministic_demo",
      likes_count: 0,
      comments_count: 0,
      plays_count: 0,
      created_at: "2026-01-01T00:00:00.000Z",
      published_at: null,
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    expect(() =>
      toPublicExperienceDTO({
        experience: draftExp,
        creator: makeProfile(),
        viewerUserId: null,
        isViewerFollower: false,
      }),
    ).toThrow(AuthorizationError);

    const revokedExp: PublishedExperienceRecord = {
      ...draftExp,
      visibility: "revoked",
      revoked_at: "2026-04-02T00:00:00.000Z",
    };

    expect(() =>
      toPublicExperienceDTO({
        experience: revokedExp,
        creator: makeProfile(),
        viewerUserId: "another-user",
        isViewerFollower: true,
      }),
    ).toThrow(RevokedExperienceError);
  });
});
