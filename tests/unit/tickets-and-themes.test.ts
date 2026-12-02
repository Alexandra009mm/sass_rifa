import { describe, expect, it } from "vitest";
import { buildTicketBatch } from "@/modules/tickets/ticket.service";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
  rafflePromoConfigSchema,
  raffleThemeConfigSchema,
} from "@/modules/themes/theme.schema";

describe("Ticket batch generation and theme Zod validation", () => {
  it("generates zero-padded tickets cleanly from 0 or 1", () => {
    const batch100 = buildTicketBatch(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      100,
      2,
      0,
    );
    expect(batch100).toHaveLength(100);
    expect(batch100[0]?.ticketNumber).toBe("00");
    expect(batch100[99]?.ticketNumber).toBe("99");

    const batchFromOne = buildTicketBatch(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      100,
      3,
      1,
    );
    expect(batchFromOne[0]?.ticketNumber).toBe("001");
    expect(batchFromOne[99]?.ticketNumber).toBe("100");
  });

  it("rejects ticket counts that overflow configured digit width", () => {
    expect(() =>
      buildTicketBatch(
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        101,
        2,
        0,
      ),
    ).toThrow();
  });

  it("rejects arbitrary colors, scripts, or unsafe storage paths in raffle themes", () => {
    expect(raffleThemeConfigSchema.safeParse(DEFAULT_RAFFLE_THEME_CONFIG).success).toBe(true);
    expect(rafflePromoConfigSchema.safeParse(DEFAULT_RAFFLE_PROMO_CONFIG).success).toBe(true);

    const maliciousColor = raffleThemeConfigSchema.safeParse({
      ...DEFAULT_RAFFLE_THEME_CONFIG,
      colors: {
        ...DEFAULT_RAFFLE_THEME_CONFIG.colors,
        background: "red; background-image: url(https://evil.test/x)",
      },
    });
    expect(maliciousColor.success).toBe(false);

    const maliciousAssetPath = raffleThemeConfigSchema.safeParse({
      ...DEFAULT_RAFFLE_THEME_CONFIG,
      assets: {
        ...DEFAULT_RAFFLE_THEME_CONFIG.assets,
        coverAssetPath: "../../etc/passwd",
      },
    });
    expect(maliciousAssetPath.success).toBe(false);
  });
});
