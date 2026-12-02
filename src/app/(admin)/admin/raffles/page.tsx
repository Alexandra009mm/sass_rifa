import Link from "next/link";
import { Plus } from "lucide-react";
import { RafflesList } from "@/components/admin/raffles-list";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { listAdminRaffles } from "@/modules/raffles/raffle.service";

export const dynamic = "force-dynamic";

export default async function AdminRafflesPage() {
  const actor = await requireSuperAdmin();
  const { items } = await listAdminRaffles(actor, { page: 1, pageSize: 100 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Catálogo de sorteos"
        title="Rifas administradas"
        description="Crea rifas por cliente, define sus reglas comerciales y personaliza su diseño."
        actions={
          <Link
            href="/admin/raffles/new"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Crear rifa
          </Link>
        }
      />
      <RafflesList initialRaffles={items} />
    </div>
  );
}
