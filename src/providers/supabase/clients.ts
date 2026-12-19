import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { getServerSecrets } from "@/config/env";
import { ConfigurationRequiredError } from "@/lib/errors";
import type { Database } from "@/types/database.types";

export async function createSupabaseSsrClient() {
  const secrets = getServerSecrets();
  if (!secrets.supabaseUrl || !secrets.supabaseAnonKey) {
    throw new ConfigurationRequiredError(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required for Supabase SSR.",
      ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
    );
  }

  const cookieStore = await cookies();
  return createServerClient<Database>(secrets.supabaseUrl, secrets.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component render where setting cookies is a no-op
        }
      },
    },
  });
}

/**
 * Server-only privileged client used strictly for controlled private media delivery
 * AFTER experience visibility & revocation checks succeed, and for complete user data deletion.
 * Imported with `server-only` guard so Next.js refuses any browser bundle import.
 */
export function createSupabaseServiceRoleClient() {
  const secrets = getServerSecrets();
  if (!secrets.supabaseUrl || !secrets.supabaseServiceRoleKey) {
    throw new ConfigurationRequiredError(
      "SUPABASE_SERVICE_ROLE_KEY is required for controlled private storage operations.",
      ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
    );
  }

  return createClient<Database>(secrets.supabaseUrl, secrets.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
