import { describe, expect, it } from "vitest";
import { renderOgCardElement, renderPromoImageElement } from "@/modules/promotions/promo-template";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
} from "@/modules/themes/theme.schema";

describe("Promotional & Open Graph template elements", () => {
  it("renders square and story promo elements cleanly with long strings", () => {
    const longHeadline = "Gran Rifa Benéfica de Fin de Año con Premio Especial Extra Largo 2026";
    const square = renderPromoImageElement({
      width: 1080,
      height: 1080,
      isSquare: true,
      headline: longHeadline,
      prizeName: "Camioneta Híbrida 0 km Modelo 2027",
      formattedPrice: "$50.000",
      lotteryName: "Lotería de Bogotá",
      formattedDrawAt: "24 dic 2026, 8:00 p. m.",
      publicUrl: "https://sortia.example.com/r/gran-rifa-navidad",
      organizerName: "Eventos Colombia",
      promoConfig: DEFAULT_RAFFLE_PROMO_CONFIG,
      heroDataUrl: null,
      logoDataUrl: null,
      qrDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    });

    const story = renderPromoImageElement({
      width: 1080,
      height: 1920,
      isSquare: false,
      headline: longHeadline,
      prizeName: "Camioneta Híbrida 0 km Modelo 2027",
      formattedPrice: "$50.000",
      lotteryName: "Lotería de Bogotá",
      formattedDrawAt: "24 dic 2026, 8:00 p. m.",
      publicUrl: "https://sortia.example.com/r/gran-rifa-navidad",
      organizerName: "Eventos Colombia",
      promoConfig: DEFAULT_RAFFLE_PROMO_CONFIG,
      heroDataUrl: null,
      logoDataUrl: null,
      qrDataUrl: null,
    });

    expect(square.props.style.width).toBe("1080px");
    expect(square.props.style.height).toBe("1080px");
    expect(story.props.style.height).toBe("1920px");
  });

  it("renders Open Graph 1200x630 element with raffle theme tokens", () => {
    const og = renderOgCardElement({
      title: "Rifa de Prueba",
      prizeName: "Premio Mayor",
      formattedPrice: "$20.000",
      lotteryName: "Lotería de Medellín",
      formattedDrawAt: "31 dic 2026, 8:00 p. m.",
      slug: "rifa-prueba",
      badgeText: DEFAULT_RAFFLE_THEME_CONFIG.copy.heroBadgeText,
      colors: DEFAULT_RAFFLE_THEME_CONFIG.colors,
    });

    expect(og.props.style.width).toBe("1200px");
    expect(og.props.style.height).toBe("630px");
  });
});
