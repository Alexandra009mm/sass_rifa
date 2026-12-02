import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  attachPaymentProof,
  getPaymentProofSignedUrl,
  listRafflePayments,
} from "@/modules/payments/payment.service";
import { generatePromotionalAsset } from "@/modules/promotions/promotion.service";
import { createRaffle, transitionRaffleStatus } from "@/modules/raffles/raffle.service";
import { createPublicReservation } from "@/modules/reservations/reservation.service";
import { uploadRaffleMediaAsset } from "@/modules/themes/storage-upload.service";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
} from "@/modules/themes/theme.schema";
import { publishRaffleTheme, saveRaffleThemeDraft } from "@/modules/themes/theme.service";
import { setupTwoTenantFixture, type TwoTenantTestFixture } from "./test-db-fixture";

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

describe("Theme Versioning, Storage Validation, Payment Proofs & Real Promo PNG Generation", () => {
  let fx: TwoTenantTestFixture;
  let raffleId: string;
  let raffleSlug: string;

  beforeAll(async () => {
    fx = await setupTwoTenantFixture("promo");
    raffleSlug = `rifa-promo-${Date.now()}`;

    const raffle = await createRaffle(
      fx.adminActor,
      {
        clientId: fx.clientNorthId,
        slug: raffleSlug,
        title: "Rifa Diseño y Promoción",
        prizeName: "Bono Viaje Cartagena",
        ticketPriceCop: 30000,
        totalTickets: 100,
        numberDigits: 2,
        numberStart: 0,
        lotteryName: "Lotería del Valle",
        drawAt: new Date(Date.now() + 86400_000 * 10),
        paymentInstructions: "Transferencia Bancolombia o Nequi.",
        legalTerms: "Aplica para mayores de edad.",
        legalAuthorizationRef: "AUT-PROMO-01",
        contactInfo: "3001112233",
      },
      randomUUID(),
    );
    raffleId = raffle.id;
  });

  afterAll(async () => {
    if (fx) {
      await fx.cleanup();
    }
  });

  it("validates real image uploads, saves draft themes independently, and publishes versions", async () => {
    // Reject spoofed SVG disguised upload
    await expect(
      uploadRaffleMediaAsset({
        actor: fx.adminActor,
        raffleId,
        assetKind: "COVER",
        fileBuffer: Buffer.from("<svg><script>alert(1)</script></svg>"),
        correlationId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });

    // Upload genuine PNG cover image
    const coverAsset = await uploadRaffleMediaAsset({
      actor: fx.adminActor,
      raffleId,
      assetKind: "COVER",
      fileBuffer: TINY_PNG,
      correlationId: randomUUID(),
    });
    expect(coverAsset?.bucket).toBe("raffle-assets");

    const customTheme = {
      ...DEFAULT_RAFFLE_THEME_CONFIG,
      templateKey: "bold-showcase" as const,
      colors: {
        ...DEFAULT_RAFFLE_THEME_CONFIG.colors,
        background: "#EFE8D8",
        accent: "#2C4A3E",
      },
      assets: {
        ...DEFAULT_RAFFLE_THEME_CONFIG.assets,
        coverAssetPath: coverAsset!.objectPath,
      },
    };

    const customPromo = {
      ...DEFAULT_RAFFLE_PROMO_CONFIG,
      organizerDisplayName: "Eventos Norte",
      assets: {
        ...DEFAULT_RAFFLE_PROMO_CONFIG.assets,
        heroAssetPath: coverAsset!.objectPath,
      },
    };

    const draft = await saveRaffleThemeDraft(
      fx.adminActor,
      raffleId,
      { config: customTheme, promoConfig: customPromo },
      randomUUID(),
    );
    expect(draft?.status).toBe("DRAFT");

    const published = await publishRaffleTheme(fx.adminActor, raffleId, randomUUID());
    expect(published?.status).toBe("PUBLISHED");

    await transitionRaffleStatus(fx.adminActor, raffleId, "PUBLISHED", randomUUID());
  });

  it("generates real 1080x1080 and 1080x1920 promotional PNGs and deduplicates identical requests", async () => {
    const firstSquare = await generatePromotionalAsset(
      fx.opNorthActor,
      raffleId,
      { format: "SQUARE_1080" },
      randomUUID(),
    );
    expect(firstSquare.reused).toBe(false);
    expect(firstSquare.signedUrl).toBeTruthy();

    // Verify signed URL downloads a real PNG binary
    const downloadedRes = await fetch(firstSquare.signedUrl!);
    expect(downloadedRes.ok).toBe(true);
    const bytes = Buffer.from(await downloadedRes.arrayBuffer());
    expect(bytes.subarray(0, 4).toString("hex")).toBe("89504e47");

    // Second call with identical config/version/format reuses existing Storage object
    const secondSquare = await generatePromotionalAsset(
      fx.opNorthActor,
      raffleId,
      { format: "SQUARE_1080" },
      randomUUID(),
    );
    expect(secondSquare.reused).toBe(true);
    expect(secondSquare.asset?.id).toBe(firstSquare.asset?.id);

    const story = await generatePromotionalAsset(
      fx.opNorthActor,
      raffleId,
      { format: "STORY_1080_1920" },
      randomUUID(),
    );
    expect(story.reused).toBe(false);
    expect(story.signedUrl).toBeTruthy();
  });

  it("protects private payment proofs with tenant authorization and signed URLs", async () => {
    const res = await createPublicReservation({
      slug: raffleSlug,
      rawBody: {
        ticketNumbers: ["18"],
        buyerName: "Elena Pardo",
        buyerPhone: "3128889900",
        privacyAccepted: true,
      },
      idempotencyKey: randomUUID(),
      clientIp: "10.0.5.1",
      correlationId: randomUUID(),
    });

    const paymentsList = await listRafflePayments(fx.opNorthActor, raffleId, {
      page: 1,
      pageSize: 10,
    });
    const payment = paymentsList.items.find((p) => p.reservationId === res.reservationId);
    expect(payment).toBeDefined();

    await attachPaymentProof({
      actor: fx.opNorthActor,
      paymentId: payment!.id,
      fileBuffer: TINY_PNG,
      correlationId: randomUUID(),
    });

    const signedUrl = await getPaymentProofSignedUrl(fx.opNorthActor, payment!.id);
    expect(signedUrl).toContain("token=");

    // Cross-tenant operator must NOT obtain signed URL for North's payment proof
    await expect(getPaymentProofSignedUrl(fx.opSouthActor, payment!.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
