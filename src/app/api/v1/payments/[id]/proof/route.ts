import { NextResponse } from "next/server";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { attachPaymentProof, getPaymentProofSignedUrl } from "@/modules/payments/payment.service";
import { createValidationError } from "@/shared/errors/app-error";
import { toErrorResponse } from "@/shared/errors/http-error";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireClientOperator();
    const { id } = await context.params;
    const signedUrl = await getPaymentProofSignedUrl(actor, id);

    return NextResponse.json(
      { data: { signedUrl } },
      {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireClientOperator();
    const { id } = await context.params;

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw createValidationError("Adjunta una imagen de comprobante válida.");
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const updated = await attachPaymentProof({
      actor,
      paymentId: id,
      fileBuffer,
      correlationId,
    });

    return NextResponse.json(
      { data: updated },
      {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
