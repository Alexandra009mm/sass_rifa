import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { withAuthenticatedRls, withServerExecutor } from "@/infrastructure/database/client";
import {
  buyers,
  payments,
  raffles,
  reservationItems,
  reservations,
  tickets,
} from "@/infrastructure/database/schema";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import { syncExpiredReservationsForRaffle } from "@/modules/tickets/ticket.service";
import {
  assertPaymentTransition,
  assertReservationTransition,
  type ReservationStatus,
} from "@/shared/domain/state-machines";
import {
  createConflictError,
  createForbiddenError,
  createNotFoundError,
  createValidationError,
} from "@/shared/errors/app-error";
import { stablePayloadHash } from "@/shared/security/hash";
import { enforceRateLimit } from "@/shared/security/rate-limit";
import { idempotencyKeySchema, slugSchema, uuidSchema } from "@/shared/validation/common";
import { colombianPhoneSchema } from "@/shared/validation/phone";

export const createPublicReservationInputSchema = z.object({
  ticketNumbers: z
    .array(z.string().trim().min(1).max(8))
    .min(1, "Debes seleccionar al menos un número.")
    .max(20, "No puedes reservar más de 20 números por operación."),
  buyerName: z
    .string()
    .trim()
    .min(2, "Ingresa tu nombre completo.")
    .max(120, "El nombre no puede superar 120 caracteres."),
  buyerPhone: colombianPhoneSchema,
  buyerEmail: z
    .string()
    .trim()
    .email("Ingresa un correo electrónico válido.")
    .max(254)
    .optional()
    .or(z.literal("")),
  privacyAccepted: z.literal(true, {
    message: "Debes aceptar la política de tratamiento de datos personales.",
  }),
});

export interface PublicReservationReceipt {
  reservationId: string;
  referenceCode: string;
  status: ReservationStatus;
  ticketNumbers: string[];
  ticketCount: number;
  unitPriceCop: number;
  totalAmountCop: number;
  expiresAt: string;
  paymentInstructions: string;
  isReplay: boolean;
}

function extractErrorMessage(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth++) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = current.cause;
    } else if (typeof current === "object" && current !== null && "message" in current) {
      parts.push(String((current as { message: unknown }).message));
      current = "cause" in current ? (current as { cause: unknown }).cause : null;
    } else {
      parts.push(String(current));
      break;
    }
  }
  return parts.join("\n");
}

function mapReservationRpcError(error: unknown): never {
  const message = extractErrorMessage(error);

  if (message.includes("SORTIA_ERR:RAFFLE_NOT_FOUND")) {
    throw createNotFoundError("La rifa solicitada no existe.");
  }
  if (message.includes("SORTIA_ERR:RAFFLE_NOT_OPEN")) {
    throw createConflictError("Esta rifa no está recibiendo reservas en este momento.");
  }
  if (message.includes("SORTIA_ERR:MAX_TICKETS_EXCEEDED")) {
    throw createValidationError("Superaste la cantidad máxima de números permitida por reserva.");
  }
  if (message.includes("SORTIA_ERR:IDEMPOTENCY_CONFLICT")) {
    throw createConflictError(
      "Esta clave de solicitud ya fue utilizada con datos diferentes.",
      "IDEMPOTENCY_CONFLICT",
    );
  }
  if (message.includes("SORTIA_ERR:TICKETS_UNAVAILABLE")) {
    throw createConflictError(
      "Uno o más números seleccionados acaban de ser reservados o pagados por otra persona.",
    );
  }
  if (
    message.includes("SORTIA_ERR:INVALID_TICKET_SELECTION") ||
    message.includes("SORTIA_ERR:EMPTY_TICKETS") ||
    message.includes("SORTIA_ERR:PRIVACY_REQUIRED")
  ) {
    throw createValidationError("La selección de números o aceptación de datos no es válida.");
  }

  throw error;
}

/**
 * Atomically reserves one or more tickets for an anonymous buyer with strict concurrency control,
 * rate limiting, server-calculated pricing, and idempotency protection.
 */
export async function createPublicReservation(params: {
  slug: string;
  rawBody: unknown;
  idempotencyKey: string;
  clientIp: string;
  correlationId: string;
}): Promise<PublicReservationReceipt> {
  const safeSlug = slugSchema.parse(params.slug);
  const safeIdemKey = idempotencyKeySchema.parse(params.idempotencyKey);
  const input = createPublicReservationInputSchema.parse(params.rawBody);

  // Enforce persistent rate limits across serverless instances before acquiring DB row locks.
  await enforceRateLimit({
    key: `pub_res_slug:${safeSlug}:${params.clientIp}`,
    maxHits: 12,
    windowSeconds: 60,
  });
  await enforceRateLimit({
    key: `pub_res_ip:${params.clientIp}`,
    maxHits: 40,
    windowSeconds: 300,
  });

  const sortedTickets = [...new Set(input.ticketNumbers)].sort((a, b) => a.localeCompare(b));
  if (sortedTickets.length !== input.ticketNumbers.length) {
    throw createValidationError("Se enviaron números duplicados en la selección.");
  }

  const requestHash = stablePayloadHash({
    slug: safeSlug,
    ticketNumbers: sortedTickets,
    buyerPhone: input.buyerPhone,
    buyerName: input.buyerName,
  });

  const ticketArraySql = sql.join(
    sortedTickets.map((ticket) => sql`${ticket}`),
    sql`, `,
  );

  try {
    const rows = await withServerExecutor(async (tx) => {
      return tx.execute<{
        reservation_id: string;
        reference_code: string;
        status: ReservationStatus;
        ticket_numbers: string[];
        ticket_count: number;
        unit_price_cop: number;
        total_amount_cop: number;
        expires_at: Date | string;
        payment_instructions: string;
        is_replay: boolean;
      }>(sql`
        SELECT *
        FROM private.create_public_reservation(
          ${safeSlug},
          ARRAY[${ticketArraySql}]::text[],
          ${input.buyerName},
          ${input.buyerPhone},
          ${input.buyerEmail || null},
          ${input.privacyAccepted},
          ${safeIdemKey},
          ${requestHash},
          ${params.correlationId}
        )
      `);
    });

    const row = rows[0];
    if (!row) {
      throw new Error("Reservation RPC returned no result.");
    }

    const expiresAtDate =
      row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at);

    return {
      reservationId: row.reservation_id,
      referenceCode: row.reference_code,
      status: row.status,
      ticketNumbers: row.ticket_numbers,
      ticketCount: Number(row.ticket_count),
      unitPriceCop: Number(row.unit_price_cop),
      totalAmountCop: Number(row.total_amount_cop),
      expiresAt: expiresAtDate.toISOString(),
      paymentInstructions: row.payment_instructions,
      isReplay: Boolean(row.is_replay),
    };
  } catch (error) {
    mapReservationRpcError(error);
  }
}

export interface OperatorReservationRow {
  id: string;
  referenceCode: string;
  status: ReservationStatus;
  ticketCount: number;
  unitPriceCop: number;
  totalAmountCop: number;
  expiresAt: Date;
  createdAt: Date;
  buyerName: string;
  buyerPhone: string;
  paymentId: string | null;
  paymentStatus: "PENDING" | "CONFIRMED" | "REJECTED" | null;
  ticketNumbers: string[];
}

export async function listRaffleReservations(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
  filters: {
    search?: string;
    status?: ReservationStatus;
    dateFrom?: Date;
    dateTo?: Date;
    page: number;
    pageSize: number;
  },
): Promise<{ items: OperatorReservationRow[]; total: number }> {
  const safeRaffleId = uuidSchema.parse(raffleId);

  // Sync overdue PENDING reservations before listing so status and expiry are authoritative.
  await syncExpiredReservationsForRaffle(safeRaffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({ id: raffles.id, clientId: raffles.clientId })
      .from(raffles)
      .where(eq(raffles.id, safeRaffleId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe o no tienes acceso a ella.");
    }

    const conditions = [eq(reservations.raffleId, safeRaffleId)];
    if (filters.status) {
      conditions.push(eq(reservations.status, filters.status));
    }
    if (filters.dateFrom) {
      conditions.push(gte(reservations.createdAt, filters.dateFrom));
    }
    if (filters.dateTo) {
      conditions.push(lte(reservations.createdAt, filters.dateTo));
    }
    if (filters.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(buyers.fullName, pattern),
          ilike(buyers.phoneE164, pattern),
          ilike(reservations.referenceCode, pattern),
          sql`EXISTS (
            SELECT 1 FROM public.reservation_items ri
            WHERE ri.reservation_id = ${reservations.id}
              AND ri.ticket_number ILIKE ${pattern}
          )`,
        )!,
      );
    }

    const whereClause = and(...conditions);
    const offset = (filters.page - 1) * filters.pageSize;

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(reservations)
      .innerJoin(buyers, eq(buyers.id, reservations.buyerId))
      .where(whereClause);

    const rows = await tx
      .select({
        id: reservations.id,
        referenceCode: reservations.referenceCode,
        status: reservations.status,
        ticketCount: reservations.ticketCount,
        unitPriceCop: reservations.unitPriceCop,
        totalAmountCop: reservations.totalAmountCop,
        expiresAt: reservations.expiresAt,
        createdAt: reservations.createdAt,
        buyerName: buyers.fullName,
        buyerPhone: buyers.phoneE164,
        paymentId: sql<string | null>`(
          SELECT p.id::text FROM public.payments p
          WHERE p.reservation_id = ${reservations.id}
          ORDER BY p.created_at DESC
          LIMIT 1
        )`,
        paymentStatus: sql<"PENDING" | "CONFIRMED" | "REJECTED" | null>`(
          SELECT p.status FROM public.payments p
          WHERE p.reservation_id = ${reservations.id}
          ORDER BY p.created_at DESC
          LIMIT 1
        )`,
      })
      .from(reservations)
      .innerJoin(buyers, eq(buyers.id, reservations.buyerId))
      .where(whereClause)
      .orderBy(desc(reservations.createdAt))
      .limit(filters.pageSize)
      .offset(offset);

    if (rows.length === 0) {
      return { items: [], total: countRow?.total ?? 0 };
    }

    const reservationIds = rows.map((r) => r.id);
    const itemRows = await tx
      .select({
        reservationId: reservationItems.reservationId,
        ticketNumber: reservationItems.ticketNumber,
      })
      .from(reservationItems)
      .where(inArray(reservationItems.reservationId, reservationIds));

    const numbersByReservation = new Map<string, string[]>();
    for (const item of itemRows) {
      const list = numbersByReservation.get(item.reservationId) ?? [];
      list.push(item.ticketNumber);
      numbersByReservation.set(item.reservationId, list);
    }

    const items: OperatorReservationRow[] = rows.map((row) => ({
      ...row,
      ticketNumbers: (numbersByReservation.get(row.id) ?? []).sort((a, b) => a.localeCompare(b)),
    }));

    return {
      items,
      total: countRow?.total ?? 0,
    };
  });
}

/**
 * Releases a PENDING or overdue reservation, preserving historical records (RN-10)
 * while blocking release of PAID reservations (RN-17).
 */
export async function releaseReservation(
  actor: SuperAdminActor | ClientOperatorActor,
  reservationId: string,
  reason: string,
  correlationId: string,
) {
  const safeResId = uuidSchema.parse(reservationId);
  const safeReason = reason.trim() || "Liberación operativa";

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const lockedResRows = await tx.execute<{
      id: string;
      raffle_id: string;
      client_id: string;
      status: ReservationStatus;
      expires_at: Date | string;
    }>(sql`
      SELECT id, raffle_id, client_id, status, expires_at
      FROM public.reservations
      WHERE id = ${safeResId}::uuid
      FOR UPDATE
    `);

    const res = lockedResRows[0];
    if (!res) {
      throw createNotFoundError("La reserva solicitada no existe.");
    }

    if (actor.role === "CLIENT_OPERATOR" && !actor.clientIds.includes(res.client_id)) {
      throw createForbiddenError();
    }

    if (res.status === "CONFIRMED") {
      throw createConflictError(
        "No puedes liberar una reserva confirmada o pagada.",
        "INVALID_STATE_TRANSITION",
      );
    }

    const expiresAt = res.expires_at instanceof Date ? res.expires_at : new Date(res.expires_at);
    const targetStatus: ReservationStatus =
      expiresAt.getTime() <= Date.now() ? "EXPIRED" : "CANCELLED";

    if (res.status !== "PENDING") {
      assertReservationTransition(res.status, targetStatus);
    }

    // Lock tickets in ascending sort_order before freeing them.
    const lockedTicketRows = await tx.execute<{ id: string }>(sql`
      SELECT t.id
      FROM public.reservation_items ri
      JOIN public.tickets t ON t.id = ri.ticket_id
      WHERE ri.reservation_id = ${safeResId}::uuid
        AND ri.status = 'ACTIVE'
      ORDER BY t.sort_order ASC
      FOR UPDATE OF t
    `);

    const ticketIds = lockedTicketRows.map((t) => t.id);
    const now = new Date();

    await tx
      .update(reservations)
      .set({
        status: targetStatus,
        releasedAt: now,
        releaseReason: safeReason,
      })
      .where(eq(reservations.id, safeResId));

    await tx
      .update(reservationItems)
      .set({ status: "RELEASED" })
      .where(
        and(eq(reservationItems.reservationId, safeResId), eq(reservationItems.status, "ACTIVE")),
      );

    if (ticketIds.length > 0) {
      await tx
        .update(tickets)
        .set({ status: "AVAILABLE", currentReservationId: null })
        .where(
          and(
            inArray(tickets.id, ticketIds),
            eq(tickets.currentReservationId, safeResId),
            eq(tickets.status, "RESERVED"),
          ),
        );
    }

    const [pendingPayment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.reservationId, safeResId), eq(payments.status, "PENDING")))
      .limit(1);

    if (pendingPayment) {
      assertPaymentTransition(pendingPayment.status, "REJECTED");
      await tx
        .update(payments)
        .set({
          status: "REJECTED",
          reviewedBy: actor.userId,
          reviewedAt: now,
          rejectionReason: safeReason,
        })
        .where(eq(payments.id, pendingPayment.id));
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      clientId: res.client_id,
      raffleId: res.raffle_id,
      entityType: "reservation",
      entityId: safeResId,
      action: targetStatus === "EXPIRED" ? "RESERVATION_EXPIRED_RELEASED" : "RESERVATION_CANCELLED",
      previousState: { status: res.status },
      newState: { status: targetStatus },
      metadata: { reason: safeReason, releasedTickets: ticketIds.length },
    });

    return {
      reservationId: safeResId,
      status: targetStatus,
      releasedTickets: ticketIds.length,
    };
  });
}
