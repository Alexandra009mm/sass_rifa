import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import {
  buyers,
  payments,
  raffles,
  reservationItems,
  reservations,
  tickets,
} from "@/infrastructure/database/schema";
import { createSupabaseAdminClient } from "@/infrastructure/supabase/admin";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import { syncExpiredReservationsForRaffle } from "@/modules/tickets/ticket.service";
import {
  assertPaymentTransition,
  assertReservationTransition,
  type PaymentStatus,
  type RaffleStatus,
  type ReservationStatus,
  type TicketStatus,
} from "@/shared/domain/state-machines";
import {
  createConflictError,
  createForbiddenError,
  createNotFoundError,
} from "@/shared/errors/app-error";
import { uuidSchema } from "@/shared/validation/common";
import { uploadRaffleMediaAsset } from "@/modules/themes/storage-upload.service";

export const confirmPaymentInputSchema = z.object({
  paymentMethodLabel: z.string().trim().min(2).max(80).optional(),
});

export const rejectPaymentInputSchema = z.object({
  reason: z.string().trim().min(3, "Indica el motivo del rechazo.").max(300),
});

export interface OperatorPaymentRow {
  id: string;
  reservationId: string;
  referenceCode: string;
  reservationStatus: ReservationStatus;
  amountCop: number;
  status: PaymentStatus;
  paymentMethodLabel: string | null;
  proofObjectPath: string | null;
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  buyerName: string;
  buyerPhone: string;
  ticketNumbers: string[];
}

export async function listRafflePayments(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
  filters: { status?: PaymentStatus; page: number; pageSize: number },
): Promise<{ items: OperatorPaymentRow[]; total: number }> {
  const safeRaffleId = uuidSchema.parse(raffleId);
  await syncExpiredReservationsForRaffle(safeRaffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const conditions = [eq(payments.raffleId, safeRaffleId)];
    if (filters.status) {
      conditions.push(eq(payments.status, filters.status));
    }

    const whereClause = and(...conditions);
    const offset = (filters.page - 1) * filters.pageSize;

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(payments)
      .where(whereClause);

    const rows = await tx
      .select({
        id: payments.id,
        reservationId: payments.reservationId,
        referenceCode: reservations.referenceCode,
        reservationStatus: reservations.status,
        amountCop: payments.amountCop,
        status: payments.status,
        paymentMethodLabel: payments.paymentMethodLabel,
        proofObjectPath: payments.proofObjectPath,
        rejectionReason: payments.rejectionReason,
        reviewedAt: payments.reviewedAt,
        createdAt: payments.createdAt,
        buyerName: buyers.fullName,
        buyerPhone: buyers.phoneE164,
      })
      .from(payments)
      .innerJoin(reservations, eq(reservations.id, payments.reservationId))
      .innerJoin(buyers, eq(buyers.id, reservations.buyerId))
      .where(whereClause)
      .orderBy(desc(payments.createdAt))
      .limit(filters.pageSize)
      .offset(offset);

    if (rows.length === 0) {
      return { items: [], total: countRow?.total ?? 0 };
    }

    const resIds = rows.map((r) => r.reservationId);
    const itemRows = await tx
      .select({
        reservationId: reservationItems.reservationId,
        ticketNumber: reservationItems.ticketNumber,
      })
      .from(reservationItems)
      .where(inArray(reservationItems.reservationId, resIds));

    const numbersByRes = new Map<string, string[]>();
    for (const item of itemRows) {
      const arr = numbersByRes.get(item.reservationId) ?? [];
      arr.push(item.ticketNumber);
      numbersByRes.set(item.reservationId, arr);
    }

    return {
      items: rows.map((row) => ({
        ...row,
        ticketNumbers: (numbersByRes.get(row.reservationId) ?? []).sort((a, b) =>
          a.localeCompare(b),
        ),
      })),
      total: countRow?.total ?? 0,
    };
  });
}

/**
 * Confirms a pending payment atomically inside PostgreSQL, guarding against duplicate
 * confirmations (RN-09) and expired reservations whose numbers were already reassigned (RN-21).
 */
export async function confirmPayment(
  actor: SuperAdminActor | ClientOperatorActor,
  paymentId: string,
  rawInput: unknown,
  correlationId: string,
) {
  const safePaymentId = uuidSchema.parse(paymentId);
  const input = confirmPaymentInputSchema.parse(rawInput ?? {});

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const paymentRows = await tx.execute<{
      id: string;
      reservation_id: string;
      raffle_id: string;
      client_id: string;
      amount_cop: number;
      status: PaymentStatus;
    }>(sql`
      SELECT id, reservation_id, raffle_id, client_id, amount_cop, status
      FROM public.payments
      WHERE id = ${safePaymentId}::uuid
      FOR UPDATE
    `);

    const payment = paymentRows[0];
    if (!payment) {
      throw createNotFoundError("El registro de pago no existe.");
    }

    if (actor.role === "CLIENT_OPERATOR" && !actor.clientIds.includes(payment.client_id)) {
      throw createForbiddenError();
    }

    assertPaymentTransition(payment.status, "CONFIRMED");

    const resRows = await tx.execute<{
      id: string;
      status: ReservationStatus;
      expires_at: Date | string;
    }>(sql`
      SELECT id, status, expires_at
      FROM public.reservations
      WHERE id = ${payment.reservation_id}::uuid
      FOR UPDATE
    `);

    const reservation = resRows[0];
    if (!reservation) {
      throw createNotFoundError("La reserva asociada al pago no existe.");
    }

    assertReservationTransition(reservation.status, "CONFIRMED");

    const [raffleRow] = await tx
      .select({ status: raffles.status })
      .from(raffles)
      .where(eq(raffles.id, payment.raffle_id))
      .limit(1);

    if (!raffleRow || !(["PUBLISHED", "PAUSED"] as RaffleStatus[]).includes(raffleRow.status)) {
      throw createConflictError(
        "Solo se pueden confirmar pagos de rifas publicadas o pausadas.",
        "INVALID_STATE_TRANSITION",
      );
    }

    // Lock all tickets belonging to this reservation in ascending sort_order to prevent deadlocks.
    const lockedItems = await tx.execute<{
      item_id: string;
      ticket_id: string;
      ticket_status: TicketStatus;
      current_reservation_id: string | null;
    }>(sql`
      SELECT
        ri.id AS item_id,
        t.id AS ticket_id,
        t.status AS ticket_status,
        t.current_reservation_id
      FROM public.reservation_items ri
      JOIN public.tickets t ON t.id = ri.ticket_id
      WHERE ri.reservation_id = ${reservation.id}::uuid
      ORDER BY t.sort_order ASC
      FOR UPDATE OF t
    `);

    if (lockedItems.length === 0) {
      throw createConflictError("La reserva no contiene números asociados.");
    }

    // Validate ticket ownership (PENDING) or un-reassigned availability (EXPIRED per RN-21).
    for (const item of lockedItems) {
      if (reservation.status === "PENDING") {
        if (item.ticket_status !== "RESERVED" || item.current_reservation_id !== reservation.id) {
          throw createConflictError(
            "Uno o más números de la reserva cambiaron de estado inesperadamente.",
          );
        }
      } else if (reservation.status === "EXPIRED") {
        if (item.ticket_status !== "AVAILABLE") {
          throw createConflictError(
            "No se puede confirmar la reserva vencida porque uno o más números ya fueron reasignados.",
          );
        }
      }
    }

    const now = new Date();
    const ticketIds = lockedItems.map((i) => i.ticket_id);
    const itemIds = lockedItems.map((i) => i.item_id);

    await tx
      .update(payments)
      .set({
        status: "CONFIRMED",
        paymentMethodLabel: input.paymentMethodLabel ?? "Transferencia verificada",
        reviewedBy: actor.userId,
        reviewedAt: now,
        rejectionReason: null,
      })
      .where(eq(payments.id, payment.id));

    await tx
      .update(reservations)
      .set({
        status: "CONFIRMED",
        confirmedAt: now,
      })
      .where(eq(reservations.id, reservation.id));

    await tx
      .update(reservationItems)
      .set({ status: "PAID" })
      .where(inArray(reservationItems.id, itemIds));

    await tx
      .update(tickets)
      .set({
        status: "PAID",
        currentReservationId: reservation.id,
      })
      .where(inArray(tickets.id, ticketIds));

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      clientId: payment.client_id,
      raffleId: payment.raffle_id,
      entityType: "payment",
      entityId: payment.id,
      action: "PAYMENT_CONFIRMED",
      previousState: { paymentStatus: payment.status, reservationStatus: reservation.status },
      newState: { paymentStatus: "CONFIRMED", reservationStatus: "CONFIRMED" },
      metadata: { amountCop: payment.amount_cop, ticketCount: ticketIds.length },
    });

    return {
      paymentId: payment.id,
      reservationId: reservation.id,
      status: "CONFIRMED" as const,
      amountCop: payment.amount_cop,
    };
  });
}

/**
 * Rejects a pending payment and releases reserved numbers back to AVAILABLE.
 */
export async function rejectPayment(
  actor: SuperAdminActor | ClientOperatorActor,
  paymentId: string,
  rawInput: unknown,
  correlationId: string,
) {
  const safePaymentId = uuidSchema.parse(paymentId);
  const input = rejectPaymentInputSchema.parse(rawInput);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const paymentRows = await tx.execute<{
      id: string;
      reservation_id: string;
      raffle_id: string;
      client_id: string;
      amount_cop: number;
      status: PaymentStatus;
    }>(sql`
      SELECT id, reservation_id, raffle_id, client_id, amount_cop, status
      FROM public.payments
      WHERE id = ${safePaymentId}::uuid
      FOR UPDATE
    `);

    const payment = paymentRows[0];
    if (!payment) {
      throw createNotFoundError("El registro de pago no existe.");
    }

    if (actor.role === "CLIENT_OPERATOR" && !actor.clientIds.includes(payment.client_id)) {
      throw createForbiddenError();
    }

    assertPaymentTransition(payment.status, "REJECTED");

    const resRows = await tx.execute<{
      id: string;
      status: ReservationStatus;
    }>(sql`
      SELECT id, status
      FROM public.reservations
      WHERE id = ${payment.reservation_id}::uuid
      FOR UPDATE
    `);

    const reservation = resRows[0];
    if (!reservation) {
      throw createNotFoundError("La reserva asociada al pago no existe.");
    }

    const now = new Date();

    await tx
      .update(payments)
      .set({
        status: "REJECTED",
        reviewedBy: actor.userId,
        reviewedAt: now,
        rejectionReason: input.reason,
      })
      .where(eq(payments.id, payment.id));

    if (reservation.status === "PENDING") {
      const lockedTickets = await tx.execute<{ id: string }>(sql`
        SELECT t.id
        FROM public.reservation_items ri
        JOIN public.tickets t ON t.id = ri.ticket_id
        WHERE ri.reservation_id = ${reservation.id}::uuid
          AND ri.status = 'ACTIVE'
        ORDER BY t.sort_order ASC
        FOR UPDATE OF t
      `);

      const ticketIds = lockedTickets.map((t) => t.id);

      await tx
        .update(reservations)
        .set({
          status: "CANCELLED",
          releasedAt: now,
          releaseReason: `Pago rechazado: ${input.reason}`,
        })
        .where(eq(reservations.id, reservation.id));

      await tx
        .update(reservationItems)
        .set({ status: "RELEASED" })
        .where(
          and(
            eq(reservationItems.reservationId, reservation.id),
            eq(reservationItems.status, "ACTIVE"),
          ),
        );

      if (ticketIds.length > 0) {
        await tx
          .update(tickets)
          .set({ status: "AVAILABLE", currentReservationId: null })
          .where(
            and(
              inArray(tickets.id, ticketIds),
              eq(tickets.currentReservationId, reservation.id),
              eq(tickets.status, "RESERVED"),
            ),
          );
      }
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      clientId: payment.client_id,
      raffleId: payment.raffle_id,
      entityType: "payment",
      entityId: payment.id,
      action: "PAYMENT_REJECTED",
      previousState: { paymentStatus: payment.status, reservationStatus: reservation.status },
      newState: {
        paymentStatus: "REJECTED",
        reservationStatus: reservation.status === "PENDING" ? "CANCELLED" : reservation.status,
      },
      metadata: { reason: input.reason, amountCop: payment.amount_cop },
    });

    return {
      paymentId: payment.id,
      status: "REJECTED" as const,
    };
  });
}

/**
 * Generates a short-lived signed URL for viewing a private payment proof stored in Supabase Storage.
 */
export async function getPaymentProofSignedUrl(
  actor: SuperAdminActor | ClientOperatorActor,
  paymentId: string,
): Promise<string> {
  const safeId = uuidSchema.parse(paymentId);

  const proofPath = await withAuthenticatedRls(actor.userId, async (tx) => {
    const [row] = await tx
      .select({
        proofObjectPath: payments.proofObjectPath,
        clientId: payments.clientId,
      })
      .from(payments)
      .where(eq(payments.id, safeId))
      .limit(1);

    if (!row || !row.proofObjectPath) {
      throw createNotFoundError("Este pago no tiene un comprobante adjunto.");
    }
    if (actor.role === "CLIENT_OPERATOR" && !actor.clientIds.includes(row.clientId)) {
      throw createForbiddenError();
    }

    return row.proofObjectPath;
  });

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.storage
    .from("payment-proofs")
    .createSignedUrl(proofPath, 120);

  if (error || !data?.signedUrl) {
    throw createNotFoundError("No fue posible generar el enlace del comprobante.");
  }

  return data.signedUrl;
}

/**
 * Uploads a private payment proof image for a payment and saves its Storage path in PostgreSQL.
 */
export async function attachPaymentProof(params: {
  actor: SuperAdminActor | ClientOperatorActor;
  paymentId: string;
  fileBuffer: Buffer;
  correlationId: string;
}) {
  const safeId = uuidSchema.parse(params.paymentId);

  const paymentRow = await withAuthenticatedRls(params.actor.userId, async (tx) => {
    const [row] = await tx
      .select({
        id: payments.id,
        raffleId: payments.raffleId,
        clientId: payments.clientId,
      })
      .from(payments)
      .where(eq(payments.id, safeId))
      .limit(1);

    if (!row) {
      throw createNotFoundError("El registro de pago no existe.");
    }
    if (params.actor.role === "CLIENT_OPERATOR" && !params.actor.clientIds.includes(row.clientId)) {
      throw createForbiddenError();
    }
    return row;
  });

  const asset = await uploadRaffleMediaAsset({
    actor: params.actor,
    raffleId: paymentRow.raffleId,
    assetKind: "PAYMENT_PROOF",
    fileBuffer: params.fileBuffer,
    correlationId: params.correlationId,
  });

  if (!asset) {
    throw new Error("Failed persisting payment proof asset.");
  }

  return withAuthenticatedRls(params.actor.userId, async (tx) => {
    const [updated] = await tx
      .update(payments)
      .set({ proofObjectPath: asset.objectPath })
      .where(eq(payments.id, safeId))
      .returning();

    await recordAuditInTx(tx, {
      correlationId: params.correlationId,
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      clientId: paymentRow.clientId,
      raffleId: paymentRow.raffleId,
      entityType: "payment",
      entityId: safeId,
      action: "PAYMENT_PROOF_ATTACHED",
      newState: { proofObjectPath: asset.objectPath },
    });

    return updated;
  });
}
