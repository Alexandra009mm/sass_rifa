import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { withAnonRls, withAuthenticatedRls } from "@/infrastructure/database/client";
import {
  clients,
  raffleThemes,
  raffles,
  reservations,
  tickets,
} from "@/infrastructure/database/schema";
import { createSupabaseAdminClient } from "@/infrastructure/supabase/admin";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
  raffleThemeConfigSchema,
  type RaffleThemeConfig,
} from "@/modules/themes/theme.schema";
import { buildTicketBatch } from "@/modules/tickets/ticket.service";
import { assertRaffleTransition, type RaffleStatus } from "@/shared/domain/state-machines";
import {
  createConflictError,
  createNotFoundError,
  createValidationError,
} from "@/shared/errors/app-error";
import { toPublicSupabaseUrl } from "@/shared/config/env";
import { slugSchema, uuidSchema } from "@/shared/validation/common";

export const createRaffleInputSchema = z.object({
  clientId: uuidSchema,
  slug: slugSchema,
  title: z.string().trim().min(3, "El título debe tener al menos 3 caracteres.").max(160),
  prizeName: z.string().trim().min(3, "El premio debe tener al menos 3 caracteres.").max(160),
  prizeDescription: z.string().trim().max(2000).default(""),
  ticketPriceCop: z.coerce
    .number()
    .int("El precio debe ser un entero en pesos COP.")
    .min(1000, "El precio mínimo por boleta es $1.000 COP.")
    .max(50_000_000),
  totalTickets: z.coerce.number().int().min(10).max(10_000),
  numberDigits: z.coerce.number().int().min(2).max(4),
  numberStart: z.coerce
    .number()
    .int()
    .refine((v) => v === 0 || v === 1, {
      message: "El número inicial debe ser 0 o 1.",
    }),
  maxTicketsPerReservation: z.coerce.number().int().min(1).max(20).default(10),
  reservationTtlMinutes: z.coerce.number().int().min(10).max(4320).default(30),
  lotteryName: z.string().trim().min(2, "Indica la lotería oficial de referencia.").max(120),
  drawAt: z.coerce.date({ message: "Ingresa una fecha de sorteo válida." }),
  paymentInstructions: z.string().trim().max(2000).default(""),
  legalTerms: z.string().trim().max(4000).default(""),
  legalAuthorizationRef: z.string().trim().max(200).default(""),
  contactInfo: z.string().trim().max(300).default(""),
});

export const updateRaffleInputSchema = createRaffleInputSchema
  .omit({ clientId: true, slug: true })
  .partial();

export async function listAdminRaffles(
  actor: SuperAdminActor,
  filters: {
    search?: string;
    status?: RaffleStatus;
    clientId?: string;
    page: number;
    pageSize: number;
  },
) {
  return withAuthenticatedRls(actor.userId, async (tx) => {
    const conditions = [];
    if (filters.status) {
      conditions.push(eq(raffles.status, filters.status));
    }
    if (filters.clientId) {
      conditions.push(eq(raffles.clientId, uuidSchema.parse(filters.clientId)));
    }
    if (filters.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(raffles.title, pattern),
          ilike(raffles.slug, pattern),
          ilike(raffles.prizeName, pattern),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (filters.page - 1) * filters.pageSize;

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(raffles)
      .where(whereClause);

    const items = await tx
      .select({
        id: raffles.id,
        clientId: raffles.clientId,
        clientName: clients.name,
        slug: raffles.slug,
        title: raffles.title,
        prizeName: raffles.prizeName,
        ticketPriceCop: raffles.ticketPriceCop,
        totalTickets: raffles.totalTickets,
        lotteryName: raffles.lotteryName,
        drawAt: raffles.drawAt,
        status: raffles.status,
        publishedThemeVersion: raffles.publishedThemeVersion,
        createdAt: raffles.createdAt,
        paidCount: sql<number>`(
          SELECT count(*)::int FROM public.tickets t
          WHERE t.raffle_id = ${raffles.id} AND t.status = 'PAID'
        )`,
        reservedCount: sql<number>`(
          SELECT count(*)::int FROM public.tickets t
          WHERE t.raffle_id = ${raffles.id} AND t.status = 'RESERVED'
        )`,
      })
      .from(raffles)
      .innerJoin(clients, eq(clients.id, raffles.clientId))
      .where(whereClause)
      .orderBy(desc(raffles.createdAt))
      .limit(filters.pageSize)
      .offset(offset);

    return {
      items,
      total: countRow?.total ?? 0,
    };
  });
}

export async function listOperatorRaffles(actor: ClientOperatorActor) {
  return withAuthenticatedRls(actor.userId, async (tx) => {
    return tx
      .select({
        id: raffles.id,
        clientId: raffles.clientId,
        clientName: clients.name,
        slug: raffles.slug,
        title: raffles.title,
        prizeName: raffles.prizeName,
        ticketPriceCop: raffles.ticketPriceCop,
        totalTickets: raffles.totalTickets,
        lotteryName: raffles.lotteryName,
        drawAt: raffles.drawAt,
        status: raffles.status,
        publishedThemeVersion: raffles.publishedThemeVersion,
        availableCount: sql<number>`(
          SELECT count(*)::int FROM public.tickets t
          WHERE t.raffle_id = ${raffles.id} AND t.status = 'AVAILABLE'
        )`,
        reservedCount: sql<number>`(
          SELECT count(*)::int FROM public.tickets t
          WHERE t.raffle_id = ${raffles.id} AND t.status = 'RESERVED'
        )`,
        paidCount: sql<number>`(
          SELECT count(*)::int FROM public.tickets t
          WHERE t.raffle_id = ${raffles.id} AND t.status = 'PAID'
        )`,
      })
      .from(raffles)
      .innerJoin(clients, eq(clients.id, raffles.clientId))
      .orderBy(desc(raffles.createdAt));
  });
}

export async function getRaffleDetailForActor(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
) {
  const safeId = uuidSchema.parse(raffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({
        raffle: raffles,
        clientName: clients.name,
        clientStatus: clients.status,
      })
      .from(raffles)
      .innerJoin(clients, eq(clients.id, raffles.clientId))
      .where(eq(raffles.id, safeId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe o no tienes acceso a ella.");
    }

    return raffle;
  });
}

export interface PublicRaffleDetail {
  id: string;
  slug: string;
  title: string;
  prizeName: string;
  prizeDescription: string;
  ticketPriceCop: number;
  totalTickets: number;
  numberDigits: number;
  numberStart: number;
  maxTicketsPerReservation: number;
  reservationTtlMinutes: number;
  lotteryName: string;
  drawAt: Date;
  paymentInstructions: string;
  legalTerms: string;
  legalAuthorizationRef: string;
  contactInfo: string;
  status: RaffleStatus;
  theme: RaffleThemeConfig;
  signedAssets: {
    coverUrl: string | null;
    logoUrl: string | null;
    galleryUrls: string[];
  };
}

/**
 * Loads published raffle metadata, published visual configuration, and short-lived signed Storage URLs.
 * Never exposes DRAFT/ARCHIVED raffles, internal client ownership details, or buyer PII.
 */
export async function getPublicRaffleBySlug(slug: string): Promise<PublicRaffleDetail> {
  const safeSlug = slugSchema.parse(slug);

  const row = await withAnonRls(async (tx) => {
    const [raffle] = await tx
      .select({
        id: raffles.id,
        slug: raffles.slug,
        title: raffles.title,
        prizeName: raffles.prizeName,
        prizeDescription: raffles.prizeDescription,
        ticketPriceCop: raffles.ticketPriceCop,
        totalTickets: raffles.totalTickets,
        numberDigits: raffles.numberDigits,
        numberStart: raffles.numberStart,
        maxTicketsPerReservation: raffles.maxTicketsPerReservation,
        reservationTtlMinutes: raffles.reservationTtlMinutes,
        lotteryName: raffles.lotteryName,
        drawAt: raffles.drawAt,
        paymentInstructions: raffles.paymentInstructions,
        legalTerms: raffles.legalTerms,
        legalAuthorizationRef: raffles.legalAuthorizationRef,
        contactInfo: raffles.contactInfo,
        status: raffles.status,
      })
      .from(raffles)
      .where(eq(raffles.slug, safeSlug))
      .limit(1);

    if (!raffle) {
      return null;
    }

    const [themeRow] = await tx
      .select({
        configJson: raffleThemes.configJson,
      })
      .from(raffleThemes)
      .where(and(eq(raffleThemes.raffleId, raffle.id), eq(raffleThemes.status, "PUBLISHED")))
      .limit(1);

    return { raffle, themeRow };
  });

  if (!row) {
    throw createNotFoundError("Esta rifa no existe o aún no ha sido publicada.");
  }

  const parsedTheme = row.themeRow
    ? raffleThemeConfigSchema.safeParse(row.themeRow.configJson)
    : null;
  const theme = parsedTheme?.success ? parsedTheme.data : DEFAULT_RAFFLE_THEME_CONFIG;

  const signedAssets = await signPublishedRaffleAssets(theme);

  return {
    ...row.raffle,
    theme,
    signedAssets,
  };
}

export async function signPublishedRaffleAssets(theme: RaffleThemeConfig): Promise<{
  coverUrl: string | null;
  logoUrl: string | null;
  galleryUrls: string[];
}> {
  const paths = [
    theme.assets.coverAssetPath,
    theme.assets.logoAssetPath,
    ...theme.assets.galleryAssetPaths,
  ].filter((p): p is string => Boolean(p));

  if (paths.length === 0) {
    return { coverUrl: null, logoUrl: null, galleryUrls: [] };
  }

  try {
    const adminSupabase = createSupabaseAdminClient();
    const { data, error } = await adminSupabase.storage
      .from("raffle-assets")
      .createSignedUrls(paths, 3600);

    if (error || !data) {
      return { coverUrl: null, logoUrl: null, galleryUrls: [] };
    }

    const urlByPath = new Map<string, string>();
    for (const item of data) {
      if (item.path && item.signedUrl) {
        urlByPath.set(item.path, toPublicSupabaseUrl(item.signedUrl));
      }
    }

    return {
      coverUrl: theme.assets.coverAssetPath
        ? (urlByPath.get(theme.assets.coverAssetPath) ?? null)
        : null,
      logoUrl: theme.assets.logoAssetPath
        ? (urlByPath.get(theme.assets.logoAssetPath) ?? null)
        : null,
      galleryUrls: theme.assets.galleryAssetPaths
        .map((path) => urlByPath.get(path))
        .filter((url): url is string => Boolean(url)),
    };
  } catch {
    return { coverUrl: null, logoUrl: null, galleryUrls: [] };
  }
}

export async function createRaffle(
  actor: SuperAdminActor,
  rawInput: unknown,
  correlationId: string,
) {
  const input = createRaffleInputSchema.parse(rawInput);

  if (input.drawAt.getTime() <= Date.now()) {
    throw createValidationError("La fecha del sorteo debe ser posterior a la hora actual.");
  }

  // Validate ticket range capacity before touching the database.
  buildTicketBatch(
    "00000000-0000-4000-8000-000000000000",
    input.clientId,
    input.totalTickets,
    input.numberDigits,
    input.numberStart,
  );

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [client] = await tx
      .select({ id: clients.id, status: clients.status })
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);

    if (!client) {
      throw createNotFoundError("El cliente seleccionado no existe.");
    }
    if (client.status !== "ACTIVE") {
      throw createConflictError("No es posible crear rifas para un cliente desactivado.");
    }

    const existingSlug = await tx
      .select({ id: raffles.id })
      .from(raffles)
      .where(eq(raffles.slug, input.slug))
      .limit(1);

    if (existingSlug.length > 0) {
      throw createConflictError("Ya existe otra rifa con ese enlace público (slug).");
    }

    const [created] = await tx
      .insert(raffles)
      .values({
        clientId: input.clientId,
        slug: input.slug,
        title: input.title,
        prizeName: input.prizeName,
        prizeDescription: input.prizeDescription,
        ticketPriceCop: input.ticketPriceCop,
        totalTickets: input.totalTickets,
        numberDigits: input.numberDigits,
        numberStart: input.numberStart,
        maxTicketsPerReservation: input.maxTicketsPerReservation,
        reservationTtlMinutes: input.reservationTtlMinutes,
        lotteryName: input.lotteryName,
        drawAt: input.drawAt,
        paymentInstructions: input.paymentInstructions,
        legalTerms: input.legalTerms,
        legalAuthorizationRef: input.legalAuthorizationRef,
        contactInfo: input.contactInfo,
        status: "DRAFT",
        createdBy: actor.userId,
      })
      .returning();

    if (!created) {
      throw new Error("Raffle insert returned no record.");
    }

    await tx.insert(raffleThemes).values({
      raffleId: created.id,
      clientId: created.clientId,
      version: 1,
      status: "DRAFT",
      templateKey: DEFAULT_RAFFLE_THEME_CONFIG.templateKey,
      configJson: DEFAULT_RAFFLE_THEME_CONFIG,
      promoConfigJson: DEFAULT_RAFFLE_PROMO_CONFIG,
      createdBy: actor.userId,
    });

    const ticketRows = buildTicketBatch(
      created.id,
      created.clientId,
      created.totalTickets,
      created.numberDigits,
      created.numberStart,
    );

    const chunkSize = 1000;
    for (let i = 0; i < ticketRows.length; i += chunkSize) {
      await tx.insert(tickets).values(ticketRows.slice(i, i + chunkSize));
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: created.clientId,
      raffleId: created.id,
      entityType: "raffle",
      entityId: created.id,
      action: "RAFFLE_CREATED",
      newState: {
        slug: created.slug,
        status: created.status,
        ticketPriceCop: created.ticketPriceCop,
        totalTickets: created.totalTickets,
      },
    });

    return created;
  });
}

export async function updateRaffle(
  actor: SuperAdminActor,
  raffleId: string,
  rawInput: unknown,
  correlationId: string,
) {
  const safeId = uuidSchema.parse(raffleId);
  const input = updateRaffleInputSchema.parse(rawInput);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [existing] = await tx.select().from(raffles).where(eq(raffles.id, safeId)).limit(1);
    if (!existing) {
      throw createNotFoundError("La rifa no existe.");
    }

    if (existing.status === "FINISHED" || existing.status === "ARCHIVED") {
      throw createConflictError("Las rifas finalizadas o archivadas no pueden editarse.");
    }

    const wantsTicketRangeChange =
      (input.totalTickets !== undefined && input.totalTickets !== existing.totalTickets) ||
      (input.numberDigits !== undefined && input.numberDigits !== existing.numberDigits) ||
      (input.numberStart !== undefined && input.numberStart !== existing.numberStart);

    if (wantsTicketRangeChange) {
      if (existing.status !== "DRAFT") {
        throw createConflictError(
          "Solo puedes cambiar el formato o cantidad de números mientras la rifa está en borrador.",
        );
      }

      const [resCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(reservations)
        .where(eq(reservations.raffleId, existing.id));

      if ((resCount?.count ?? 0) > 0) {
        throw createConflictError(
          "No es posible regenerar números porque ya existen reservas registradas.",
        );
      }
    }

    const nextTotal = input.totalTickets ?? existing.totalTickets;
    const nextDigits = input.numberDigits ?? existing.numberDigits;
    const nextStart = input.numberStart ?? existing.numberStart;

    if (wantsTicketRangeChange) {
      buildTicketBatch(existing.id, existing.clientId, nextTotal, nextDigits, nextStart);
    }

    const [updated] = await tx
      .update(raffles)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.prizeName !== undefined ? { prizeName: input.prizeName } : {}),
        ...(input.prizeDescription !== undefined
          ? { prizeDescription: input.prizeDescription }
          : {}),
        ...(input.ticketPriceCop !== undefined ? { ticketPriceCop: input.ticketPriceCop } : {}),
        ...(input.totalTickets !== undefined ? { totalTickets: input.totalTickets } : {}),
        ...(input.numberDigits !== undefined ? { numberDigits: input.numberDigits } : {}),
        ...(input.numberStart !== undefined ? { numberStart: input.numberStart } : {}),
        ...(input.maxTicketsPerReservation !== undefined
          ? { maxTicketsPerReservation: input.maxTicketsPerReservation }
          : {}),
        ...(input.reservationTtlMinutes !== undefined
          ? { reservationTtlMinutes: input.reservationTtlMinutes }
          : {}),
        ...(input.lotteryName !== undefined ? { lotteryName: input.lotteryName } : {}),
        ...(input.drawAt !== undefined ? { drawAt: input.drawAt } : {}),
        ...(input.paymentInstructions !== undefined
          ? { paymentInstructions: input.paymentInstructions }
          : {}),
        ...(input.legalTerms !== undefined ? { legalTerms: input.legalTerms } : {}),
        ...(input.legalAuthorizationRef !== undefined
          ? { legalAuthorizationRef: input.legalAuthorizationRef }
          : {}),
        ...(input.contactInfo !== undefined ? { contactInfo: input.contactInfo } : {}),
      })
      .where(eq(raffles.id, safeId))
      .returning();

    if (!updated) {
      throw createNotFoundError("No fue posible actualizar la rifa.");
    }

    // Regenerate tickets via guarded server function when DRAFT range changed cleanly.
    if (wantsTicketRangeChange) {
      await tx.execute(sql`DELETE FROM public.tickets WHERE raffle_id = ${existing.id}::uuid`);
      const batch = buildTicketBatch(
        updated.id,
        updated.clientId,
        updated.totalTickets,
        updated.numberDigits,
        updated.numberStart,
      );
      for (let i = 0; i < batch.length; i += 1000) {
        await tx.insert(tickets).values(batch.slice(i, i + 1000));
      }
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: updated.clientId,
      raffleId: updated.id,
      entityType: "raffle",
      entityId: updated.id,
      action:
        input.ticketPriceCop !== undefined && input.ticketPriceCop !== existing.ticketPriceCop
          ? "RAFFLE_PRICE_UPDATED"
          : "RAFFLE_UPDATED",
      previousState: {
        ticketPriceCop: existing.ticketPriceCop,
        drawAt: existing.drawAt.toISOString(),
      },
      newState: {
        ticketPriceCop: updated.ticketPriceCop,
        drawAt: updated.drawAt.toISOString(),
      },
    });

    return updated;
  });
}

export async function transitionRaffleStatus(
  actor: SuperAdminActor,
  raffleId: string,
  targetStatus: RaffleStatus,
  correlationId: string,
) {
  const safeId = uuidSchema.parse(raffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [existing] = await tx
      .select({
        raffle: raffles,
        clientStatus: clients.status,
      })
      .from(raffles)
      .innerJoin(clients, eq(clients.id, raffles.clientId))
      .where(eq(raffles.id, safeId))
      .limit(1);

    if (!existing) {
      throw createNotFoundError("La rifa solicitada no existe.");
    }

    const current = existing.raffle;
    assertRaffleTransition(current.status, targetStatus);

    let nextPublishedThemeVersion = current.publishedThemeVersion;
    const now = new Date();

    if (targetStatus === "PUBLISHED") {
      if (existing.clientStatus !== "ACTIVE") {
        throw createConflictError("No puedes publicar una rifa de un cliente inactivo.");
      }
      if (current.drawAt.getTime() <= now.getTime()) {
        throw createValidationError("La fecha del sorteo debe ser futura antes de publicar.");
      }
      if (current.paymentInstructions.trim().length < 10) {
        throw createValidationError(
          "Configura instrucciones de pago detalladas antes de publicar la rifa.",
        );
      }
      if (current.legalTerms.trim().length < 10) {
        throw createValidationError("Configura los términos legales antes de publicar.");
      }
      if (current.legalAuthorizationRef.trim().length < 2) {
        throw createValidationError(
          "Registra la referencia de autorización o constancia legal aplicable.",
        );
      }
      if (current.contactInfo.trim().length < 5) {
        throw createValidationError("Configura la información de contacto antes de publicar.");
      }

      const [publishedTheme] = await tx
        .select()
        .from(raffleThemes)
        .where(and(eq(raffleThemes.raffleId, current.id), eq(raffleThemes.status, "PUBLISHED")))
        .limit(1);

      if (!publishedTheme) {
        const [draftTheme] = await tx
          .select()
          .from(raffleThemes)
          .where(and(eq(raffleThemes.raffleId, current.id), eq(raffleThemes.status, "DRAFT")))
          .limit(1);

        if (!draftTheme) {
          throw createValidationError(
            "La rifa requiere una configuración visual antes de publicar.",
          );
        }

        await tx
          .update(raffleThemes)
          .set({ status: "PUBLISHED", publishedAt: now })
          .where(eq(raffleThemes.id, draftTheme.id));

        nextPublishedThemeVersion = draftTheme.version;
      } else {
        nextPublishedThemeVersion = publishedTheme.version;
      }
    }

    const [updated] = await tx
      .update(raffles)
      .set({
        status: targetStatus,
        publishedThemeVersion: nextPublishedThemeVersion,
        ...(targetStatus === "PUBLISHED" && !current.publishedAt ? { publishedAt: now } : {}),
        ...(targetStatus === "FINISHED" ? { finishedAt: now } : {}),
        ...(targetStatus === "ARCHIVED" ? { archivedAt: now } : {}),
      })
      .where(eq(raffles.id, safeId))
      .returning();

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: current.clientId,
      raffleId: current.id,
      entityType: "raffle",
      entityId: current.id,
      action: "RAFFLE_STATUS_CHANGED",
      previousState: { status: current.status },
      newState: { status: targetStatus },
    });

    return updated;
  });
}
