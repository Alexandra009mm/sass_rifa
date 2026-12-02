import { RaffleEditor } from "@/components/admin/raffle-editor";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { getRaffleDetailForActor } from "@/modules/raffles/raffle.service";

export const dynamic = "force-dynamic";

export default async function AdminRaffleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireSuperAdmin();
  const { id } = await params;
  const detail = await getRaffleDetailForActor(actor, id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuración de rifa"
        title={detail.raffle.title}
        description="Administra reglas comerciales, ciclo de vida y enlace público."
      />
      <RaffleEditor
        raffle={{
          ...detail.raffle,
          drawAt: detail.raffle.drawAt.toISOString(),
        }}
        clientName={detail.clientName}
      />
    </div>
  );
}
