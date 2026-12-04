import { ImageResponse } from "next/og";
import QRCode from "qrcode";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import { promoAssets, raffleThemes, raffles } from "@/infrastructure/database/schema";
import { createSupabaseAdminClient } from "@/infrastructure/supabase/admin";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import { renderPromoImageElement } from "@/modules/promotions/promo-template";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  rafflePromoConfigSchema,
  raffleThemeConfigSchema,
} from "@/modules/themes/theme.schema";
import { getPublicEnv, toPublicSupabaseUrl } from "@/shared/config/env";
import { createConflictError, createNotFoundError } from "@/shared/errors/app-error";
import { stablePayloadHash } from "@/shared/security/hash";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";
import { uuidSchema } from "@/shared/validation/common";

export const generatePromoInputSchema = z.object({
  format: z.enum(["SQUARE_1080", "STORY_1080_1920"]),
});

export type PromoFormat = z.infer<typeof generatePromoInputSchema>["format"];

async function loadPrivateAssetAsDataUrl(objectPath: string | null): Promise<string | null> {
  if (!objectPath) {
    return null;
  }
  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.storage.from("raffle-assets").download(objectPath);
  if (error || !data) {
    return null;
  }
  const buffer = Buffer.from(await data.arrayBuffer());
  const mime =
    buffer[0] === 0x89 && buffer[1] === 0x50
      ? "image/png"
      : buffer[0] === 0xff && buffer[1] === 0xd8
        ? "image/jpeg"
        : null;
  if (!mime) {
    return null;
  }
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

/**
 * Generates deterministic promotional PNG artwork (1080x1080 or 1080x1920) from official
 * published raffle data and stores deduplicated assets in Supabase Storage.
 */
export async function generatePromotionalAsset(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
  rawInput: unknown,
  correlationId: string,
) {
  const safeRaffleId = uuidSchema.parse(raffleId);
  const { format } = generatePromoInputSchema.parse(rawInput);

  const context = await withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx.select().from(raffles).where(eq(raffles.id, safeRaffleId)).limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe o no tienes acceso.");
    }

    if (raffle.status !== "PUBLISHED" && raffle.status !== "PAUSED") {
      throw createConflictError(
        "Solo puedes generar material promocional oficial para rifas publicadas o pausadas.",
      );
    }

    const [publishedTheme] = await tx
      .select()
      .from(raffleThemes)
      .where(and(eq(raffleThemes.raffleId, safeRaffleId), eq(raffleThemes.status, "PUBLISHED")))
      .orderBy(desc(raffleThemes.version))
      .limit(1);

    const themeVersion = publishedTheme?.version ?? raffle.publishedThemeVersion ?? 1;
    const themeConfig = publishedTheme
      ? raffleThemeConfigSchema.parse(publishedTheme.configJson)
      : null;
    const promoConfig = publishedTheme
      ? rafflePromoConfigSchema.parse(publishedTheme.promoConfigJson)
      : DEFAULT_RAFFLE_PROMO_CONFIG;

    return { raffle, themeVersion, themeConfig, promoConfig };
  });

  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
  const publicUrl = `${NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/r/${context.raffle.slug}`;

  const contentHash = stablePayloadHash({
    raffleId: context.raffle.id,
    slug: context.raffle.slug,
    title: context.raffle.title,
    prizeName: context.raffle.prizeName,
    ticketPriceCop: context.raffle.ticketPriceCop,
    lotteryName: context.raffle.lotteryName,
    drawAt: context.raffle.drawAt.toISOString(),
    themeVersion: context.themeVersion,
    format,
    promoConfig: context.promoConfig,
  });

  const existing = await withAuthenticatedRls(actor.userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(promoAssets)
      .where(
        and(
          eq(promoAssets.raffleId, context.raffle.id),
          eq(promoAssets.themeVersion, context.themeVersion),
          eq(promoAssets.format, format),
          eq(promoAssets.contentHash, contentHash),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  const adminSupabase = createSupabaseAdminClient();
  if (existing) {
    const { data: signed } = await adminSupabase.storage
      .from(existing.storageBucket)
      .createSignedUrl(existing.storagePath, 1800, {
        download: `${context.raffle.slug}-${format.toLowerCase()}.png`,
      });
    return {
      asset: existing,
      signedUrl: signed?.signedUrl ? toPublicSupabaseUrl(signed.signedUrl) : null,
      reused: true,
    };
  }

  const width = 1080;
  const height = format === "SQUARE_1080" ? 1080 : 1920;

  const heroPath =
    context.promoConfig.assets.heroAssetPath ?? context.themeConfig?.assets.coverAssetPath ?? null;
  const logoPath =
    context.promoConfig.assets.logoAssetPath ?? context.themeConfig?.assets.logoAssetPath ?? null;

  const [heroDataUrl, logoDataUrl, qrDataUrl] = await Promise.all([
    loadPrivateAssetAsDataUrl(heroPath),
    loadPrivateAssetAsDataUrl(logoPath),
    context.promoConfig.flags.showQrCode
      ? QRCode.toDataURL(publicUrl, {
          width: 260,
          margin: 1,
          color: { dark: "#1E1B1A", light: "#FFFFFF" },
        })
      : Promise.resolve(null),
  ]);

  const formattedPrice = formatCop(context.raffle.ticketPriceCop);
  const formattedDrawAt = formatBogotaDateTime(context.raffle.drawAt);
  const headline = context.promoConfig.headlineOverride.trim() || context.raffle.title;

  const imageResponse = new ImageResponse(
    renderPromoImageElement({
      width,
      height,
      isSquare: format === "SQUARE_1080",
      headline,
      prizeName: context.raffle.prizeName,
      formattedPrice,
      lotteryName: context.raffle.lotteryName,
      formattedDrawAt,
      publicUrl,
      organizerName: context.promoConfig.organizerDisplayName.trim() || "Sorteo Oficial",
      promoConfig: context.promoConfig,
      heroDataUrl,
      logoDataUrl,
      qrDataUrl,
    }),
    { width, height },
  );

  const pngBuffer = Buffer.from(await imageResponse.arrayBuffer());
  const storagePath = `clients/${context.raffle.clientId}/raffles/${context.raffle.id}/promotions/${format.toLowerCase()}-v${context.themeVersion}-${contentHash.slice(0, 12)}.png`;

  const { error: uploadErr } = await adminSupabase.storage
    .from("promotions")
    .upload(storagePath, pngBuffer, {
      contentType: "image/png",
      upsert: false,
    });

  if (uploadErr && !uploadErr.message.toLowerCase().includes("already exists")) {
    throw uploadErr;
  }

  const insertedAsset = await withAuthenticatedRls(actor.userId, async (tx) => {
    const [inserted] = await tx
      .insert(promoAssets)
      .values({
        raffleId: context.raffle.id,
        clientId: context.raffle.clientId,
        themeVersion: context.themeVersion,
        format,
        contentHash,
        storageBucket: "promotions",
        storagePath,
        generatedBy: actor.userId,
      })
      .onConflictDoNothing()
      .returning();

    const finalAsset =
      inserted ??
      (
        await tx
          .select()
          .from(promoAssets)
          .where(
            and(
              eq(promoAssets.raffleId, context.raffle.id),
              eq(promoAssets.themeVersion, context.themeVersion),
              eq(promoAssets.format, format),
              eq(promoAssets.contentHash, contentHash),
            ),
          )
          .limit(1)
      )[0];

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      clientId: context.raffle.clientId,
      raffleId: context.raffle.id,
      entityType: "promo_asset",
      entityId: finalAsset?.id ?? storagePath,
      action: "PROMO_ASSET_GENERATED",
      newState: { format, themeVersion: context.themeVersion, contentHash },
    });

    return finalAsset;
  });

  const { data: signed } = await adminSupabase.storage
    .from("promotions")
    .createSignedUrl(storagePath, 1800, {
      download: `${context.raffle.slug}-${format.toLowerCase()}.png`,
    });

  return {
    asset: insertedAsset,
    signedUrl: signed?.signedUrl ? toPublicSupabaseUrl(signed.signedUrl) : null,
    reused: false,
  };
}

export async function listPromotionalAssets(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
) {
  const safeId = uuidSchema.parse(raffleId);

  const rows = await withAuthenticatedRls(actor.userId, async (tx) => {
    return tx
      .select()
      .from(promoAssets)
      .where(eq(promoAssets.raffleId, safeId))
      .orderBy(desc(promoAssets.createdAt));
  });

  if (rows.length === 0) {
    return [];
  }

  const adminSupabase = createSupabaseAdminClient();
  return Promise.all(
    rows.map(async (row) => {
      const { data } = await adminSupabase.storage
        .from(row.storageBucket)
        .createSignedUrl(row.storagePath, 1800, {
          download: `promocion-${row.format.toLowerCase()}-v${row.themeVersion}.png`,
        });
      return {
        ...row,
        signedUrl: data?.signedUrl ? toPublicSupabaseUrl(data.signedUrl) : null,
      };
    }),
  );
}
