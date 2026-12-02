import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import {
  listRaffleMediaAssets,
  uploadRaffleMediaAsset,
} from "@/modules/themes/storage-upload.service";
import { createValidationError } from "@/shared/errors/app-error";
import { toErrorResponse } from "@/shared/errors/http-error";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const assetKindSchema = z.enum(["PRIZE", "COVER", "REFERENCE", "LOGO"]);

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const assets = await listRaffleMediaAssets(actor, id);

    return NextResponse.json(
      { data: assets },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;

    const formData = await request.formData();
    const file = formData.get("file");
    const kind = assetKindSchema.parse(formData.get("assetKind"));

    if (!(file instanceof File)) {
      throw createValidationError("Adjunta una imagen válida para cargar.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const created = await uploadRaffleMediaAsset({
      actor,
      raffleId: id,
      assetKind: kind,
      fileBuffer: buffer,
      correlationId,
    });

    return NextResponse.json(
      { data: created },
      { status: 201, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
