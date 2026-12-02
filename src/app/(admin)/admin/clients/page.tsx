import { PageHeader } from "@/components/ui/page-header";
import { ClientsManager } from "@/components/admin/clients-manager";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { listClients } from "@/modules/clients/client.service";

export const dynamic = "force-dynamic";

export default async function AdminClientsPage() {
  const actor = await requireSuperAdmin();
  const { items } = await listClients(actor, { page: 1, pageSize: 100 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Multi-tenancy"
        title="Clientes y operadores"
        description="Crea clientes independientes, activa o suspende su acceso e invita operadores."
      />
      <ClientsManager initialClients={items} />
    </div>
  );
}
