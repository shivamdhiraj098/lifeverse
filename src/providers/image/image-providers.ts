import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { getEnvConfig, getServerSecrets } from "@/config/env";
import { ConfigurationRequiredError } from "@/lib/errors";
import type { CharacterIdentity, GameThemeId, IllustrationStylePreset } from "@/types/domain";

export interface CharacterDerivationResult {
  identity: CharacterIdentity;
  sheetBytes: Buffer;
  mimeType: string;
  isSimulated: boolean;
}

export interface PostIllustrationParams {
  headline: string;
  caption: string;
  dateLabel: string;
  stylePreset: IllustrationStylePreset;
  character: CharacterIdentity;
  badgeTitles: string[];
}

export interface StoryCard9x16Params {
  experienceType: "life_game" | "goal_quest" | "illustrated_post";
  title: string;
  subtitle: string;
  creatorUsername: string;
  invitationText: string;
  shareUrl: string;
  themeId?: GameThemeId;
  character: CharacterIdentity;
  isDemoGenerated: boolean;
}

export interface OgCard1200x630Params {
  experienceType: "life_game" | "goal_quest" | "illustrated_post";
  title: string;
  subtitle: string;
  creatorUsername: string;
  dateRangeLabel: string;
  character: CharacterIdentity;
}

export interface ImageGenerationProvider {
  readonly isLiveAI: boolean;
  deriveCharacterFromAvatar(avatarBytes: Buffer, currentVersion?: number): Promise<CharacterDerivationResult>;
  generateIllustratedPost(params: PostIllustrationParams): Promise<{ bytes: Buffer; mimeType: string; isSimulated: boolean }>;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxCharsPerLine) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word.slice(0, maxCharsPerLine);
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function renderPixelCharacterSvgGroup(c: CharacterIdentity, x: number, y: number, scale = 4): string {
  const glassesMarkup = c.hasGlasses
    ? `<rect x="3" y="5" width="3" height="2" fill="#0f172a"/><rect x="8" y="5" width="3" height="2" fill="#0f172a"/><rect x="6" y="5" width="2" height="1" fill="#38bdf8"/>`
    : `<rect x="4" y="5" width="2" height="2" fill="#0f172a"/><rect x="8" y="5" width="2" height="2" fill="#0f172a"/>`;

  const accessoryMarkup =
    c.accessory === "headband"
      ? `<rect x="2" y="3" width="10" height="1" fill="${escapeXml(c.outfitAccent)}"/>`
      : c.accessory === "cap"
        ? `<rect x="2" y="1" width="11" height="2" fill="${escapeXml(c.outfitAccent)}"/>`
        : c.accessory === "headphones"
          ? `<rect x="1" y="4" width="1" height="4" fill="${escapeXml(c.outfitAccent)}"/><rect x="12" y="4" width="1" height="4" fill="${escapeXml(c.outfitAccent)}"/>`
          : c.accessory === "scarf"
            ? `<rect x="3" y="9" width="8" height="2" fill="${escapeXml(c.outfitAccent)}"/>`
            : "";

  return `<g transform="translate(${x}, ${y}) scale(${scale})" shape-rendering="crispEdges">
    <rect x="3" y="1" width="8" height="3" fill="${escapeXml(c.hairColor)}"/>
    <rect x="2" y="2" width="1" height="4" fill="${escapeXml(c.hairColor)}"/>
    <rect x="11" y="2" width="1" height="4" fill="${escapeXml(c.hairColor)}"/>
    <rect x="3" y="4" width="8" height="5" fill="${escapeXml(c.skinTone)}"/>
    ${glassesMarkup}
    <rect x="5" y="7" width="4" height="1" fill="#7c2d12"/>
    ${accessoryMarkup}
    <rect x="3" y="10" width="8" height="6" fill="${escapeXml(c.outfitPrimary)}"/>
    <rect x="5" y="11" width="4" height="3" fill="${escapeXml(c.outfitAccent)}"/>
    <rect x="1" y="10" width="2" height="5" fill="${escapeXml(c.skinTone)}"/>
    <rect x="11" y="10" width="2" height="5" fill="${escapeXml(c.skinTone)}"/>
    <rect x="3" y="16" width="3" height="4" fill="#1e293b"/>
    <rect x="8" y="16" width="3" height="4" fill="#1e293b"/>
  </g>`;
}

export function deriveDeterministicCharacterTraits(avatarBytes: Buffer, nextVersion = 1): CharacterIdentity {
  const hash = crypto.createHash("sha256").update(avatarBytes).digest();
  const hairPalette = ["#1e1b18", "#4a2c11", "#8c4a1c", "#d97706", "#312e81", "#be123c"];
  const skinPalette = ["#fde6cc", "#f3c69f", "#e0a370", "#b97a4b", "#8d5524", "#5c3818"];
  const primaryPalette = ["#2563eb", "#059669", "#7c3aed", "#db2777", "#ea580c", "#0891b2"];
  const accentPalette = ["#facc15", "#38bdf8", "#4ade80", "#f472b6", "#fb923c", "#a78bfa"];
  const accessories: CharacterIdentity["accessory"][] = ["none", "headband", "cap", "headphones", "scarf"];

  return {
    hairColor: hairPalette[(hash[0] ?? 0) % hairPalette.length]!,
    skinTone: skinPalette[(hash[1] ?? 0) % skinPalette.length]!,
    outfitPrimary: primaryPalette[(hash[2] ?? 0) % primaryPalette.length]!,
    outfitAccent: accentPalette[(hash[3] ?? 0) % accentPalette.length]!,
    hasGlasses: ((hash[4] ?? 0) & 1) === 1,
    accessory: accessories[(hash[5] ?? 0) % accessories.length]!,
    referenceVersion: nextVersion,
    derivedFromAvatarHash: hash.toString("hex").slice(0, 16),
  };
}

export function renderIllustratedPostSvg(params: PostIllustrationParams, isSimulated: boolean): Buffer {
  const palettes: Record<IllustrationStylePreset, { skyTop: string; skyBot: string; ground: string; frame: string }> = {
    pixel_16bit: { skyTop: "#0f172a", skyBot: "#1e3a8a", ground: "#15803d", frame: "#38bdf8" },
    retro_storybook: { skyTop: "#3b0764", skyBot: "#9d174d", ground: "#d97706", frame: "#fde047" },
    arcade_poster: { skyTop: "#022c22", skyBot: "#0f766e", ground: "#334155", frame: "#4ade80" },
  };
  const pal = palettes[params.stylePreset];
  const titleLines = wrapLines(params.headline, 28, 2);
  const captionLines = wrapLines(params.caption, 46, 3);
  const provenanceLabel = isSimulated
    ? "DEMO PIXEL ILLUSTRATION (Configure IMAGE_GENERATION_API_KEY for live AI artwork)"
    : "AI-GENERATED CHARACTER ILLUSTRATION";

  const badgesMarkup = params.badgeTitles
    .slice(0, 3)
    .map(
      (b, idx) =>
        `<g transform="translate(${48 + idx * 230}, 726)">
          <rect width="216" height="36" rx="8" fill="#0f172a" stroke="${pal.frame}" stroke-width="2"/>
          <text x="16" y="23" fill="#fde047" font-family="monospace" font-size="14" font-weight="bold">★ ${escapeXml(b.slice(0, 20))}</text>
        </g>`,
    )
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800" role="img" aria-label="${escapeXml(params.headline)}">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${pal.skyTop}"/>
        <stop offset="100%" stop-color="${pal.skyBot}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="800" fill="url(#sky)"/>
    <rect x="20" y="20" width="760" height="760" rx="18" fill="none" stroke="${pal.frame}" stroke-width="4"/>
    <circle cx="650" cy="140" r="54" fill="#fde047" opacity="0.9"/>
    <rect x="24" y="470" width="752" height="90" fill="${pal.ground}"/>
    <rect x="90" y="390" width="120" height="80" fill="#1e293b" stroke="${pal.frame}" stroke-width="3"/>
    <rect x="560" y="350" width="140" height="120" fill="#1e293b" stroke="${pal.frame}" stroke-width="3"/>
    ${renderPixelCharacterSvgGroup(params.character, 336, 290, 9)}
    <rect x="36" y="42" width="728" height="34" rx="8" fill="#0f172a" opacity="0.82"/>
    <text x="52" y="64" fill="#94a3b8" font-family="monospace" font-size="13">${escapeXml(provenanceLabel)}</text>
    <rect x="36" y="540" width="728" height="232" rx="14" fill="#090d16" opacity="0.92" stroke="#334155" stroke-width="2"/>
    <text x="56" y="576" fill="${pal.frame}" font-family="monospace" font-size="16" font-weight="bold">${escapeXml(params.dateLabel)}</text>
    ${titleLines
      .map(
        (line, i) =>
          `<text x="56" y="${614 + i * 34}" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="28" font-weight="800">${escapeXml(line)}</text>`,
      )
      .join("")}
    ${captionLines
      .map(
        (line, i) =>
          `<text x="56" y="${684 + i * 22}" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="16">${escapeXml(line)}</text>`,
      )
      .join("")}
    ${badgesMarkup}
  </svg>`;

  return Buffer.from(svg, "utf8");
}

/**
 * Generates a vertical 9:16 (1080x1920) Instagram Story card containing character,
 * artwork, experience title, invitation CTA, and shareable URL pill (Section 13).
 */
export function renderInstagramStory9x16Svg(params: StoryCard9x16Params): Buffer {
  const titleLines = wrapLines(params.title, 24, 3);
  const subLines = wrapLines(params.subtitle, 38, 3);
  const modeBadge =
    params.experienceType === "life_game"
      ? "PLAYABLE 16-BIT LIFE GAME"
      : params.experienceType === "goal_quest"
        ? "GOAL QUEST CHALLENGE"
        : "ILLUSTRATED MILESTONE STORY";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920" role="img" aria-label="${escapeXml(params.title)} Instagram Story Preview">
    <defs>
      <linearGradient id="storyBg" x1="0" y1="0" x2="0.2" y2="1">
        <stop offset="0%" stop-color="#090d16"/>
        <stop offset="50%" stop-color="#1e1b4b"/>
        <stop offset="100%" stop-color="#0f172a"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="1920" fill="url(#storyBg)"/>
    <rect x="44" y="44" width="992" height="1832" rx="36" fill="none" stroke="#38bdf8" stroke-width="6"/>
    <rect x="88" y="110" width="460" height="58" rx="29" fill="#0ea5e9" opacity="0.2" stroke="#38bdf8" stroke-width="2"/>
    <text x="118" y="147" fill="#7dd3fc" font-family="monospace" font-size="24" font-weight="bold">${escapeXml(modeBadge)}</text>
    <text x="88" y="226" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="30">@${escapeXml(params.creatorUsername)} on LIFEVERSE</text>

    <rect x="88" y="280" width="904" height="680" rx="28" fill="#0b132b" stroke="#334155" stroke-width="4"/>
    <circle cx="810" cy="410" r="76" fill="#facc15" opacity="0.88"/>
    <rect x="92" y="810" width="896" height="146" rx="12" fill="#15803d"/>
    <rect x="170" y="710" width="180" height="100" fill="#1e293b" stroke="#4ade80" stroke-width="4"/>
    <rect x="720" y="660" width="170" height="150" fill="#1e293b" stroke="#38bdf8" stroke-width="4"/>
    ${renderPixelCharacterSvgGroup(params.character, 430, 520, 14)}

    ${titleLines
      .map(
        (line, idx) =>
          `<text x="88" y="${1065 + idx * 72}" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="60" font-weight="900">${escapeXml(line)}</text>`,
      )
      .join("")}
    ${subLines
      .map(
        (line, idx) =>
          `<text x="88" y="${1300 + idx * 44}" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="32">${escapeXml(line)}</text>`,
      )
      .join("")}

    <rect x="88" y="1480" width="904" height="130" rx="24" fill="#38bdf8"/>
    <text x="540" y="1558" text-anchor="middle" fill="#090d16" font-family="system-ui, sans-serif" font-size="42" font-weight="900">${escapeXml(params.invitationText)}</text>

    <rect x="88" y="1650" width="904" height="120" rx="20" fill="#0f172a" stroke="#475569" stroke-width="3"/>
    <text x="540" y="1698" text-anchor="middle" fill="#94a3b8" font-family="monospace" font-size="22">TAP INSTAGRAM LINK STICKER OR OPEN:</text>
    <text x="540" y="1742" text-anchor="middle" fill="#fde047" font-family="monospace" font-size="${params.shareUrl.length > 58 ? 20 : 24}" font-weight="bold">${escapeXml(params.shareUrl.trim())}</text>
  </svg>`;

  return Buffer.from(svg, "utf8");
}

export function renderOpenGraph1200x630Svg(params: OgCard1200x630Params): Buffer {
  const titleLines = wrapLines(params.title, 22, 2);
  const subLines = wrapLines(params.subtitle, 42, 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeXml(params.title)}">
    <rect width="1200" height="630" fill="#090d16"/>
    <rect x="24" y="24" width="1152" height="582" rx="24" fill="#0f172a" stroke="#38bdf8" stroke-width="4"/>
    <rect x="760" y="72" width="368" height="486" rx="20" fill="#1e1b4b" stroke="#334155" stroke-width="3"/>
    <rect x="764" y="458" width="360" height="96" rx="12" fill="#15803d"/>
    ${renderPixelCharacterSvgGroup(params.character, 870, 230, 11)}
    <text x="72" y="116" fill="#38bdf8" font-family="monospace" font-size="22" font-weight="bold">LIFEVERSE · @${escapeXml(params.creatorUsername)} · ${escapeXml(params.dateRangeLabel)}</text>
    ${titleLines
      .map(
        (l, idx) =>
          `<text x="72" y="${205 + idx * 58}" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="44" font-weight="900">${escapeXml(l)}</text>`,
      )
      .join("")}
    ${subLines
      .map(
        (l, idx) =>
          `<text x="72" y="${350 + idx * 34}" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="24">${escapeXml(l)}</text>`,
      )
      .join("")}
    <rect x="72" y="476" width="420" height="68" rx="16" fill="#38bdf8"/>
    <text x="282" y="520" text-anchor="middle" fill="#090d16" font-family="system-ui, sans-serif" font-size="28" font-weight="800">${params.experienceType === "illustrated_post" ? "View Illustrated Story" : "Play Interactive Journey"}</text>
  </svg>`;
  return Buffer.from(svg, "utf8");
}

export class DemoImageProvider implements ImageGenerationProvider {
  public readonly isLiveAI = false;

  public async deriveCharacterFromAvatar(avatarBytes: Buffer, currentVersion = 1): Promise<CharacterDerivationResult> {
    const identity = deriveDeterministicCharacterTraits(avatarBytes, currentVersion);
    const sheetSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <rect width="256" height="256" rx="24" fill="#0f172a" stroke="#38bdf8" stroke-width="4"/>
      ${renderPixelCharacterSvgGroup(identity, 64, 28, 9)}
    </svg>`;
    return {
      identity,
      sheetBytes: Buffer.from(sheetSvg, "utf8"),
      mimeType: "image/svg+xml",
      isSimulated: true,
    };
  }

  public async generateIllustratedPost(
    params: PostIllustrationParams,
  ): Promise<{ bytes: Buffer; mimeType: string; isSimulated: boolean }> {
    return {
      bytes: renderIllustratedPostSvg(params, true),
      mimeType: "image/svg+xml",
      isSimulated: true,
    };
  }
}

export class GeminiImageProvider implements ImageGenerationProvider {
  public readonly isLiveAI = true;
  private readonly client: GoogleGenAI;
  private readonly imageModel: string;

  constructor() {
    const env = getEnvConfig();
    const secrets = getServerSecrets();
    if (!secrets.imageGenApiKey) {
      throw new ConfigurationRequiredError(
        "IMAGE_GENERATION_API_KEY or GEMINI_API_KEY is required for live AI image generation.",
        ["IMAGE_GENERATION_API_KEY", "GEMINI_API_KEY"],
      );
    }
    this.client = new GoogleGenAI({ apiKey: secrets.imageGenApiKey });
    this.imageModel = env.geminiImageModel;
  }

  public async deriveCharacterFromAvatar(avatarBytes: Buffer, currentVersion = 1): Promise<CharacterDerivationResult> {
    const identity = deriveDeterministicCharacterTraits(avatarBytes, currentVersion);
    const sheetSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      <rect width="256" height="256" rx="24" fill="#0f172a" stroke="#38bdf8" stroke-width="4"/>
      ${renderPixelCharacterSvgGroup(identity, 64, 28, 9)}
    </svg>`;
    return {
      identity,
      sheetBytes: Buffer.from(sheetSvg, "utf8"),
      mimeType: "image/svg+xml",
      isSimulated: false,
    };
  }

  public async generateIllustratedPost(
    params: PostIllustrationParams,
  ): Promise<{ bytes: Buffer; mimeType: string; isSimulated: boolean }> {
    const prompt = [
      `2D retro ${params.stylePreset.replace(/_/g, " ")} illustration of a recognizable character`,
      `(hair ${params.character.hairColor}, outfit ${params.character.outfitPrimary} with ${params.character.outfitAccent} accent${params.character.hasGlasses ? ", wearing glasses" : ""})`,
      `celebrating milestone: "${params.headline}". Scene context: ${params.caption.slice(0, 220)}.`,
      "Original retro 16-bit inspired pixel illustration, no copyrighted game characters, warm vibrant lighting.",
    ].join(" ");

    const modelCandidates = this.imageModel.startsWith("imagen-")
      ? [this.imageModel]
      : Array.from(new Set([this.imageModel, "gemini-2.5-flash-image"]));

    for (const model of modelCandidates) {
      try {
        if (model.startsWith("imagen-")) {
          const res = await this.client.models.generateImages({
            model,
            prompt,
            config: {
              numberOfImages: 1,
              outputMimeType: "image/png",
            },
          });
          const b64 = res.generatedImages?.[0]?.image?.imageBytes;
          if (b64) {
            return {
              bytes: Buffer.from(b64, "base64"),
              mimeType: "image/png",
              isSimulated: false,
            };
          }
        } else {
          const res = await this.client.models.generateContent({
            model,
            contents: prompt,
            config: {
              responseModalities: ["IMAGE"],
            },
          });
          const parts = res.candidates?.[0]?.content?.parts ?? [];
          const imagePart = parts.find((p) => Boolean(p.inlineData?.data));
          if (imagePart?.inlineData?.data) {
            return {
              bytes: Buffer.from(imagePart.inlineData.data, "base64"),
              mimeType: imagePart.inlineData.mimeType || "image/png",
              isSimulated: false,
            };
          }
        }
      } catch {
        // Free-tier AI Studio keys return 429 quota exceeded or deprecated errors for image models.
        // Fall through to the next candidate or honestly labeled SVG render (isSimulated: true).
      }
    }

    return {
      bytes: renderIllustratedPostSvg(params, true),
      mimeType: "image/svg+xml",
      isSimulated: true,
    };
  }
}
