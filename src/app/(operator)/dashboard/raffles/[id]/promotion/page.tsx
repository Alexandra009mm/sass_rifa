import { PromoGenerator } from "@/components/operator/promo-generator";
import { RaffleSubnav } from "@/components/operator/raffle-subnav";
import { PageHeader } from "@/components/ui/page-header";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listPromotionalAssets } from "@/modules/promotions/promotion.service";
import { getRaffleDetailForActor } from "@/modules/raffles/raffle.service";

export const dynamic = "force-dynamic";

export default async function OperatorRafflePromotionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireClientOperator();
  const { id } = await params;

  const [detail, promoAssets] = await Promise.all([
    getRaffleDetailForActor(actor, id),
    listPromotionalAssets(actor, id),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Promoción"
        title={detail.raffle.title}
        description="Genera y descarga piezas promocionales oficiales con el enlace y código QR de tu rifa."
      />
      <RaffleSubnav raffleId={detail.raffle.id} />
      <PromoGenerator
        raffleId={detail.raffle.id}
        slug={detail.raffle.slug}
        initialAssets={promoAssets.map((a) => ({
          id: a.id,
          format: a.format,
          themeVersion: a.themeVersion,
          createdAt: a.createdAt.toISOString(),
          signedUrl: a.signedUrl,
        }))}
      />
    </div>
  );
}
