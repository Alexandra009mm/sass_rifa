import { and, desc, eq, sql } from "drizzle-orm";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import {
  auditLogs,
  clients,
  payments,
  raffles,
  reservations,
  tickets,
} from "@/infrastructure/database/schema";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";
import { syncExpiredReservationsForRaffle } from "@/modules/tickets/ticket.service";
import { createNotFoundError } from "@/shared/errors/app-error";
import { uuidSchema } from "@/shared/validation/common";

export interface AdminOverviewMetrics {
  activeClients: number;
  activeRaffles: number;
  finishedRaffles: number;
  totalReservations: number;
  confirmedRevenueCop: number;
  recentAudit: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    actorRole: string;
    createdAt: Date;
  }>;
}

export async function getAdminOverviewMetrics(
  actor: SuperAdminActor,
): Promise<AdminOverviewMetrics> {
  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [clientCounts] = await tx
      .select({
        activeClients: sql<number>`count(*) FILTER (WHERE ${clients.status} = 'ACTIVE')::int`,
      })
      .from(clients);

    const [raffleCounts] = await tx
      .select({
        activeRaffles: sql<number>`count(*) FILTER (WHERE ${raffles.status} IN ('PUBLISHED', 'PAUSED'))::int`,
        finishedRaffles: sql<number>`count(*) FILTER (WHERE ${raffles.status} = 'FINISHED')::int`,
      })
      .from(raffles);

    const [resCounts] = await tx
      .select({
        totalReservations: sql<number>`count(*)::int`,
      })
      .from(reservations);

    const [revenueRow] = await tx
      .select({
        confirmedRevenueCop: sql<number>`COALESCE(sum(${payments.amountCop}) FILTER (WHERE ${payments.status} = 'CONFIRMED'), 0)::bigint`,
      })
      .from(payments);

    const recentAudit = await tx
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        actorRole: auditLogs.actorRole,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(12);

    return {
      activeClients: clientCounts?.activeClients ?? 0,
      activeRaffles: raffleCounts?.activeRaffles ?? 0,
      finishedRaffles: raffleCounts?.finishedRaffles ?? 0,
      totalReservations: resCounts?.totalReservations ?? 0,
      confirmedRevenueCop: Number(revenueRow?.confirmedRevenueCop ?? 0),
      recentAudit,
    };
  });
}

export interface RaffleOperationalSummary {
  raffleId: string;
  title: string;
  slug: string;
  prizeName: string;
  status: string;
  ticketPriceCop: number;
  totalTickets: number;
  availableTickets: number;
  reservedTickets: number;
  paidTickets: number;
  collectedAmountCop: number;
  pendingAmountCop: number;
  salesProgressPercent: number;
}

/**
 * Computes financial and inventory metrics strictly from authoritative PostgreSQL records.
 */
export async function getOperatorRaffleSummary(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
): Promise<RaffleOperationalSummary> {
  const safeRaffleId = uuidSchema.parse(raffleId);
  await syncExpiredReservationsForRaffle(safeRaffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [raffle] = await tx
      .select({
        id: raffles.id,
        title: raffles.title,
        slug: raffles.slug,
        prizeName: raffles.prizeName,
        status: raffles.status,
        ticketPriceCop: raffles.ticketPriceCop,
        totalTickets: raffles.totalTickets,
      })
      .from(raffles)
      .where(eq(raffles.id, safeRaffleId))
      .limit(1);

    if (!raffle) {
      throw createNotFoundError("La rifa solicitada no existe o no tienes acceso.");
    }

    const [ticketAgg] = await tx
      .select({
        availableTickets: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'AVAILABLE')::int`,
        reservedTickets: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'RESERVED')::int`,
        paidTickets: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'PAID')::int`,
      })
      .from(tickets)
      .where(eq(tickets.raffleId, safeRaffleId));

    const [paymentAgg] = await tx
      .select({
        collectedAmountCop: sql<number>`COALESCE(sum(${payments.amountCop}) FILTER (WHERE ${payments.status} = 'CONFIRMED'), 0)::bigint`,
      })
      .from(payments)
      .where(eq(payments.raffleId, safeRaffleId));

    const [pendingAgg] = await tx
      .select({
        pendingAmountCop: sql<number>`COALESCE(sum(${reservations.totalAmountCop}) FILTER (WHERE ${reservations.status} = 'PENDING'), 0)::bigint`,
      })
      .from(reservations)
      .where(eq(reservations.raffleId, safeRaffleId));

    const paidTickets = ticketAgg?.paidTickets ?? 0;
    const totalTickets = raffle.totalTickets;
    const progress = totalTickets > 0 ? Math.round((paidTickets / totalTickets) * 100) : 0;

    return {
      raffleId: raffle.id,
      title: raffle.title,
      slug: raffle.slug,
      prizeName: raffle.prizeName,
      status: raffle.status,
      ticketPriceCop: raffle.ticketPriceCop,
      totalTickets,
      availableTickets: ticketAgg?.availableTickets ?? 0,
      reservedTickets: ticketAgg?.reservedTickets ?? 0,
      paidTickets,
      collectedAmountCop: Number(paymentAgg?.collectedAmountCop ?? 0),
      pendingAmountCop: Number(pendingAgg?.pendingAmountCop ?? 0),
      salesProgressPercent: progress,
    };
  });
}

export async function listAuditLogsForAdmin(
  actor: SuperAdminActor,
  options: { page: number; pageSize: number; action?: string; clientId?: string },
) {
  return withAuthenticatedRls(actor.userId, async (tx) => {
    const conditions = [];
    if (options.action?.trim()) {
      conditions.push(eq(auditLogs.action, options.action.trim()));
    }
    if (options.clientId?.trim()) {
      conditions.push(eq(auditLogs.clientId, uuidSchema.parse(options.clientId.trim())));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (options.page - 1) * options.pageSize;

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(auditLogs)
      .where(whereClause);

    const items = await tx
      .select()
      .from(auditLogs)
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(options.pageSize)
      .offset(offset);

    return {
      items,
      total: countRow?.total ?? 0,
    };
  });
}
