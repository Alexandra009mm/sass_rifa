import { CreateRaffleForm } from "@/components/admin/create-raffle-form";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { listClients } from "@/modules/clients/client.service";

export const dynamic = "force-dynamic";

export default async function NewAdminRafflePage() {
  const actor = await requireSuperAdmin();
  const { items } = await listClients(actor, { status: "ACTIVE", page: 1, pageSize: 100 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuración inicial"
        title="Crear nueva rifa"
        description="Define los parámetros comerciales, el formato numérico y la información legal inicial."
      />
      <CreateRaffleForm activeClients={items.map((c) => ({ id: c.id, name: c.name }))} />
    </div>
  );
}
