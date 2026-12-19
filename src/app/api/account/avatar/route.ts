import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { uploadProfileAvatarAndAnchorCharacter } from "@/services/lifeverse-service";

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.upload);

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ValidationError("Expected an image file under form field 'file'.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { data, ai, image, env } = getProviders();
    const result = await uploadProfileAvatarAndAnchorCharacter(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        filename: file.name,
        mimeType: file.type,
        buffer,
      },
    );

    return NextResponse.json(result);
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
