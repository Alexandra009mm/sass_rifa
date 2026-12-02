import { RaffleSubnav } from "@/components/operator/raffle-subnav";
import { ReservationsManager } from "@/components/operator/reservations-manager";
import { PageHeader } from "@/components/ui/page-header";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { getRaffleDetailForActor } from "@/modules/raffles/raffle.service";
import { listRaffleReservations } from "@/modules/reservations/reservation.service";

export const dynamic = "force-dynamic";

export default async function OperatorRaffleReservationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireClientOperator();
  const { id } = await params;

  const [detail, result] = await Promise.all([
    getRaffleDetailForActor(actor, id),
    listRaffleReservations(actor, id, { page: 1, pageSize: 100 }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reservas"
        title={detail.raffle.title}
        description="Consulta compradores, filtra por número o estado y gestiona reservas."
      />
      <RaffleSubnav raffleId={detail.raffle.id} />
      <ReservationsManager raffleId={detail.raffle.id} initialReservations={result.items} />
    </div>
  );
}
