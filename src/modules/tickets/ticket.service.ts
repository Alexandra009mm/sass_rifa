import { and, asc, eq, gte, ilike, lte, sql } from "drizzle-orm";
import {
  withAnonRls,
  withAuthenticatedRls,
  withServerExecutor,
} from "@/infrastructure/database/client";
import { raffles, tickets } from "@/infrastructure/database/schema";
import { createNotFoundError, createValidationError } from "@/shared/errors/app-error";
import { slugSchema, uuidSchema } from "@/shared/validation/common";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";

export interface PublicTicketView {
  id: string;
  ticketNumber: string;
  sortOrder: number;
  status: "AVAILABLE" | "RESERVED" | "PAID";
}

export interface TicketGridSummary {
  total: number;
  available: number;
  reserved: number;
  paid: number;
}

/**
 * Generates deterministic ticket records for a newly created or draft raffle.
 */
export function buildTicketBatch(
  raffleId: string,
  clientId: string,
  totalTickets: number,
  numberDigits: number,
  numberStart: number,
) {
  const maxAllowedValue = Math.pow(10, numberDigits) - 1;
  if (numberStart + totalTickets - 1 > maxAllowedValue) {
    throw createValidationError(
      `El rango de ${totalTickets} números iniciando en ${numberStart} excede el límite de ${numberDigits} dígitos.`,
    );
  }

  return Array.from({ length: totalTickets }, (_, index) => ({
    raffleId,
    clientId,
    ticketNumber: String(numberStart + index).padStart(numberDigits, "0"),
    sortOrder: index,
    status: "AVAILABLE" as const,
  }));
}

/**
 * Lazily expires overdue PENDING reservations for a raffle using server clock before reading availability.
 */
export async function syncExpiredReservationsForRaffle(raffleId: string): Promise<number> {
  const safeId = uuidSchema.parse(raffleId);
  return withServerExecutor(async (tx) => {
    const rows = await tx.execute<{ expired: number }>(
      sql`SELECT private.expire_overdue_reservations(${safeId}::uuid) AS expired`,
    );
    return Number(rows[0]?.expired ?? 0);
  });
}

/**
 * Fetches paginated public ticket availability without exposing PII or reservation IDs.
 */
export async function getPublicRaffleTickets(
  slug: string,
  options: {
    page: number;
    pageSize: number;
    search?: string;
    status?: "AVAILABLE" | "RESERVED" | "PAID";
  },
): Promise<{
  raffleId: string;
  items: PublicTicketView[];
  total: number;
  summary: TicketGridSummary;
}> {
  const safeSlug = slugSchema.parse(slug);

  const raffleRow = await withAnonRls(async (tx) => {
    const [row] = await tx
      .select({ id: raffles.id })
      .from(raffles)
      .where(eq(raffles.slug, safeSlug))
      .limit(1);
    return row ?? null;
  });

  if (!raffleRow) {
    throw createNotFoundError("La rifa consultada no se encuentra disponible.");
  }

  // Ensure stale PENDING reservations are reflected cleanly as AVAILABLE when reading availability.
  await syncExpiredReservationsForRaffle(raffleRow.id);

  return withAnonRls(async (tx) => {
    const conditions = [eq(tickets.raffleId, raffleRow.id)];
    if (options.status) {
      conditions.push(eq(tickets.status, options.status));
    }
    if (options.search?.trim()) {
      conditions.push(ilike(tickets.ticketNumber, `%${options.search.trim()}%`));
    }

    const whereClause = and(...conditions);
    const offset = (options.page - 1) * options.pageSize;

    const [summaryRow] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        available: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'AVAILABLE')::int`,
        reserved: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'RESERVED')::int`,
        paid: sql<number>`count(*) FILTER (WHERE ${tickets.status} = 'PAID')::int`,
      })
      .from(tickets)
      .where(eq(tickets.raffleId, raffleRow.id));

    const [filteredCountRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(tickets)
      .where(whereClause);

    const items = await tx
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
        sortOrder: tickets.sortOrder,
        status: tickets.status,
      })
      .from(tickets)
      .where(whereClause)
      .orderBy(asc(tickets.sortOrder))
      .limit(options.pageSize)
      .offset(offset);

    return {
      raffleId: raffleRow.id,
      items,
      total: filteredCountRow?.total ?? 0,
      summary: {
        total: summaryRow?.total ?? 0,
        available: summaryRow?.available ?? 0,
        reserved: summaryRow?.reserved ?? 0,
        paid: summaryRow?.paid ?? 0,
      },
    };
  });
}

/**
 * Fetches tickets for authenticated operator/admin views within a sortOrder slice.
 */
export async function getProtectedRaffleTicketsRange(
  actor: SuperAdminActor | ClientOperatorActor,
  raffleId: string,
  fromSortOrder: number,
  toSortOrder: number,
) {
  const safeId = uuidSchema.parse(raffleId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    return tx
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
        sortOrder: tickets.sortOrder,
        status: tickets.status,
        currentReservationId: tickets.currentReservationId,
      })
      .from(tickets)
      .where(
        and(
          eq(tickets.raffleId, safeId),
          gte(tickets.sortOrder, fromSortOrder),
          lte(tickets.sortOrder, toSortOrder),
        ),
      )
      .orderBy(asc(tickets.sortOrder));
  });
}
