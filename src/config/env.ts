import { z } from "zod";
import { ConfigurationRequiredError } from "@/lib/errors";

const RawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  LIFEVERSE_DEMO_MODE: z.string().optional(),
  LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION: z.string().optional(),
  LIFEVERSE_SESSION_SECRET: z.string().optional(),
  LIFEVERSE_LOCAL_DATA_DIR: z.string().default(".lifeverse-local"),

  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_ANALYSIS_MODEL: z.string().default("gemini-4-helium"),
  GEMINI_FALLBACK_MODELS: z
    .string()
    .default("gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),
  GEMINI_EMBEDDING_API_KEY: z.string().optional(),

  IMAGE_GENERATION_API_KEY: z.string().optional(),
  GEMINI_IMAGE_MODEL: z.string().default("gemini-3.1-flash-image"),

  EMAIL_PROVIDER_API_KEY: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().default("noreply@example.com"),
});

export interface RuntimeEnvStatus {
  nodeEnv: "development" | "test" | "production";
  appUrl: string;
  localDataDir: string;
  isProduction: boolean;
  hasSupabaseCredentials: boolean;
  hasSupabaseServiceRole: boolean;
  hasGeminiApiKey: boolean;
  hasEmbeddingApiKey: boolean;
  hasImageGenerationKey: boolean;
  hasEmailProviderKey: boolean;
  dataBackendMode: "supabase" | "local_demo" | "unconfigured_production";
  aiBackendMode: "gemini_live" | "local_deterministic_demo";
  imageBackendMode: "ai_image_live" | "local_svg_demo";
  geminiAnalysisModel: string;
  geminiFallbackModels: string[];
  geminiEmbeddingModel: string;
  geminiImageModel: string;
}

function isNonEmpty(val: string | undefined): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

export function getEnvConfig(overrides?: Partial<Record<string, string | undefined>>): RuntimeEnvStatus {
  const merged = {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    LIFEVERSE_DEMO_MODE: process.env.LIFEVERSE_DEMO_MODE,
    LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION: process.env.LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION,
    LIFEVERSE_SESSION_SECRET: process.env.LIFEVERSE_SESSION_SECRET,
    LIFEVERSE_LOCAL_DATA_DIR: process.env.LIFEVERSE_LOCAL_DATA_DIR,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_ANALYSIS_MODEL: process.env.GEMINI_ANALYSIS_MODEL,
    GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS,
    GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL,
    GEMINI_EMBEDDING_API_KEY: process.env.GEMINI_EMBEDDING_API_KEY,
    IMAGE_GENERATION_API_KEY: process.env.IMAGE_GENERATION_API_KEY,
    GEMINI_IMAGE_MODEL: process.env.GEMINI_IMAGE_MODEL,
    EMAIL_PROVIDER_API_KEY: process.env.EMAIL_PROVIDER_API_KEY,
    EMAIL_FROM_ADDRESS: process.env.EMAIL_FROM_ADDRESS,
    ...overrides,
  };

  const parsed = RawEnvSchema.parse({
    ...merged,
    NEXT_PUBLIC_APP_URL: isNonEmpty(merged.NEXT_PUBLIC_APP_URL)
      ? merged.NEXT_PUBLIC_APP_URL
      : "http://localhost:3000",
    LIFEVERSE_LOCAL_DATA_DIR: isNonEmpty(merged.LIFEVERSE_LOCAL_DATA_DIR)
      ? merged.LIFEVERSE_LOCAL_DATA_DIR
      : ".lifeverse-local",
  });

  const isProduction = parsed.NODE_ENV === "production";
  const hasSupabaseCredentials =
    isNonEmpty(parsed.NEXT_PUBLIC_SUPABASE_URL) && isNonEmpty(parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const hasSupabaseServiceRole = isNonEmpty(parsed.SUPABASE_SERVICE_ROLE_KEY);
  const hasGeminiApiKey = isNonEmpty(parsed.GEMINI_API_KEY);
  const hasEmbeddingApiKey = isNonEmpty(parsed.GEMINI_EMBEDDING_API_KEY) || hasGeminiApiKey;
  const hasImageGenerationKey = isNonEmpty(parsed.IMAGE_GENERATION_API_KEY) || hasGeminiApiKey;
  const hasEmailProviderKey = isNonEmpty(parsed.EMAIL_PROVIDER_API_KEY);

  const explicitDemoRequested = parsed.LIFEVERSE_DEMO_MODE === "true";
  const explicitDemoDisabled = parsed.LIFEVERSE_DEMO_MODE === "false";
  const allowDemoInProduction = parsed.LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION === "true";

  let dataBackendMode: RuntimeEnvStatus["dataBackendMode"];
  if (hasSupabaseCredentials && !explicitDemoRequested) {
    dataBackendMode = "supabase";
  } else if (isProduction) {
    // CRITICAL SECURITY RULE: Production NEVER silently falls back to mock auth or local demo storage.
    if (explicitDemoRequested && allowDemoInProduction) {
      dataBackendMode = "local_demo";
    } else {
      dataBackendMode = "unconfigured_production";
    }
  } else if (explicitDemoDisabled && !hasSupabaseCredentials) {
    dataBackendMode = "unconfigured_production";
  } else {
    dataBackendMode = "local_demo";
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    appUrl: parsed.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""),
    localDataDir: parsed.LIFEVERSE_LOCAL_DATA_DIR,
    isProduction,
    hasSupabaseCredentials,
    hasSupabaseServiceRole,
    hasGeminiApiKey,
    hasEmbeddingApiKey,
    hasImageGenerationKey,
    hasEmailProviderKey,
    dataBackendMode,
    aiBackendMode: hasGeminiApiKey ? "gemini_live" : "local_deterministic_demo",
    imageBackendMode: hasImageGenerationKey ? "ai_image_live" : "local_svg_demo",
    geminiAnalysisModel: parsed.GEMINI_ANALYSIS_MODEL,
    geminiFallbackModels: parsed.GEMINI_FALLBACK_MODELS.split(",")
      .map((m) => m.trim())
      .filter((m) => m.length > 0 && m !== parsed.GEMINI_ANALYSIS_MODEL),
    geminiEmbeddingModel: parsed.GEMINI_EMBEDDING_MODEL,
    geminiImageModel: parsed.GEMINI_IMAGE_MODEL,
  };
}

export function assertDataBackendConfigured(overrides?: Partial<Record<string, string | undefined>>): RuntimeEnvStatus {
  const status = getEnvConfig(overrides);
  if (status.dataBackendMode === "unconfigured_production") {
    throw new ConfigurationRequiredError(
      "Supabase production credentials (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are required in production. LIFEVERSE refuses to fall back to demo authentication or local storage silently.",
      ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
    );
  }
  return status;
}

export function getServerSecrets() {
  return {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "",
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
    embeddingApiKey:
      process.env.GEMINI_EMBEDDING_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || "",
    imageGenApiKey:
      process.env.IMAGE_GENERATION_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || "",
    sessionSecret:
      process.env.LIFEVERSE_SESSION_SECRET?.trim() ||
      "lifeverse-local-dev-ephemeral-hmac-key-not-for-prod-use-32c",
  };
}
