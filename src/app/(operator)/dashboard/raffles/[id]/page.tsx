import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { CopyLinkButton } from "@/components/operator/copy-link-button";
import { RaffleSubnav } from "@/components/operator/raffle-subnav";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { getOperatorRaffleSummary } from "@/modules/reporting/reporting.service";
import { formatCop } from "@/shared/validation/colombia";

export const dynamic = "force-dynamic";

export default async function OperatorRaffleSummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireClientOperator();
  const { id } = await params;
  const summary = await getOperatorRaffleSummary(actor, id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resumen de rifa"
        title={summary.title}
        description={`Premio: ${summary.prizeName} · Boleta: ${formatCop(summary.ticketPriceCop)}`}
        actions={
          <>
            <CopyLinkButton slug={summary.slug} />
            <Link
              href={`/r/${summary.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-4 py-2 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Abrir enlace público
            </Link>
          </>
        }
      />

      <RaffleSubnav raffleId={summary.raffleId} />

      <section
        aria-label="Indicadores de la rifa"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <StatCard label="Total de números" value={summary.totalTickets} />
        <StatCard label="Números disponibles" value={summary.availableTickets} />
        <StatCard label="Números reservados" value={summary.reservedTickets} />
        <StatCard label="Números pagados" value={summary.paidTickets} emphasis />
        <StatCard
          label="Dinero recaudado"
          value={formatCop(summary.collectedAmountCop)}
          hint="Pagos confirmados"
          emphasis
        />
        <StatCard
          label="Dinero pendiente"
          value={formatCop(summary.pendingAmountCop)}
          hint="Reservas activas por confirmar"
        />
      </section>

      <section className="rounded-2xl border border-brand-border bg-brand-surface p-5">
        <div className="flex items-center justify-between text-sm font-bold text-brand-ink">
          <span>Progreso de ventas pagadas</span>
          <span className="tabular-nums">{summary.salesProgressPercent}%</span>
        </div>
        <div
          className="mt-3 h-3 w-full overflow-hidden rounded-full bg-brand-cream"
          role="progressbar"
          aria-valuenow={summary.salesProgressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Porcentaje de boletas pagadas"
        >
          <div
            className="h-full rounded-full bg-brand-forest transition-all"
            style={{ width: `${summary.salesProgressPercent}%` }}
          />
        </div>
      </section>
    </div>
  );
}
