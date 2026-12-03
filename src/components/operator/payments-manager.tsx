"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Check, Eye, Upload, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PaymentStatusBadge, ReservationStatusBadge } from "@/components/ui/status-badge";
import type { OperatorPaymentRow } from "@/modules/payments/payment.service";
import type { PaymentStatus } from "@/shared/domain/state-machines";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

interface PaymentsManagerProps {
  raffleId: string;
  initialPayments: OperatorPaymentRow[];
}

export function PaymentsManager({ raffleId, initialPayments }: PaymentsManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<OperatorPaymentRow[]>(initialPayments);
  const [statusFilter, setStatusFilter] = useState<"ALL" | PaymentStatus>("ALL");
  const [confirmTarget, setConfirmTarget] = useState<OperatorPaymentRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<OperatorPaymentRow | null>(null);
  const [rejectReason, setRejectReason] = useState("Transferencia no verificada");
  const [executing, setExecuting] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  async function reload(nextStatus = statusFilter) {
    const params = new URLSearchParams({ page: "1", pageSize: "100" });
    if (nextStatus !== "ALL") {
      params.set("status", nextStatus);
    }
    const res = await fetch(`/api/v1/raffles/${raffleId}/payments?${params.toString()}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const json = (await res.json()) as { data: { items: OperatorPaymentRow[] } };
      setItems(json.data.items);
    }
  }

  async function handleConfirm() {
    if (!confirmTarget) return;
    setExecuting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/payments/${confirmTarget.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo confirmar el pago.",
        });
        setConfirmTarget(null);
        return;
      }
      setConfirmTarget(null);
      setFeedback({ type: "success", text: "Pago confirmado correctamente." });
      await reload();
      router.refresh();
    } finally {
      setExecuting(false);
    }
  }

  async function handleReject() {
    if (!rejectTarget) return;
    setExecuting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/payments/${rejectTarget.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() || "Pago rechazado" }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error?.message ?? "No se pudo rechazar el pago." });
        setRejectTarget(null);
        return;
      }
      setRejectTarget(null);
      setFeedback({ type: "success", text: "Pago rechazado y boletas liberadas." });
      await reload();
      router.refresh();
    } finally {
      setExecuting(false);
    }
  }

  async function handleUploadProof(paymentId: string, event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setFeedback({
        type: "error",
        text: "El comprobante no debe superar los 4 MB.",
      });
      event.target.value = "";
      return;
    }
    setUploadingId(paymentId);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/v1/payments/${paymentId}/proof`, {
        method: "POST",
        body: fd,
      });
      const rawText = await res.text();
      let parsedMessage: string | undefined;
      try {
        const json = JSON.parse(rawText) as { error?: { message?: string } };
        parsedMessage = json.error?.message;
      } catch {
        parsedMessage = undefined;
      }
      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            res.status === 413
              ? "El comprobante supera el tamaño máximo permitido (4 MB)."
              : (parsedMessage ?? "No se pudo adjuntar el comprobante."),
        });
        return;
      }
      setFeedback({ type: "success", text: "Comprobante guardado en bóveda privada." });
      await reload();
    } finally {
      setUploadingId(null);
      event.target.value = "";
    }
  }

  async function handleViewProof(paymentId: string) {
    const res = await fetch(`/api/v1/payments/${paymentId}/proof`, { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { data?: { signedUrl?: string } };
    if (json.data?.signedUrl) {
      window.open(json.data.signedUrl, "_blank", "noopener,noreferrer");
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={statusFilter}
          onChange={(e) => {
            const next = e.target.value as "ALL" | PaymentStatus;
            setStatusFilter(next);
            void reload(next);
          }}
          aria-label="Filtrar pagos por estado"
          className="min-h-11 rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 text-sm font-medium"
        >
          <option value="ALL">Todos los pagos</option>
          <option value="PENDING">Pendientes</option>
          <option value="CONFIRMED">Confirmados</option>
          <option value="REJECTED">Rechazados</option>
        </select>
        <p className="text-xs text-brand-muted">
          Los registros financieros se conservan permanentemente para trazabilidad.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Banknote}
          title="Sin registros de pago"
          description="Cuando existan reservas asociadas a esta rifa, verás sus pagos aquí."
        />
      ) : (
        <div className="space-y-3">
          {items.map((payment) => (
            <article
              key={payment.id}
              className="flex flex-col gap-4 rounded-2xl border border-brand-border bg-brand-surface p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-brand-ink">{payment.buyerName}</strong>
                  <PaymentStatusBadge status={payment.status} />
                  <ReservationStatusBadge status={payment.reservationStatus} />
                </div>
                <p className="text-xs text-brand-muted">
                  {payment.buyerPhone} · <span className="font-mono">{payment.referenceCode}</span>{" "}
                  · Números:{" "}
                  <strong className="font-mono">{payment.ticketNumbers.join(", ")}</strong>
                </p>
                <p className="text-xs text-brand-muted">
                  Monto:{" "}
                  <strong className="tabular-nums text-sm text-brand-ink">
                    {formatCop(payment.amountCop)}
                  </strong>{" "}
                  · {formatBogotaDateTime(payment.createdAt)}
                </p>
                {payment.rejectionReason ? (
                  <p className="text-xs text-[#8c1d18]">Motivo: {payment.rejectionReason}</p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {payment.proofObjectPath ? (
                  <button
                    type="button"
                    onClick={() => void handleViewProof(payment.id)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-brand-border-strong px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Ver soporte
                  </button>
                ) : (
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-brand-border-strong px-3.5 py-1.5 text-xs font-semibold hover:bg-brand-sage-soft/50">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    {uploadingId === payment.id ? "Subiendo..." : "Adjuntar soporte"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleUploadProof(payment.id, e)}
                      disabled={uploadingId === payment.id}
                      className="sr-only"
                    />
                  </label>
                )}

                {payment.status === "PENDING" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(payment)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full bg-brand-ink px-4 py-1.5 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectTarget(payment)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#8c1d18]/40 bg-[#fbe4e2] px-4 py-1.5 text-xs font-semibold text-[#8c1d18]"
                    >
                      <X className="h-3.5 w-3.5" />
                      Rechazar
                    </button>
                  </>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="¿Confirmar este pago?"
        description={
          confirmTarget
            ? `Se confirmará el ingreso de ${formatCop(confirmTarget.amountCop)} correspondiente a ${confirmTarget.buyerName}.`
            : ""
        }
        confirmLabel="Sí, confirmar pago"
        loading={executing}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmTarget(null)}
      />

      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-ink/45 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-brand-border-strong bg-brand-cream p-6">
            <h2 className="text-base font-bold text-brand-ink">¿Rechazar este pago?</h2>
            <p className="text-sm text-brand-muted">
              Se rechazará el pago de {rejectTarget.buyerName} y sus boletas volverán a estar
              disponibles si seguían reservadas.
            </p>
            <div>
              <label htmlFor="pay-rej-reason" className="block text-xs font-semibold">
                Motivo del rechazo
              </label>
              <input
                id="pay-rej-reason"
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-10 rounded-full border border-brand-border-strong bg-white px-4 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executing}
                onClick={() => void handleReject()}
                className="min-h-10 rounded-full bg-[#8c1d18] px-4 text-xs font-semibold text-white"
              >
                Sí, rechazar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
