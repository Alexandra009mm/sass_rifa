import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import { raffleAssets, raffles } from "@/infrastructure/database/schema";
import { createSupabaseAdminClient } from "@/infrastructure/supabase/admin";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import {
  createForbiddenError,
  createNotFoundError,
  createValidationError,
} from "@/shared/errors/app-error";
import { toPublicSupabaseUrl } from "@/shared/config/env";
import { uuidSchema } from "@/shared/validation/common";

export type AllowedAssetKind = "PRIZE" | "COVER" | "REFERENCE" | "LOGO" | "PAYMENT_PROOF";
export type AllowedImageMime = "image/png" | "image/jpeg" | "image/webp";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MiB (safe under Vercel 4.5 MB serverless limit)

/**
 * Inspects actual file header magic bytes to determine real image MIME type.
 * Never trusts client-supplied Content-Type headers or filenames.
 */
export function detectImageMimeFromBytes(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) {
    return null;
  }

  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG signature: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // WEBP signature: "RIFF"...."WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

function getBucketAndFolder(kind: AllowedAssetKind): {
  bucket: "raffle-assets" | "design-references" | "payment-proofs";
  folder: "assets" | "references" | "proofs";
  allowWebp: boolean;
} {
  if (kind === "REFERENCE") {
    return { bucket: "design-references", folder: "references", allowWebp: true };
  }
  if (kind === "PAYMENT_PROOF") {
    return { bucket: "payment-proofs", folder: "proofs", allowWebp: true };
  }
  // PRIZE, COVER, and LOGO stay PNG/JPEG so ImageResponse and Open Graph crawlers render reliably.
  return { bucket: "raffle-assets", folder: "assets", allowWebp: false };
}

export async function uploadRaffleMediaAsset(params: {
  actor: SuperAdminActor | ClientOperatorActor;
  raffleId: string;
  assetKind: AllowedAssetKind;
  fileBuffer: Buffer;
  correlationId: string;
}) {
  const safeRaffleId = uuidSchema.parse(params.raffleId);

  if (params.actor.role === "CLIENT_OPERATOR" && params.assetKind !== "PAYMENT_PROOF") {
    throw createForbiddenError("Solo el administrador puede cargar archivos visuales de la rifa.");
  }

  if (params.fileBuffer.byteLength === 0 || params.fileBuffer.byteLength > MAX_UPLOAD_BYTES) {
    throw createValidationError("El archivo debe pesar entre 1 byte y 4 MB.");
  }

  const detectedMime = detectImageMimeFromBytes(params.fileBuffer);
  if (!detectedMime) {
    throw createValidationError(
      "Formato de archivo no válido. Solo se permiten imágenes reales PNG, JPEG o WebP.",
    );
  }

  const target = getBucketAndFolder(params.assetKind);
  if (!target.allowWebp && detectedMime === "image/webp") {
    throw createValidationError("Para fotos de premio, portada y logo utiliza formato PNG o JPEG.");
  }

  const raffleRow = await withAuthenticatedRls(params.actor.userId, async (tx) => {
    const [row] = await tx
      .select({ id: raffles.id, clientId: raffles.clientId })
      .from(raffles)
      .where(eq(raffles.id, safeRaffleId))
      .limit(1);
    return row ?? null;
  });

  if (!raffleRow) {
    throw createNotFoundError("La rifa indicada no existe o no tienes acceso.");
  }

  const ext = detectedMime === "image/png" ? "png" : detectedMime === "image/jpeg" ? "jpg" : "webp";
  const filename = `${params.assetKind.toLowerCase()}-${randomUUID()}.${ext}`;
  const objectPath = `clients/${raffleRow.clientId}/raffles/${raffleRow.id}/${target.folder}/${filename}`;

  const adminSupabase = createSupabaseAdminClient();
  const { error: uploadError } = await adminSupabase.storage
    .from(target.bucket)
    .upload(objectPath, params.fileBuffer, {
      contentType: detectedMime,
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  try {
    const created = await withAuthenticatedRls(params.actor.userId, async (tx) => {
      const [inserted] = await tx
        .insert(raffleAssets)
        .values({
          raffleId: raffleRow.id,
          clientId: raffleRow.clientId,
          bucket: target.bucket,
          objectPath,
          assetKind: params.assetKind,
          mimeType: detectedMime,
          byteSize: params.fileBuffer.byteLength,
          uploadedBy: params.actor.userId,
        })
        .returning();

      await recordAuditInTx(tx, {
        correlationId: params.correlationId,
        actorUserId: params.actor.userId,
        actorRole: params.actor.role,
        clientId: raffleRow.clientId,
        raffleId: raffleRow.id,
        entityType: "raffle_asset",
        entityId: inserted?.id ?? objectPath,
        action: "MEDIA_ASSET_UPLOADED",
        newState: { bucket: target.bucket, assetKind: params.assetKind, mimeType: detectedMime },
      });

      return inserted;
    });

    return created;
  } catch (dbErr) {
    // Clean up orphaned Storage object if metadata persistence fails.
    await adminSupabase.storage.from(target.bucket).remove([objectPath]);
    throw dbErr;
  }
}

export async function listRaffleMediaAssets(actor: SuperAdminActor, raffleId: string) {
  const safeId = uuidSchema.parse(raffleId);

  const rows = await withAuthenticatedRls(actor.userId, async (tx) => {
    return tx
      .select()
      .from(raffleAssets)
      .where(and(eq(raffleAssets.raffleId, safeId)))
      .orderBy(desc(raffleAssets.createdAt));
  });

  if (rows.length === 0) {
    return [];
  }

  const adminSupabase = createSupabaseAdminClient();
  const signedResults = await Promise.all(
    rows.map(async (row) => {
      const { data } = await adminSupabase.storage
        .from(row.bucket)
        .createSignedUrl(row.objectPath, 1800);
      return {
        ...row,
        signedUrl: data?.signedUrl ? toPublicSupabaseUrl(data.signedUrl) : null,
      };
    }),
  );

  return signedResults;
}
