import Link from "next/link";
import { ArrowRight, ExternalLink, Ticket } from "lucide-react";
import { CopyLinkButton } from "@/components/operator/copy-link-button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { RaffleStatusBadge } from "@/components/ui/status-badge";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listOperatorRaffles } from "@/modules/raffles/raffle.service";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

export const dynamic = "force-dynamic";

export default async function OperatorDashboardPage() {
  const actor = await requireClientOperator();
  const raffles = await listOperatorRaffles(actor);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inicio"
        title="Tus rifas asignadas"
        description="Consulta tus ventas, gestiona reservas y confirma pagos de forma sencilla."
      />

      {raffles.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="Aún no tienes rifas asignadas"
          description="Cuando el administrador configure y asigne una rifa a tu cuenta, aparecerá aquí."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {raffles.map((raffle) => (
            <article
              key={raffle.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-brand-border bg-brand-surface p-5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold text-brand-ink">{raffle.title}</h2>
                    <p className="text-sm font-medium text-brand-forest">{raffle.prizeName}</p>
                  </div>
                  <RaffleStatusBadge status={raffle.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-brand-cream p-3 text-center text-xs">
                  <div>
                    <p className="text-brand-muted">Disponibles</p>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-[#27471f]">
                      {raffle.availableCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-brand-muted">Reservados</p>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-[#684600]">
                      {raffle.reservedCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-brand-muted">Pagados</p>
                    <p className="tabular-nums mt-0.5 text-base font-bold text-[#1c4466]">
                      {raffle.paidCount}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-brand-muted">
                  Boleta:{" "}
                  <strong className="text-brand-ink">{formatCop(raffle.ticketPriceCop)}</strong> ·
                  Sorteo: {formatBogotaDateTime(raffle.drawAt)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  href={`/dashboard/raffles/${raffle.id}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-ink px-4 py-2 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
                >
                  Gestionar rifa
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <CopyLinkButton slug={raffle.slug} />
                {raffle.status === "PUBLISHED" || raffle.status === "PAUSED" ? (
                  <Link
                    href={`/r/${raffle.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Abrir página pública de ${raffle.title}`}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border border-brand-border-strong px-3.5 py-2 text-xs font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Ver
                  </Link>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
