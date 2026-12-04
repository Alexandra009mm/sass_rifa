import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  confirmPayment,
  listRafflePayments,
  rejectPayment,
} from "@/modules/payments/payment.service";
import {
  createRaffle,
  transitionRaffleStatus,
  updateRaffle,
} from "@/modules/raffles/raffle.service";
import { getOperatorRaffleSummary } from "@/modules/reporting/reporting.service";
import {
  createPublicReservation,
  releaseReservation,
} from "@/modules/reservations/reservation.service";
import { setupTwoTenantFixture, type TwoTenantTestFixture } from "./test-db-fixture";

describe("PostgreSQL Concurrency, Idempotency & Financial Integrity", () => {
  let fx: TwoTenantTestFixture;
  let raffleId: string;
  let raffleSlug: string;

  beforeAll(async () => {
    fx = await setupTwoTenantFixture("conc");
    raffleSlug = `rifa-conc-${Date.now()}`;

    const created = await createRaffle(
      fx.adminActor,
      {
        clientId: fx.clientNorthId,
        slug: raffleSlug,
        title: "Gran Rifa Concurrencia",
        prizeName: "Motocicleta 0km",
        prizeDescription: "Premio real de prueba",
        ticketPriceCop: 15000,
        totalTickets: 100,
        numberDigits: 2,
        numberStart: 0,
        maxTicketsPerReservation: 10,
        reservationTtlMinutes: 30,
        lotteryName: "Lotería de Bogotá",
        drawAt: new Date(Date.now() + 86400_000 * 7),
        paymentInstructions: "Transferir a Nequi 3000000000 indicando referencia.",
        legalTerms: "Solo mayores de 18 años en Colombia.",
        legalAuthorizationRef: "AUT-TEST-2026",
        contactInfo: "WhatsApp 3000000000",
      },
      randomUUID(),
    );

    raffleId = created.id;
    await transitionRaffleStatus(fx.adminActor, raffleId, "PUBLISHED", randomUUID());
  });

  afterAll(async () => {
    if (fx) {
      await fx.cleanup();
    }
  });

  it("accepts strictly one reservation among 8 parallel attempts for the same ticket", async () => {
    const attempts = Array.from({ length: 8 }, (_, idx) =>
      createPublicReservation({
        slug: raffleSlug,
        rawBody: {
          ticketNumbers: ["07"],
          buyerName: `Comprador ${idx}`,
          buyerPhone: `300111220${idx}`,
          privacyAccepted: true,
        },
        idempotencyKey: randomUUID(),
        clientIp: `10.0.0.${idx + 1}`,
        correlationId: randomUUID(),
      }),
    );

    const results = await Promise.allSettled(attempts);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(7);
  });

  it("handles overlapping multi-ticket concurrent reservations without deadlocks", async () => {
    const first = createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["10", "11", "12"],
        buyerName: "Ana Pérez",
        buyerPhone: "3012223344",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.1.1",
      correlationId: randomUUID(),
    });

    const second = createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["12", "11", "13"],
        buyerName: "Carlos Gómez",
        buyerPhone: "3023334455",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.1.2",
      correlationId: randomUUID(),
    });

    const outcomes = await Promise.allSettled([first, second]);
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === "rejected")).toHaveLength(1);
  });

  it("replays identical idempotency key without duplicating and rejects mismatched payloads", async () => {
    const idemKey = randomUUID();
    const first = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["20", "21"],
        buyerName: "Laura Díaz",
        buyerPhone: "3105556677",
        privacyAccepted: true,
      },
      idempotencyKey: idemKey,
      clientIp: "10.0.2.1",
      correlationId: randomUUID(),
    });

    expect(first.isReplay).toBe(false);
    expect(first.totalAmountCop).toBe(30000);

    const replay = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["21", "20"],
        buyerName: "Laura Díaz",
        buyerPhone: "3105556677",
        privacyAccepted: true,
      },
      idempotencyKey: idemKey,
      clientIp: "10.0.2.1",
      correlationId: randomUUID(),
    });

    expect(replay.isReplay).toBe(true);
    expect(replay.reservationId).toBe(first.reservationId);

    await expect(
      createPublicReservation({
        slug: raffleSlug,
        rawBody: {
          ticketNumbers: ["22"],
          buyerName: "Laura Díaz",
          buyerPhone: "3105556677",
          privacyAccepted: true,
        },
        idempotencyKey: idemKey,
        clientIp: "10.0.2.1",
        correlationId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
  });

  it("prevents double payment confirmation and preserves historical price on price update (RN-09, RN-16, RN-17)", async () => {
    const receipt = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["30"],
        buyerName: "Mario Ruiz",
        buyerPhone: "3157778899",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.3.1",
      correlationId: randomUUID(),
    });

    const paymentsList = await listRafflePayments(fx.opNorthActor, raffleId, {
      status: "PENDING",
      page: 1,
      pageSize: 50,
    });
    const targetPayment = paymentsList.items.find((p) => p.reservationId === receipt.reservationId);
    expect(targetPayment).toBeDefined();

    // Parallel confirmation attempts: strictly one must succeed.
    const [p1, p2] = await Promise.allSettled([
      confirmPayment(fx.opNorthActor, targetPayment!.id, {}, randomUUID()),
      confirmPayment(fx.opNorthActor, targetPayment!.id, {}, randomUUID()),
    ]);
    expect([p1, p2].filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect([p1, p2].filter((r) => r.status === "rejected")).toHaveLength(1);

    // RN-17: Paid reservation cannot be released.
    await expect(
      releaseReservation(fx.opNorthActor, receipt.reservationId, "Intento inválido", randomUUID()),
    ).rejects.toMatchObject({ statusCode: 409 });

    // RN-16: Changing raffle price must not modify historical confirmed payment/reservation.
    await updateRaffle(fx.adminActor, raffleId, { ticketPriceCop: 25000 }, randomUUID());
    const afterUpdatePayments = await listRafflePayments(fx.opNorthActor, raffleId, {
      status: "CONFIRMED",
      page: 1,
      pageSize: 50,
    });
    const confirmedRow = afterUpdatePayments.items.find((p) => p.id === targetPayment!.id);
    expect(confirmedRow?.amountCop).toBe(15000);
  });

  it("serializes payment confirmation against reservation release without deadlocks", async () => {
    const receipt = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["50"],
        buyerName: "Comprador Concurrente",
        buyerPhone: "3178889900",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.3.2",
      correlationId: randomUUID(),
    });

    const paymentsList = await listRafflePayments(fx.opNorthActor, raffleId, {
      status: "PENDING",
      page: 1,
      pageSize: 100,
    });
    const targetPayment = paymentsList.items.find((p) => p.reservationId === receipt.reservationId);
    expect(targetPayment).toBeDefined();

    const outcomes = await Promise.allSettled([
      confirmPayment(fx.opNorthActor, targetPayment!.id, {}, randomUUID()),
      releaseReservation(
        fx.opNorthActor,
        receipt.reservationId,
        "Prueba de concurrencia",
        randomUUID(),
      ),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const failures = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      status: "rejected",
      reason: { statusCode: 409 },
    });
  });

  it("blocks confirming an expired reservation when its ticket was already reassigned (RN-21)", async () => {
    const expiredReceipt = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["40"],
        buyerName: "Comprador Vencido",
        buyerPhone: "3161112233",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.4.1",
      correlationId: randomUUID(),
    });

    // Force reservation expiration in the past using server DB clock.
    await fx.adminSql`
      UPDATE public.reservations
      SET expires_at = timezone('utc', now()) - interval '10 minutes'
      WHERE id = ${expiredReceipt.reservationId}::uuid
    `;

    // New buyer reserves number "40" (triggers lazy TTL expiration and reassigns ticket "40").
    const secondReceipt = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["40"],
        buyerName: "Comprador Nuevo",
        buyerPhone: "3169998877",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.4.2",
      correlationId: randomUUID(),
    });
    expect(secondReceipt.ticketNumbers).toEqual(["40"]);

    const paymentsList = await listRafflePayments(fx.opNorthActor, raffleId, {
      page: 1,
      pageSize: 100,
    });
    const stalePayment = paymentsList.items.find(
      (p) => p.reservationId === expiredReceipt.reservationId,
    );
    expect(stalePayment).toBeDefined();

    // Confirming stale payment must fail because ticket "40" is already reassigned.
    await expect(
      confirmPayment(fx.opNorthActor, stalePayment!.id, {}, randomUUID()),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Rejecting or releasing second reservation frees ticket cleanly while preserving history.
    const secondPayment = paymentsList.items.find(
      (p) => p.reservationId === secondReceipt.reservationId,
    );
    await rejectPayment(
      fx.opNorthActor,
      secondPayment!.id,
      { reason: "Sin soporte" },
      randomUUID(),
    );

    const summary = await getOperatorRaffleSummary(fx.opNorthActor, raffleId);
    expect(summary.collectedAmountCop).toBeGreaterThanOrEqual(15000);
  });
});
