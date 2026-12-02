import { createConflictError } from "@/shared/errors/app-error";

export type RaffleStatus = "DRAFT" | "PUBLISHED" | "PAUSED" | "FINISHED" | "ARCHIVED";
export type TicketStatus = "AVAILABLE" | "RESERVED" | "PAID";
export type ReservationStatus = "PENDING" | "CONFIRMED" | "EXPIRED" | "CANCELLED";
export type PaymentStatus = "PENDING" | "CONFIRMED" | "REJECTED";

const RAFFLE_TRANSITIONS: Record<RaffleStatus, readonly RaffleStatus[]> = {
  DRAFT: ["PUBLISHED"],
  PUBLISHED: ["PAUSED", "FINISHED"],
  PAUSED: ["PUBLISHED", "FINISHED", "ARCHIVED"],
  FINISHED: ["ARCHIVED"],
  ARCHIVED: [],
};

const TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  AVAILABLE: ["RESERVED"],
  RESERVED: ["AVAILABLE", "PAID"],
  // RN-17: Paid numbers cannot be released through normal operational flows.
  PAID: [],
};

const RESERVATION_TRANSITIONS: Record<ReservationStatus, readonly ReservationStatus[]> = {
  PENDING: ["CONFIRMED", "EXPIRED", "CANCELLED"],
  // RN-21: Expired reservations may only transition to CONFIRMED if none of their tickets were reassigned.
  EXPIRED: ["CONFIRMED"],
  CONFIRMED: [],
  CANCELLED: [],
};

const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PENDING: ["CONFIRMED", "REJECTED"],
  // RN-09 & financial integrity: confirmed/rejected payments are terminal in normal operations.
  CONFIRMED: [],
  REJECTED: [],
};

function assertTransition<T extends string>(
  map: Record<T, readonly T[]>,
  from: T,
  to: T,
  entityLabel: string,
): void {
  if (!map[from].includes(to)) {
    throw createConflictError(
      `Transición de estado no permitida para ${entityLabel}: ${from} -> ${to}.`,
      "INVALID_STATE_TRANSITION",
    );
  }
}

export function assertRaffleTransition(from: RaffleStatus, to: RaffleStatus): void {
  assertTransition(RAFFLE_TRANSITIONS, from, to, "la rifa");
}

export function assertTicketTransition(from: TicketStatus, to: TicketStatus): void {
  assertTransition(TICKET_TRANSITIONS, from, to, "el número");
}

export function assertReservationTransition(from: ReservationStatus, to: ReservationStatus): void {
  assertTransition(RESERVATION_TRANSITIONS, from, to, "la reserva");
}

export function assertPaymentTransition(from: PaymentStatus, to: PaymentStatus): void {
  assertTransition(PAYMENT_TRANSITIONS, from, to, "el pago");
}

export const RAFFLE_STATUS_LABELS: Record<RaffleStatus, string> = {
  DRAFT: "Borrador",
  PUBLISHED: "Publicada",
  PAUSED: "Pausada",
  FINISHED: "Finalizada",
  ARCHIVED: "Archivada",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  AVAILABLE: "Disponible",
  RESERVED: "Reservado",
  PAID: "Pagado",
};

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmada",
  EXPIRED: "Vencida",
  CANCELLED: "Cancelada",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Pendiente",
  CONFIRMED: "Confirmado",
  REJECTED: "Rechazado",
};
