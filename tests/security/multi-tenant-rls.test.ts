import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { updateClient } from "@/modules/clients/client.service";
import { confirmPayment, listRafflePayments } from "@/modules/payments/payment.service";
import { createRaffle, transitionRaffleStatus } from "@/modules/raffles/raffle.service";
import {
  createPublicReservation,
  listRaffleReservations,
} from "@/modules/reservations/reservation.service";
import { withAnonRls, withAuthenticatedRls } from "@/infrastructure/database/client";
import { buyers, payments, raffles, reservations } from "@/infrastructure/database/schema";
import { setupTwoTenantFixture, type TwoTenantTestFixture } from "../integration/test-db-fixture";

describe("Multi-tenant isolation, RLS policies, and privilege boundaries", () => {
  let fx: TwoTenantTestFixture;
  let northRaffleId: string;
  let southRaffleId: string;
  let southReservationId: string;
  let southPaymentId: string;

  beforeAll(async () => {
    fx = await setupTwoTenantFixture("sec");

    const northRaffle = await createRaffle(
      fx.adminActor,
      {
        clientId: fx.clientNorthId,
        slug: `north-sec-${Date.now()}`,
        title: "Rifa Privada Norte",
        prizeName: "Premio Norte",
        ticketPriceCop: 10000,
        totalTickets: 100,
        numberDigits: 2,
        numberStart: 0,
        lotteryName: "Lotería Norte",
        drawAt: new Date(Date.now() + 86400_000 * 5),
        paymentInstructions: "Instrucciones de pago Norte.",
        legalTerms: "Términos Norte +18.",
        legalAuthorizationRef: "AUT-N-1",
        contactInfo: "3001112233",
      },
      randomUUID(),
    );
    northRaffleId = northRaffle.id;
    await transitionRaffleStatus(fx.adminActor, northRaffleId, "PUBLISHED", randomUUID());

    const southSlug = `south-sec-${Date.now()}`;
    const southRaffle = await createRaffle(
      fx.adminActor,
      {
        clientId: fx.clientSouthId,
        slug: southSlug,
        title: "Rifa Privada Sur",
        prizeName: "Premio Sur",
        ticketPriceCop: 20000,
        totalTickets: 100,
        numberDigits: 2,
        numberStart: 0,
        lotteryName: "Lotería Sur",
        drawAt: new Date(Date.now() + 86400_000 * 5),
        paymentInstructions: "Instrucciones de pago Sur.",
        legalTerms: "Términos Sur +18.",
        legalAuthorizationRef: "AUT-S-1",
        contactInfo: "3004445566",
      },
      randomUUID(),
    );
    southRaffleId = southRaffle.id;
    await transitionRaffleStatus(fx.adminActor, southRaffleId, "PUBLISHED", randomUUID());

    const southRes = await createPublicReservation({
      slug: southSlug,
      rawBody: {
        ticketNumbers: ["05"],
        buyerName: "Comprador Secreto Sur",
        buyerPhone: "3109991122",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.9.1",
      correlationId: randomUUID(),
    });
    southReservationId = southRes.reservationId;

    const southPayments = await listRafflePayments(fx.opSouthActor, southRaffleId, {
      page: 1,
      pageSize: 10,
    });
    southPaymentId = southPayments.items[0]!.id;
  });

  afterAll(async () => {
    if (fx) {
      await fx.cleanup();
    }
  });

  it("blocks cross-tenant queries and mutations between North and South operators", async () => {
    await expect(
      listRaffleReservations(fx.opNorthActor, southRaffleId, { page: 1, pageSize: 10 }),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      confirmPayment(fx.opNorthActor, southPaymentId, {}, randomUUID()),
    ).rejects.toMatchObject({ statusCode: 404 });

    const northVisiblePayments = await withAuthenticatedRls(fx.opNorthActor.userId, async (tx) => {
      return tx.select().from(payments);
    });
    expect(northVisiblePayments.some((p) => p.id === southPaymentId)).toBe(false);

    const northVisibleReservations = await withAuthenticatedRls(
      fx.opNorthActor.userId,
      async (tx) => tx.select().from(reservations),
    );
    expect(northVisibleReservations.some((r) => r.id === southReservationId)).toBe(false);
  });

  it("enforces Supabase Data API RLS against direct anon and cross-tenant JWT calls", async () => {
    const anonClient = createClient(fx.supabaseUrl, fx.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error: buyersErr } = await anonClient.from("buyers").select("*");
    expect(buyersErr).not.toBeNull();

    // Public self-signup must stay disabled (RN-01 / invite-only provisioning).
    const { error: signUpError } = await anonClient.auth.signUp({
      email: `unauthorized-${Date.now()}@sortia.local`,
      password: "AttemptSignup2026!",
    });
    expect(signUpError).not.toBeNull();

    const northClient = createClient(fx.supabaseUrl, fx.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: signInError } = await northClient.auth.signInWithPassword(fx.opNorthCredentials);
    expect(signInError).toBeNull();

    const { data: leakedBuyers } = await northClient
      .from("buyers")
      .select("id")
      .eq("client_id", fx.clientSouthId);
    expect(leakedBuyers ?? []).toHaveLength(0);

    // Operator cannot modify raffle price directly through Supabase PostgREST.
    const { data: priceTamper } = await northClient
      .from("raffles")
      .update({ ticket_price_cop: 1000 })
      .eq("id", northRaffleId)
      .select("id");
    expect(priceTamper ?? []).toHaveLength(0);
  });

  it("forbids anon role from reading buyers/reservations/payments via Drizzle withAnonRls", async () => {
    await expect(withAnonRls(async (tx) => tx.select().from(buyers))).rejects.toThrow();
    await expect(withAnonRls(async (tx) => tx.select().from(reservations))).rejects.toThrow();
    await expect(
      withAnonRls(async (tx) => tx.select({ createdBy: raffles.createdBy }).from(raffles)),
    ).rejects.toThrow();
    await expect(
      withAnonRls(async (tx) =>
        tx.select({ id: raffles.id, slug: raffles.slug, status: raffles.status }).from(raffles),
      ),
    ).resolves.toBeDefined();
  });

  it("immediately cuts off access when a client tenant is deactivated (RN-24)", async () => {
    await updateClient(fx.adminActor, fx.clientNorthId, { status: "INACTIVE" }, randomUUID());

    const rowsAfterDisable = await withAuthenticatedRls(fx.opNorthActor.userId, async (tx) => {
      return tx.select().from(raffles);
    });
    expect(rowsAfterDisable).toHaveLength(0);

    // Reactivate client cleanly for teardown/verification.
    await updateClient(fx.adminActor, fx.clientNorthId, { status: "ACTIVE" }, randomUUID());
  });
});
