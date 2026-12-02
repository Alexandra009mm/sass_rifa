"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Palette, Search, Settings, Ticket } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { RaffleStatusBadge } from "@/components/ui/status-badge";
import type { RaffleStatus } from "@/shared/domain/state-machines";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

export interface AdminRaffleItem {
  id: string;
  clientId: string;
  clientName: string;
  slug: string;
  title: string;
  prizeName: string;
  ticketPriceCop: number;
  totalTickets: number;
  lotteryName: string;
  drawAt: Date | string;
  status: RaffleStatus;
  publishedThemeVersion: number | null;
  paidCount: number;
  reservedCount: number;
}

export function RafflesList({ initialRaffles }: { initialRaffles: AdminRaffleItem[] }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RaffleStatus>("ALL");

  const filtered = initialRaffles.filter((r) => {
    const matchesStatus = statusFilter === "ALL" || r.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.title.toLowerCase().includes(q) ||
      r.slug.toLowerCase().includes(q) ||
      r.clientName.toLowerCase().includes(q) ||
      r.prizeName.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-brand-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por rifa, premio, slug o cliente..."
            aria-label="Buscar rifas"
            className="min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface pr-3 pl-10 text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "ALL" | RaffleStatus)}
          aria-label="Filtrar rifas por estado"
          className="min-h-11 rounded-xl border border-brand-border-strong bg-brand-surface px-3 text-sm font-medium"
        >
          <option value="ALL">Todos los estados</option>
          <option value="DRAFT">Borrador</option>
          <option value="PUBLISHED">Publicadas</option>
          <option value="PAUSED">Pausadas</option>
          <option value="FINISHED">Finalizadas</option>
          <option value="ARCHIVED">Archivadas</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No hay rifas para mostrar"
          description="Crea una nueva rifa o ajusta los filtros de búsqueda."
          action={
            <Link
              href="/admin/raffles/new"
              className="inline-flex min-h-11 items-center rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream"
            >
              Crear nueva rifa
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {filtered.map((raffle) => (
              <article
                key={raffle.id}
                className="space-y-3 rounded-2xl border border-brand-border bg-brand-surface p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-brand-ink">{raffle.title}</h3>
                    <p className="truncate text-xs text-brand-forest">{raffle.clientName}</p>
                    <p className="font-mono truncate text-xs text-brand-muted">/r/{raffle.slug}</p>
                  </div>
                  <RaffleStatusBadge status={raffle.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-brand-muted">
                  <span>Boleta: {formatCop(raffle.ticketPriceCop)}</span>
                  <span className="tabular-nums">
                    Pagadas: {raffle.paidCount}/{raffle.totalTickets}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/admin/raffles/${raffle.id}`}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold"
                  >
                    Configurar
                  </Link>
                  <Link
                    href={`/admin/raffles/${raffle.id}/design`}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold"
                  >
                    Estudio de diseño
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-brand-border bg-brand-surface md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-brand-border bg-brand-cream/70 text-xs uppercase text-brand-forest">
                <tr>
                  <th className="px-4 py-3">Rifa</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Ventas</th>
                  <th className="px-4 py-3">Sorteo</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {filtered.map((raffle) => (
                  <tr key={raffle.id} className="hover:bg-brand-cream/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-ink">{raffle.title}</p>
                      <p className="font-mono text-xs text-brand-muted">/r/{raffle.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-ink">{raffle.clientName}</td>
                    <td className="tabular-nums px-4 py-3 font-medium">
                      {formatCop(raffle.ticketPriceCop)}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-xs">
                      {raffle.paidCount} pag · {raffle.reservedCount} res / {raffle.totalTickets}
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-muted">
                      {formatBogotaDateTime(raffle.drawAt)}
                    </td>
                    <td className="px-4 py-3">
                      <RaffleStatusBadge status={raffle.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/admin/raffles/${raffle.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                        >
                          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                          Configurar
                        </Link>
                        <Link
                          href={`/admin/raffles/${raffle.id}/design`}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                        >
                          <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                          Diseño
                        </Link>
                        {raffle.status === "PUBLISHED" || raffle.status === "PAUSED" ? (
                          <Link
                            href={`/r/${raffle.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            Ver
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
