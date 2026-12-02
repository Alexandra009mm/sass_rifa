import Link from "next/link";
import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { getAdminOverviewMetrics } from "@/modules/reporting/reporting.service";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const actor = await requireSuperAdmin();
  const metrics = await getAdminOverviewMetrics(actor);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resumen global"
        title="Panel de administración"
        description="Control centralizado de clientes, rifas, diseño visual y trazabilidad operativa."
        actions={
          <>
            <Link
              href="/admin/clients"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-border-strong bg-brand-surface px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-sage-soft/50"
            >
              Gestionar clientes
            </Link>
            <Link
              href="/admin/raffles/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nueva rifa
            </Link>
          </>
        }
      />

      <section
        aria-label="Indicadores principales"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <StatCard label="Clientes activos" value={metrics.activeClients} emphasis />
        <StatCard label="Rifas activas" value={metrics.activeRaffles} />
        <StatCard label="Rifas finalizadas" value={metrics.finishedRaffles} />
        <StatCard label="Reservas totales" value={metrics.totalReservations} />
        <StatCard
          label="Recaudo confirmado"
          value={formatCop(metrics.confirmedRevenueCop)}
          hint="Suma de pagos confirmados"
        />
      </section>

      <section className="rounded-2xl border border-brand-border bg-brand-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand-forest" aria-hidden="true" />
            <h2 className="text-base font-bold text-brand-ink">Actividad reciente</h2>
          </div>
          <Link
            href="/admin/audit"
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-forest hover:underline"
          >
            Ver auditoría completa
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {metrics.recentAudit.length === 0 ? (
          <p className="py-6 text-sm text-brand-muted">
            Aún no hay eventos registrados en la bitácora de auditoría.
          </p>
        ) : (
          <ul className="divide-y divide-brand-border">
            {metrics.recentAudit.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-mono rounded-md bg-brand-cream px-2 py-0.5 text-xs font-semibold text-brand-ink">
                    {entry.action}
                  </span>{" "}
                  <span className="text-xs text-brand-muted">
                    {entry.entityType} · {entry.actorRole}
                  </span>
                </div>
                <span className="text-xs text-brand-muted">
                  {formatBogotaDateTime(entry.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
