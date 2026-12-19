import React from "react";
import { ImageResponse } from "next/og";
import type { CharacterIdentity, ExperienceType } from "@/types/domain";

export interface StoryPngParams {
  experienceType: ExperienceType;
  title: string;
  subtitle: string;
  creatorUsername: string;
  invitationText: string;
  shareUrl: string;
  character: CharacterIdentity;
  isDemoGenerated: boolean;
}

/**
 * Renders a genuine 1080×1920 vertical PNG Instagram Story card using Next.js's
 * built-in `next/og` (`ImageResponse` / Satori + WASM resvg) with zero extra native
 * dependencies and crisp embedded fonts across Windows, Linux CI, and serverless runtimes.
 */
export async function renderInstagramStory9x16Png(params: StoryPngParams): Promise<Buffer> {
  const modeBadge =
    params.experienceType === "life_game"
      ? "PLAYABLE 16-BIT LIFE GAME"
      : params.experienceType === "goal_quest"
        ? "GOAL QUEST CHALLENGE"
        : "ILLUSTRATED MILESTONE STORY";

  const c = params.character;
  const safeTitle = params.title.slice(0, 72);
  const safeSubtitle = params.subtitle.slice(0, 140);
  const fullShareUrl = params.shareUrl.trim();
  const urlFontSize = fullShareUrl.length > 74 ? "16px" : fullShareUrl.length > 56 ? "18px" : "22px";

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "1080px",
          height: "1920px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(160deg, #090d16 0%, #1e1b4b 52%, #0f172a 100%)",
          padding: "44px",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            border: "6px solid #38bdf8",
            borderRadius: "36px",
            padding: "56px 48px",
          }}
        >
          {/* Header badge & creator handle */}
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "14px 28px",
                  borderRadius: "999px",
                  backgroundColor: "rgba(14, 165, 233, 0.22)",
                  border: "2px solid #38bdf8",
                  color: "#7dd3fc",
                  fontSize: "24px",
                  fontWeight: 700,
                }}
              >
                {modeBadge}
              </div>
              {params.isDemoGenerated ? (
                <div
                  style={{
                    display: "flex",
                    padding: "10px 20px",
                    borderRadius: "12px",
                    backgroundColor: "rgba(120, 53, 15, 0.65)",
                    border: "2px solid #d97706",
                    color: "#fde68a",
                    fontSize: "18px",
                    fontWeight: 700,
                  }}
                >
                  DEMO RENDER
                </div>
              ) : null}
            </div>

            <div style={{ display: "flex", fontSize: "30px", color: "#cbd5e1", fontWeight: 600 }}>
              @{params.creatorUsername} on LIFEVERSE
            </div>
          </div>

          {/* Pixel-Art Stage Artwork Card */}
          <div
            style={{
              display: "flex",
              position: "relative",
              width: "100%",
              height: "660px",
              borderRadius: "28px",
              border: "4px solid #334155",
              backgroundColor: "#0b132b",
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* Sun */}
            <div
              style={{
                position: "absolute",
                top: "68px",
                right: "110px",
                width: "140px",
                height: "140px",
                borderRadius: "999px",
                backgroundColor: "#facc15",
                opacity: 0.9,
                display: "flex",
              }}
            />
            {/* Skyline towers */}
            <div
              style={{
                position: "absolute",
                bottom: "130px",
                left: "88px",
                width: "180px",
                height: "110px",
                backgroundColor: "#1e293b",
                border: "4px solid #4ade80",
                display: "flex",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: "130px",
                right: "88px",
                width: "170px",
                height: "160px",
                backgroundColor: "#1e293b",
                border: "4px solid #38bdf8",
                display: "flex",
              }}
            />
            {/* Ground */}
            <div
              style={{
                position: "absolute",
                bottom: "0px",
                left: "0px",
                width: "100%",
                height: "134px",
                backgroundColor: "#15803d",
                borderTop: "6px solid #4ade80",
                display: "flex",
              }}
            />
            {/* Personalized Pixel Character SVG (pure vector rects; zero nested text) */}
            <svg
              width="240"
              height="320"
              viewBox="0 0 14 21"
              style={{ position: "absolute", bottom: "112px", left: "326px" }}
            >
              <rect x="3" y="1" width="8" height="3" fill={c.hairColor} />
              <rect x="2" y="2" width="1" height="4" fill={c.hairColor} />
              <rect x="11" y="2" width="1" height="4" fill={c.hairColor} />
              <rect x="3" y="4" width="8" height="5" fill={c.skinTone} />
              {c.hasGlasses ? (
                <>
                  <rect x="3" y="5" width="3" height="2" fill="#0f172a" />
                  <rect x="8" y="5" width="3" height="2" fill="#0f172a" />
                  <rect x="6" y="5" width="2" height="1" fill="#38bdf8" />
                </>
              ) : (
                <>
                  <rect x="4" y="5" width="2" height="2" fill="#0f172a" />
                  <rect x="8" y="5" width="2" height="2" fill="#0f172a" />
                </>
              )}
              <rect x="5" y="7" width="4" height="1" fill="#7c2d12" />
              {c.accessory === "headband" ? (
                <rect x="2" y="3" width="10" height="1" fill={c.outfitAccent} />
              ) : null}
              {c.accessory === "cap" ? (
                <rect x="2" y="1" width="11" height="2" fill={c.outfitAccent} />
              ) : null}
              {c.accessory === "headphones" ? (
                <>
                  <rect x="1" y="4" width="1" height="4" fill={c.outfitAccent} />
                  <rect x="12" y="4" width="1" height="4" fill={c.outfitAccent} />
                </>
              ) : null}
              {c.accessory === "scarf" ? (
                <rect x="3" y="9" width="8" height="2" fill={c.outfitAccent} />
              ) : null}
              <rect x="3" y="10" width="8" height="6" fill={c.outfitPrimary} />
              <rect x="5" y="11" width="4" height="3" fill={c.outfitAccent} />
              <rect x="1" y="10" width="2" height="5" fill={c.skinTone} />
              <rect x="11" y="10" width="2" height="5" fill={c.skinTone} />
              <rect x="3" y="16" width="3" height="4" fill="#1e293b" />
              <rect x="8" y="16" width="3" height="4" fill="#1e293b" />
            </svg>
          </div>

          {/* Title & Description */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            <div
              style={{
                display: "flex",
                fontSize: "58px",
                fontWeight: 900,
                lineHeight: 1.12,
                color: "#f8fafc",
              }}
            >
              {safeTitle}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "32px",
                lineHeight: 1.35,
                color: "#94a3b8",
              }}
            >
              {safeSubtitle}
            </div>
          </div>

          {/* CTA Banner & Link Sticker Prompt */}
          <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: "126px",
                borderRadius: "24px",
                backgroundColor: "#38bdf8",
                color: "#090d16",
                fontSize: "40px",
                fontWeight: 900,
              }}
            >
              {params.invitationText}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "24px 20px",
                borderRadius: "20px",
                backgroundColor: "#0f172a",
                border: "3px solid #475569",
              }}
            >
              <div style={{ display: "flex", fontSize: "20px", color: "#94a3b8", fontWeight: 700 }}>
                ADD LINK STICKER IN INSTAGRAM STORIES:
              </div>
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  justifyContent: "center",
                  textAlign: "center",
                  wordBreak: "break-all",
                  lineHeight: 1.3,
                  fontSize: urlFontSize,
                  color: "#fde047",
                  fontWeight: 700,
                }}
              >
                {fullShareUrl}
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1920,
    },
  );

  const ab = await response.arrayBuffer();
  return Buffer.from(ab);
}
