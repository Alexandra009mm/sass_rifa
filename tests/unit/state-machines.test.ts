import { describe, expect, it } from "vitest";
import {
  assertPaymentTransition,
  assertRaffleTransition,
  assertReservationTransition,
  assertTicketTransition,
  PAYMENT_STATUS_LABELS,
  RAFFLE_STATUS_LABELS,
  RESERVATION_STATUS_LABELS,
  TICKET_STATUS_LABELS,
} from "@/shared/domain/state-machines";

describe("Centralized domain state machines", () => {
  it("allows valid raffle lifecycle transitions and blocks invalid ones", () => {
    expect(() => assertRaffleTransition("DRAFT", "PUBLISHED")).not.toThrow();
    expect(() => assertRaffleTransition("PUBLISHED", "PAUSED")).not.toThrow();
    expect(() => assertRaffleTransition("PAUSED", "PUBLISHED")).not.toThrow();
    expect(() => assertRaffleTransition("FINISHED", "ARCHIVED")).not.toThrow();

    expect(() => assertRaffleTransition("DRAFT", "FINISHED")).toThrow();
    expect(() => assertRaffleTransition("ARCHIVED", "PUBLISHED")).toThrow();
    expect(() => assertRaffleTransition("FINISHED", "PUBLISHED")).toThrow();
  });

  it("enforces ticket immutability once PAID (RN-17)", () => {
    expect(() => assertTicketTransition("AVAILABLE", "RESERVED")).not.toThrow();
    expect(() => assertTicketTransition("RESERVED", "PAID")).not.toThrow();
    expect(() => assertTicketTransition("RESERVED", "AVAILABLE")).not.toThrow();

    expect(() => assertTicketTransition("PAID", "AVAILABLE")).toThrow();
    expect(() => assertTicketTransition("AVAILABLE", "PAID")).toThrow();
  });

  it("enforces reservation and payment transition rules", () => {
    expect(() => assertReservationTransition("PENDING", "CONFIRMED")).not.toThrow();
    expect(() => assertReservationTransition("PENDING", "EXPIRED")).not.toThrow();
    expect(() => assertReservationTransition("EXPIRED", "CONFIRMED")).not.toThrow();
    expect(() => assertReservationTransition("CANCELLED", "CONFIRMED")).toThrow();
    expect(() => assertReservationTransition("CONFIRMED", "CANCELLED")).toThrow();

    expect(() => assertPaymentTransition("PENDING", "CONFIRMED")).not.toThrow();
    expect(() => assertPaymentTransition("PENDING", "REJECTED")).not.toThrow();
    expect(() => assertPaymentTransition("CONFIRMED", "REJECTED")).toThrow();
    expect(() => assertPaymentTransition("REJECTED", "CONFIRMED")).toThrow();
  });

  it("provides Spanish UI labels for every domain state", () => {
    expect(Object.keys(RAFFLE_STATUS_LABELS)).toHaveLength(5);
    expect(Object.keys(TICKET_STATUS_LABELS)).toHaveLength(3);
    expect(Object.keys(RESERVATION_STATUS_LABELS)).toHaveLength(4);
    expect(Object.keys(PAYMENT_STATUS_LABELS)).toHaveLength(3);
  });
});
