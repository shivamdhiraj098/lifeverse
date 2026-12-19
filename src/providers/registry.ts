import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { assertDataBackendConfigured, getEnvConfig, type RuntimeEnvStatus } from "@/config/env";
import { DEMO_SESSION_COOKIE, verifyDemoSessionToken } from "@/lib/crypto-session";
import { AuthenticationError } from "@/lib/errors";
import { DemoAIProvider } from "@/providers/ai/demo-provider";
import { GeminiAIProvider } from "@/providers/ai/gemini-provider";
import type { AIProvider } from "@/providers/ai/types";
import { DemoDataProvider } from "@/providers/data/demo-data-provider";
import { SupabaseDataProvider } from "@/providers/data/supabase-data-provider";
import type { AuthenticatedActor, DataProvider } from "@/providers/data/types";
import {
  DemoImageProvider,
  GeminiImageProvider,
  type ImageGenerationProvider,
} from "@/providers/image/image-providers";
import { createSupabaseSsrClient } from "@/providers/supabase/clients";

export interface ProviderBundle {
  env: RuntimeEnvStatus;
  data: DataProvider;
  ai: AIProvider;
  image: ImageGenerationProvider;
}

export function getProviders(): ProviderBundle {
  const env = assertDataBackendConfigured();
  const data: DataProvider =
    env.dataBackendMode === "supabase" ? new SupabaseDataProvider() : new DemoDataProvider(env.localDataDir);
  const ai: AIProvider = env.hasGeminiApiKey ? new GeminiAIProvider() : new DemoAIProvider();
  const image: ImageGenerationProvider = env.hasImageGenerationKey
    ? new GeminiImageProvider()
    : new DemoImageProvider();

  return { env, data, ai, image };
}

/**
 * Resolves the currently authenticated user on the server.
 * CRITICAL SECURITY INVARIANT:
 * - In `supabase` mode, ONLY server-verified Supabase Auth sessions are accepted;
 *   demo session cookies are completely ignored.
 * - In `unconfigured_production`, `assertDataBackendConfigured()` throws 503 immediately.
 */
export async function getOptionalAuthenticatedActor(): Promise<AuthenticatedActor | null> {
  try {
    await connection();
  } catch {
    // Invoked outside Next.js request context (e.g. unit test)
  }
  const env = getEnvConfig();
  if (env.dataBackendMode === "unconfigured_production") {
    return null;
  }

  if (env.dataBackendMode === "supabase") {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return {
      userId: data.user.id,
      email: data.user.email ?? "",
      isDemoUser: false,
    };
  }

  // Isolated Local Demo Mode
  const cookieStore = await cookies();
  const token = cookieStore.get(DEMO_SESSION_COOKIE)?.value;
  const verified = verifyDemoSessionToken(token);
  if (!verified) return null;

  const dataProvider = new DemoDataProvider(env.localDataDir);
  const profile = await dataProvider.getProfileById(verified.userId);
  if (!profile) return null;

  return {
    userId: profile.id,
    email: verified.email,
    isDemoUser: true,
  };
}

export async function requireAuthenticatedActor(): Promise<AuthenticatedActor> {
  assertDataBackendConfigured();
  const actor = await getOptionalAuthenticatedActor();
  if (!actor) {
    throw new AuthenticationError();
  }
  return actor;
}
