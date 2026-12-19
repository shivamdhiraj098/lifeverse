import { NextResponse } from "next/server";
import { getEnvConfig } from "@/config/env";
import { getOptionalAuthenticatedActor } from "@/providers/registry";

export async function GET() {
  const env = getEnvConfig();
  const actor = await getOptionalAuthenticatedActor();

  return NextResponse.json({
    runtime: {
      dataBackendMode: env.dataBackendMode,
      aiBackendMode: env.aiBackendMode,
      imageBackendMode: env.imageBackendMode,
      hasSupabaseCredentials: env.hasSupabaseCredentials,
      hasGeminiApiKey: env.hasGeminiApiKey,
      hasImageGenerationKey: env.hasImageGenerationKey,
      hasEmailProviderKey: env.hasEmailProviderKey,
    },
    actor,
  });
}
