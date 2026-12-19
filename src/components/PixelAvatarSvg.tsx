import React from "react";
import type { CharacterIdentity } from "@/types/domain";

export function PixelAvatarSvg({
  character,
  size = 48,
  label = "Pixel character avatar",
}: {
  character: CharacterIdentity;
  size?: number;
  label?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 22"
      role="img"
      aria-label={label}
      className="shrink-0 rounded-lg bg-slate-900 p-1 ring-1 ring-slate-700"
      shapeRendering="crispEdges"
    >
      <rect x="4" y="1" width="8" height="3" fill={character.hairColor} />
      <rect x="3" y="2" width="1" height="4" fill={character.hairColor} />
      <rect x="12" y="2" width="1" height="4" fill={character.hairColor} />
      <rect x="4" y="4" width="8" height="5" fill={character.skinTone} />
      {character.hasGlasses ? (
        <>
          <rect x="4" y="5" width="3" height="2" fill="#0f172a" />
          <rect x="9" y="5" width="3" height="2" fill="#0f172a" />
          <rect x="7" y="5" width="2" height="1" fill="#38bdf8" />
        </>
      ) : (
        <>
          <rect x="5" y="5" width="2" height="2" fill="#0f172a" />
          <rect x="9" y="5" width="2" height="2" fill="#0f172a" />
        </>
      )}
      <rect x="6" y="7" width="4" height="1" fill="#7c2d12" />
      {character.accessory === "headband" && (
        <rect x="3" y="3" width="10" height="1" fill={character.outfitAccent} />
      )}
      {character.accessory === "cap" && (
        <rect x="3" y="1" width="11" height="2" fill={character.outfitAccent} />
      )}
      {character.accessory === "headphones" && (
        <>
          <rect x="2" y="4" width="1" height="4" fill={character.outfitAccent} />
          <rect x="13" y="4" width="1" height="4" fill={character.outfitAccent} />
        </>
      )}
      {character.accessory === "scarf" && (
        <rect x="4" y="9" width="8" height="2" fill={character.outfitAccent} />
      )}
      <rect x="4" y="10" width="8" height="6" fill={character.outfitPrimary} />
      <rect x="6" y="11" width="4" height="3" fill={character.outfitAccent} />
      <rect x="2" y="10" width="2" height="5" fill={character.skinTone} />
      <rect x="12" y="10" width="2" height="5" fill={character.skinTone} />
      <rect x="4" y="16" width="3" height="4" fill="#1e293b" />
      <rect x="9" y="16" width="3" height="4" fill="#1e293b" />
    </svg>
  );
}
