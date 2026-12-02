import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RafflePublicRenderer } from "@/components/templates/raffle-public-renderer";
import { getPublicRaffleBySlug } from "@/modules/raffles/raffle.service";
import { getPublicRaffleTickets } from "@/modules/tickets/ticket.service";
import { getPublicEnv } from "@/shared/config/env";
import { formatBogotaDate, formatCop } from "@/shared/validation/colombia";

export const dynamic = "force-dynamic";

interface PublicRafflePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PublicRafflePageProps): Promise<Metadata> {
  const { slug } = await params;

  try {
    const raffle = await getPublicRaffleBySlug(slug);
    const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
    const baseUrl = NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
    const title = `${raffle.title} | ${raffle.prizeName}`;
    const description = `Participa por ${raffle.prizeName}. Boleta a ${formatCop(raffle.ticketPriceCop)}. Juega con ${raffle.lotteryName} el ${formatBogotaDate(raffle.drawAt)}.`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: "website",
        url: `${baseUrl}/r/${raffle.slug}`,
        images: [
          {
            url: `${baseUrl}/api/v1/public/raffles/${raffle.slug}/og`,
            width: 1200,
            height: 630,
            alt: raffle.title,
          },
        ],
      },
    };
  } catch {
    return {
      title: "Rifa no disponible",
    };
  }
}

export default async function PublicRafflePage({ params }: PublicRafflePageProps) {
  const { slug } = await params;

  let raffle: Awaited<ReturnType<typeof getPublicRaffleBySlug>>;
  let ticketData: Awaited<ReturnType<typeof getPublicRaffleTickets>>;

  try {
    [raffle, ticketData] = await Promise.all([
      getPublicRaffleBySlug(slug),
      getPublicRaffleTickets(slug, { page: 1, pageSize: 100 }),
    ]);
  } catch {
    notFound();
  }

  return (
    <main>
      <RafflePublicRenderer
        raffle={raffle}
        initialTickets={ticketData.items}
        initialSummary={ticketData.summary}
      />
    </main>
  );
}
