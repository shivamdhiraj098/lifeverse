import { NextResponse } from "next/server";
import { getEnvConfig } from "@/config/env";
import { DEMO_SESSION_COOKIE } from "@/lib/crypto-session";
import { toApiErrorResponse } from "@/lib/errors";
import { createSupabaseSsrClient } from "@/providers/supabase/clients";

export async function POST() {
  try {
    const env = getEnvConfig();
    if (env.dataBackendMode === "supabase") {
      const supabase = await createSupabaseSsrClient();
      await supabase.auth.signOut();
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(DEMO_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProduction,
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
