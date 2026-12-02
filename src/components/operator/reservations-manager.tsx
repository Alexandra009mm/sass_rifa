"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Search, Unlock, Users, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PaymentStatusBadge, ReservationStatusBadge } from "@/components/ui/status-badge";
import type { OperatorReservationRow } from "@/modules/reservations/reservation.service";
import type { ReservationStatus } from "@/shared/domain/state-machines";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

interface ReservationsManagerProps {
  raffleId: string;
  initialReservations: OperatorReservationRow[];
}

export function ReservationsManager({ raffleId, initialReservations }: ReservationsManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<OperatorReservationRow[]>(initialReservations);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ReservationStatus>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const [pendingAction, setPendingAction] = useState<
    | { type: "confirm"; row: OperatorReservationRow }
    | { type: "reject"; row: OperatorReservationRow }
    | { type: "release"; row: OperatorReservationRow }
    | null
  >(null);
  const [rejectReason, setRejectReason] = useState("Comprobante no recibido");
  const [executing, setExecuting] = useState(false);

  async function reload(
    nextSearch = search,
    nextStatus = statusFilter,
    nextFrom = dateFrom,
    nextTo = dateTo,
  ) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", pageSize: "100" });
      if (nextSearch.trim()) params.set("search", nextSearch.trim());
      if (nextStatus !== "ALL") params.set("status", nextStatus);
      if (nextFrom) params.set("dateFrom", `${nextFrom}T00:00:00-05:00`);
      if (nextTo) params.set("dateTo", `${nextTo}T23:59:59-05:00`);

      const res = await fetch(`/api/v1/raffles/${raffleId}/reservations?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as { data: { items: OperatorReservationRow[] } };
        setItems(json.data.items);
      }
    } finally {
      setLoading(false);
    }
  }

  async function executePendingAction() {
    if (!pendingAction) {
      return;
    }
    setExecuting(true);
    setFeedback(null);

    try {
      let res: Response;
      if (pendingAction.type === "confirm") {
        res = await fetch(`/api/v1/payments/${pendingAction.row.paymentId}/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
      } else if (pendingAction.type === "reject") {
        res = await fetch(`/api/v1/payments/${pendingAction.row.paymentId}/reject`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: rejectReason.trim() || "Pago rechazado" }),
        });
      } else {
        res = await fetch(`/api/v1/reservations/${pendingAction.row.id}/release`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Liberación operativa desde reservas" }),
        });
      }

      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo ejecutar la operación.",
        });
        setPendingAction(null);
        return;
      }

      setFeedback({
        type: "success",
        text:
          pendingAction.type === "confirm"
            ? "Pago confirmado y números marcados como pagados."
            : pendingAction.type === "reject"
              ? "Pago rechazado y números liberados."
              : "Reserva liberada correctamente.",
      });
      setPendingAction(null);
      await reload();
      router.refresh();
    } finally {
      setExecuting(false);
    }
  }

  return (
    <div className="space-y-5">
      {feedback ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-[#27471f]/30 bg-[#e4efda] text-[#27471f]"
              : "border-[#8c1d18]/30 bg-[#fbe4e2] text-[#8c1d18]"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="grid gap-3 rounded-2xl border border-brand-border bg-brand-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-brand-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              void reload(e.target.value, statusFilter, dateFrom, dateTo);
            }}
            placeholder="Buscar número, comprador, teléfono o código..."
            aria-label="Buscar reservas"
            className="min-h-11 w-full rounded-xl border border-brand-border-strong bg-white pr-3 pl-10 text-sm"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            const next = e.target.value as "ALL" | ReservationStatus;
            setStatusFilter(next);
            void reload(search, next, dateFrom, dateTo);
          }}
          aria-label="Filtrar por estado de reserva"
          className="min-h-11 rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
        >
          <option value="ALL">Todos los estados</option>
          <option value="PENDING">Pendientes</option>
          <option value="CONFIRMED">Confirmadas</option>
          <option value="EXPIRED">Vencidas</option>
          <option value="CANCELLED">Canceladas</option>
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            void reload(search, statusFilter, e.target.value, dateTo);
          }}
          aria-label="Desde fecha"
          className="min-h-11 rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            void reload(search, statusFilter, dateFrom, e.target.value);
          }}
          aria-label="Hasta fecha"
          className="min-h-11 rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
        />
      </div>

      {loading ? <p className="text-xs text-brand-muted">Actualizando reservas...</p> : null}

      {items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No hay reservas registradas"
          description="Cuando los compradores seleccionen números desde el enlace público aparecerán aquí."
        />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {items.map((row) => (
              <article
                key={row.id}
                className="space-y-3 rounded-2xl border border-brand-border bg-brand-surface p-4 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-brand-ink">{row.buyerName}</p>
                    <p className="text-xs text-brand-muted">{row.buyerPhone}</p>
                    <p className="font-mono text-xs text-brand-forest">{row.referenceCode}</p>
                  </div>
                  <ReservationStatusBadge status={row.status} />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {row.ticketNumbers.map((num) => (
                    <span
                      key={num}
                      className="font-mono rounded-lg bg-brand-cream px-2 py-0.5 text-xs font-bold"
                    >
                      {num}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-brand-muted">
                  <strong className="tabular-nums text-sm text-brand-ink">
                    {formatCop(row.totalAmountCop)}
                  </strong>
                  <span>{formatBogotaDateTime(row.createdAt)}</span>
                </div>

                {row.paymentStatus ? (
                  <div className="flex items-center gap-2 text-xs">
                    <span>Pago:</span>
                    <PaymentStatusBadge status={row.paymentStatus} />
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2 pt-1">
                  {row.paymentId && row.paymentStatus === "PENDING" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ type: "confirm", row })}
                        className="inline-flex min-h-10 items-center gap-1 rounded-full bg-brand-ink px-3.5 py-1.5 text-xs font-semibold text-brand-cream"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Confirmar pago
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ type: "reject", row })}
                        className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#8c1d18]/40 bg-[#fbe4e2] px-3.5 py-1.5 text-xs font-semibold text-[#8c1d18]"
                      >
                        <X className="h-3.5 w-3.5" />
                        Rechazar
                      </button>
                    </>
                  ) : null}
                  {row.status === "PENDING" ? (
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: "release", row })}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full border border-brand-border-strong px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Liberar
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-brand-border bg-brand-surface md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-brand-border bg-brand-cream/70 text-xs uppercase text-brand-forest">
                <tr>
                  <th className="px-4 py-3">Comprador</th>
                  <th className="px-4 py-3">Números</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Reserva</th>
                  <th className="px-4 py-3">Pago</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {items.map((row) => (
                  <tr key={row.id} className="hover:bg-brand-cream/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-ink">{row.buyerName}</p>
                      <p className="text-xs text-brand-muted">
                        {row.buyerPhone} · <span className="font-mono">{row.referenceCode}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex max-w-[200px] flex-wrap gap-1">
                        {row.ticketNumbers.map((num) => (
                          <span
                            key={num}
                            className="font-mono rounded bg-brand-cream px-1.5 py-0.5 text-xs font-bold"
                          >
                            {num}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="tabular-nums px-4 py-3 font-semibold">
                      {formatCop(row.totalAmountCop)}
                    </td>
                    <td className="px-4 py-3">
                      <ReservationStatusBadge status={row.status} />
                    </td>
                    <td className="px-4 py-3">
                      {row.paymentStatus ? <PaymentStatusBadge status={row.paymentStatus} /> : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-muted">
                      {formatBogotaDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {row.paymentId && row.paymentStatus === "PENDING" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: "confirm", row })}
                              className="inline-flex items-center gap-1 rounded-full bg-brand-ink px-3 py-1 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: "reject", row })}
                              className="inline-flex items-center gap-1 rounded-full border border-[#8c1d18]/40 bg-[#fbe4e2] px-3 py-1 text-xs font-semibold text-[#8c1d18]"
                            >
                              <X className="h-3.5 w-3.5" />
                              Rechazar
                            </button>
                          </>
                        ) : null}
                        {row.status === "PENDING" ? (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ type: "release", row })}
                            className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                          >
                            <Unlock className="h-3.5 w-3.5" />
                            Liberar
                          </button>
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

      {pendingAction?.type === "reject" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/45 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-brand-border-strong bg-brand-cream p-6">
            <h2 className="text-base font-bold text-brand-ink">¿Rechazar pago de esta reserva?</h2>
            <p className="text-sm text-brand-muted">
              Los números {pendingAction.row.ticketNumbers.join(", ")} volverán a quedar
              disponibles.
            </p>
            <div>
              <label htmlFor="rej-reason" className="block text-xs font-semibold">
                Motivo del rechazo
              </label>
              <input
                id="rej-reason"
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="min-h-10 rounded-full border border-brand-border-strong bg-white px-4 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executing}
                onClick={() => void executePendingAction()}
                className="min-h-10 rounded-full bg-[#8c1d18] px-4 text-xs font-semibold text-white"
              >
                Sí, rechazar pago
              </button>
            </div>
          </div>
        </div>
      ) : (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={
            pendingAction?.type === "confirm"
              ? "¿Confirmar pago recibido?"
              : "¿Liberar esta reserva?"
          }
          description={
            pendingAction?.type === "confirm"
              ? `Se registrará el pago de ${formatCop(pendingAction.row.totalAmountCop)} para ${pendingAction.row.buyerName} y los números quedarán pagados.`
              : `Se liberarán los números (${pendingAction?.row.ticketNumbers.join(", ")}) conservando el historial.`
          }
          confirmLabel={
            pendingAction?.type === "confirm" ? "Sí, confirmar pago" : "Sí, liberar reserva"
          }
          destructive={pendingAction?.type === "release"}
          loading={executing}
          onConfirm={executePendingAction}
          onCancel={() => setPendingAction(null)}
        />
      )}
    </div>
  );
}
