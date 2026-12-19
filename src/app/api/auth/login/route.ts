import { NextRequest, NextResponse } from "next/server";
import { DEMO_SESSION_COOKIE } from "@/lib/crypto-session";
import { toApiErrorResponse } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders } from "@/providers/registry";
import { LoginInputSchema } from "@/types/schemas";

export async function POST(request: NextRequest) {
  try {
    const ip = request.headers.get("x-forwarded-for") ?? "local";
    enforceRateLimit(ip, RATE_POLICIES.auth);

    const { env, data } = getProviders();
    const body = LoginInputSchema.parse(await request.json());
    const result = await data.authenticateAccount(body);

    const response = NextResponse.json({
      actor: result.actor,
      profile: result.profile,
      mode: env.dataBackendMode,
    });

    if (result.demoSessionToken) {
      response.cookies.set(DEMO_SESSION_COOKIE, result.demoSessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: env.isProduction,
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return response;
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
