import { and, desc, eq } from "drizzle-orm";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import { raffleAssets, raffleThemes, raffles } from "@/infrastructure/database/schema";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { SuperAdminActor } from "@/modules/auth/auth.service";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
  rafflePromoConfigSchema,
  raffleThemeConfigSchema,
  type RafflePromoConfig,
  type RaffleThemeConfig,
} from "@/modules/themes/theme.schema";
import { createConflictError, createNotFoundError } from "@/shared/errors/app-error";
import { uuidSchema } from "@/shared/validation/common";

export interface RaffleThemeWorkspace {
  raffleId: string;
  clientId: string;
  draftVersion: number | null;
  publishedVersion: number | null;
  draftConfig: RaffleThemeConfig;
  draftPromoConfig: RafflePromoConfig;
  publishedConfig: RaffleThemeConfig | null;
  versions: Array<{
    id: string;
    version: number;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    templateKey: string;
    publishedAt: Date | null;
    updatedAt: Date;
  }>;
}

export async function getRaffleThemeWorkspace(
  actor: SuperAdminActor,
  raffleId: string,
): Promise<RaffleThemeWorkspace> {
  const safeId = uuidSchema.parse(raffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({ id: raffles.id, clientId: raffles.clientId })
      .from(raffles)
      .where(eq(raffles.id, safeId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe.");
    }

    const themeRows = await tx
      .select()
      .from(raffleThemes)
      .where(eq(raffleThemes.raffleId, safeId))
      .orderBy(desc(raffleThemes.version));

    const draftRow = themeRows.find((r) => r.status === "DRAFT");
    const publishedRow = themeRows.find((r) => r.status === "PUBLISHED");

    const sourceDraft = draftRow ?? publishedRow;
    const draftConfig = sourceDraft
      ? raffleThemeConfigSchema.parse(sourceDraft.configJson)
      : DEFAULT_RAFFLE_THEME_CONFIG;
    const draftPromoConfig = sourceDraft
      ? rafflePromoConfigSchema.parse(sourceDraft.promoConfigJson)
      : DEFAULT_RAFFLE_PROMO_CONFIG;
    const publishedConfig = publishedRow
      ? raffleThemeConfigSchema.parse(publishedRow.configJson)
      : null;

    return {
      raffleId: raffle.id,
      clientId: raffle.clientId,
      draftVersion: draftRow?.version ?? null,
      publishedVersion: publishedRow?.version ?? null,
      draftConfig,
      draftPromoConfig,
      publishedConfig,
      versions: themeRows.map((r) => ({
        id: r.id,
        version: r.version,
        status: r.status,
        templateKey: r.templateKey,
        publishedAt: r.publishedAt,
        updatedAt: r.updatedAt,
      })),
    };
  });
}

/**
 * Verifies every Storage asset path referenced by a theme belongs strictly to this raffle and client.
 */
async function assertThemeAssetsBelongToRaffle(
  tx: Parameters<Parameters<typeof withAuthenticatedRls>[1]>[0],
  raffleId: string,
  clientId: string,
  config: RaffleThemeConfig,
  promoConfig: RafflePromoConfig,
) {
  const paths = [
    config.assets.coverAssetPath,
    config.assets.logoAssetPath,
    ...config.assets.galleryAssetPaths,
    promoConfig.assets.heroAssetPath,
    promoConfig.assets.logoAssetPath,
  ].filter((p): p is string => Boolean(p));

  if (paths.length === 0) {
    return;
  }

  const ownedAssets = await tx
    .select({ objectPath: raffleAssets.objectPath })
    .from(raffleAssets)
    .where(and(eq(raffleAssets.raffleId, raffleId), eq(raffleAssets.clientId, clientId)));

  const ownedSet = new Set(ownedAssets.map((a) => a.objectPath));
  for (const path of paths) {
    if (!ownedSet.has(path)) {
      throw createConflictError("Uno o más archivos multimedia no pertenecen a esta rifa.");
    }
  }
}

/**
 * Saves draft visual configuration without altering the live published version.
 */
export async function saveRaffleThemeDraft(
  actor: SuperAdminActor,
  raffleId: string,
  rawInput: { config: unknown; promoConfig: unknown },
  correlationId: string,
) {
  const safeId = uuidSchema.parse(raffleId);
  const config = raffleThemeConfigSchema.parse(rawInput.config);
  const promoConfig = rafflePromoConfigSchema.parse(rawInput.promoConfig);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({ id: raffles.id, clientId: raffles.clientId })
      .from(raffles)
      .where(eq(raffles.id, safeId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe.");
    }

    await assertThemeAssetsBelongToRaffle(tx, raffle.id, raffle.clientId, config, promoConfig);

    const existingRows = await tx
      .select()
      .from(raffleThemes)
      .where(eq(raffleThemes.raffleId, safeId))
      .orderBy(desc(raffleThemes.version));

    const currentDraft = existingRows.find((r) => r.status === "DRAFT");
    const maxVersion = existingRows.reduce((max, r) => Math.max(max, r.version), 0);

    let saved;
    if (currentDraft) {
      const [updated] = await tx
        .update(raffleThemes)
        .set({
          templateKey: config.templateKey,
          configJson: config,
          promoConfigJson: promoConfig,
        })
        .where(eq(raffleThemes.id, currentDraft.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await tx
        .insert(raffleThemes)
        .values({
          raffleId: raffle.id,
          clientId: raffle.clientId,
          version: maxVersion + 1,
          status: "DRAFT",
          templateKey: config.templateKey,
          configJson: config,
          promoConfigJson: promoConfig,
          createdBy: actor.userId,
        })
        .returning();
      saved = inserted;
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: raffle.clientId,
      raffleId: raffle.id,
      entityType: "raffle_theme",
      entityId: saved?.id ?? raffle.id,
      action: "THEME_DRAFT_SAVED",
      newState: { version: saved?.version, templateKey: config.templateKey },
    });

    return saved;
  });
}

/**
 * Publishes the current draft theme as a new immutable version, archiving the previous published version.
 */
export async function publishRaffleTheme(
  actor: SuperAdminActor,
  raffleId: string,
  correlationId: string,
) {
  const safeId = uuidSchema.parse(raffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({ id: raffles.id, clientId: raffles.clientId })
      .from(raffles)
      .where(eq(raffles.id, safeId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe.");
    }

    const themeRows = await tx
      .select()
      .from(raffleThemes)
      .where(eq(raffleThemes.raffleId, safeId))
      .orderBy(desc(raffleThemes.version));

    const draft = themeRows.find((r) => r.status === "DRAFT");
    if (!draft) {
      throw createConflictError("No hay un borrador de diseño pendiente por publicar.");
    }

    const previousPublished = themeRows.find((r) => r.status === "PUBLISHED");
    const now = new Date();

    if (previousPublished) {
      await tx
        .update(raffleThemes)
        .set({ status: "ARCHIVED" })
        .where(eq(raffleThemes.id, previousPublished.id));
    }

    const [published] = await tx
      .update(raffleThemes)
      .set({ status: "PUBLISHED", publishedAt: now })
      .where(eq(raffleThemes.id, draft.id))
      .returning();

    await tx
      .update(raffles)
      .set({ publishedThemeVersion: draft.version })
      .where(eq(raffles.id, raffle.id));

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: raffle.clientId,
      raffleId: raffle.id,
      entityType: "raffle_theme",
      entityId: draft.id,
      action: "THEME_PUBLISHED",
      previousState: previousPublished ? { version: previousPublished.version } : null,
      newState: { version: draft.version },
    });

    return published;
  });
}
