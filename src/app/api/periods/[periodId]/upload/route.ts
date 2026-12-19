import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse, ValidationError } from "@/lib/errors";
import { enforceRateLimit, RATE_POLICIES } from "@/lib/rate-limit";
import { getProviders, requireAuthenticatedActor } from "@/providers/registry";
import { ingestDocumentIntoPeriod } from "@/services/lifeverse-service";
import { InlineJournalUploadSchema, SourceKindSchema } from "@/types/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ periodId: string }> },
) {
  try {
    const { periodId } = await context.params;
    const actor = await requireAuthenticatedActor();
    enforceRateLimit(actor.userId, RATE_POLICIES.upload);

    const { data, ai, image, env } = getProviders();
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawKind = String(formData.get("sourceKind") ?? "journal");
      const sourceKind = SourceKindSchema.parse(rawKind);
      const files = formData.getAll("files").filter((f): f is File => f instanceof File);
      const singleFile = formData.get("file");
      if (singleFile instanceof File) files.push(singleFile);

      if (files.length === 0) {
        throw new ValidationError("No file provided in multipart upload.");
      }

      const results = [];
      for (const file of files) {
        const buffer = Buffer.from(await file.arrayBuffer());
        const res = await ingestDocumentIntoPeriod(
          { data, ai, image, appUrl: env.appUrl },
          {
            actorUserId: actor.userId,
            periodId,
            filename: file.name,
            mimeType: file.type,
            sourceKind,
            buffer,
          },
        );
        results.push(res);
      }

      return NextResponse.json({ uploads: results }, { status: 201 });
    }

    const body = InlineJournalUploadSchema.parse({
      ...(await request.json()),
      periodId,
    });

    const result = await ingestDocumentIntoPeriod(
      { data, ai, image, appUrl: env.appUrl },
      {
        actorUserId: actor.userId,
        periodId,
        filename: body.filename,
        mimeType: "text/markdown",
        sourceKind: body.sourceKind,
        buffer: Buffer.from(body.content, "utf8"),
      },
    );

    return NextResponse.json({ uploads: [result] }, { status: 201 });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
