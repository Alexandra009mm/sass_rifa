import { PaymentsManager } from "@/components/operator/payments-manager";
import { RaffleSubnav } from "@/components/operator/raffle-subnav";
import { PageHeader } from "@/components/ui/page-header";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listRafflePayments } from "@/modules/payments/payment.service";
import { getRaffleDetailForActor } from "@/modules/raffles/raffle.service";

export const dynamic = "force-dynamic";

export default async function OperatorRafflePaymentsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireClientOperator();
  const { id } = await params;

  const [detail, result] = await Promise.all([
    getRaffleDetailForActor(actor, id),
    listRafflePayments(actor, id, { page: 1, pageSize: 100 }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pagos"
        title={detail.raffle.title}
        description="Verifica soportes de pago y confirma o rechaza transferencias."
      />
      <RaffleSubnav raffleId={detail.raffle.id} />
      <PaymentsManager raffleId={detail.raffle.id} initialPayments={result.items} />
    </div>
  );
}
