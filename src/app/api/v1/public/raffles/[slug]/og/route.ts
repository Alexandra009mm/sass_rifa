import { ImageResponse } from "next/og";
import { renderOgCardElement } from "@/modules/promotions/promo-template";
import { getPublicRaffleBySlug } from "@/modules/raffles/raffle.service";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    const raffle = await getPublicRaffleBySlug(slug);

    return new ImageResponse(
      renderOgCardElement({
        title: raffle.title,
        prizeName: raffle.prizeName,
        formattedPrice: formatCop(raffle.ticketPriceCop),
        lotteryName: raffle.lotteryName,
        formattedDrawAt: formatBogotaDateTime(raffle.drawAt),
        slug: raffle.slug,
        badgeText: raffle.theme.copy.heroBadgeText,
        colors: raffle.theme.colors,
      }),
      { width: 1200, height: 630 },
    );
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
