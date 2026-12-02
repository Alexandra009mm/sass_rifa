"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ExternalLink, Flag, Loader2, Palette, Pause, Play, Save } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { RaffleStatusBadge } from "@/components/ui/status-badge";
import type { RaffleStatus } from "@/shared/domain/state-machines";
import { bogotaInputToUtcIso, formatCop, utcDateToBogotaInput } from "@/shared/validation/colombia";

interface RaffleEditorProps {
  raffle: {
    id: string;
    slug: string;
    title: string;
    prizeName: string;
    prizeDescription: string;
    ticketPriceCop: number;
    totalTickets: number;
    numberDigits: number;
    numberStart: number;
    maxTicketsPerReservation: number;
    reservationTtlMinutes: number;
    lotteryName: string;
    drawAt: string;
    paymentInstructions: string;
    legalTerms: string;
    legalAuthorizationRef: string;
    contactInfo: string;
    status: RaffleStatus;
    publishedThemeVersion: number | null;
  };
  clientName: string;
}

export function RaffleEditor({ raffle, clientName }: RaffleEditorProps) {
  const router = useRouter();
  const [formState, setFormState] = useState({
    title: raffle.title,
    prizeName: raffle.prizeName,
    prizeDescription: raffle.prizeDescription,
    ticketPriceCop: raffle.ticketPriceCop,
    maxTicketsPerReservation: raffle.maxTicketsPerReservation,
    reservationTtlMinutes: raffle.reservationTtlMinutes,
    lotteryName: raffle.lotteryName,
    drawAtLocal: utcDateToBogotaInput(raffle.drawAt),
    paymentInstructions: raffle.paymentInstructions,
    legalTerms: raffle.legalTerms,
    legalAuthorizationRef: raffle.legalAuthorizationRef,
    contactInfo: raffle.contactInfo,
  });

  const [saving, setSaving] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<
    "publish" | "pause" | "finish" | "archive" | null
  >(null);
  const [transitioning, setTransitioning] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const isLocked = raffle.status === "FINISHED" || raffle.status === "ARCHIVED";

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/v1/admin/raffles/${raffle.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formState,
          drawAt: bogotaInputToUtcIso(formState.drawAtLocal),
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error?.message ?? "Error al guardar cambios." });
        return;
      }

      setFeedback({ type: "success", text: "Configuración actualizada correctamente." });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function confirmStatusTransition() {
    if (!transitionTarget) {
      return;
    }
    setTransitioning(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/v1/admin/raffles/${raffle.id}/${transitionTarget}`, {
        method: "POST",
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo cambiar el estado de la rifa.",
        });
        setTransitionTarget(null);
        return;
      }

      setFeedback({ type: "success", text: "Estado de la rifa actualizado." });
      setTransitionTarget(null);
      router.refresh();
    } finally {
      setTransitioning(false);
    }
  }

  const transitionLabels = {
    publish: {
      title: "¿Publicar esta rifa?",
      description:
        "La rifa quedará visible en /r/" + raffle.slug + " y permitirá reservas del público.",
      confirm: "Sí, publicar rifa",
    },
    pause: {
      title: "¿Pausar esta rifa?",
      description: "Se detendrán temporalmente las nuevas reservas públicas hasta reanudarla.",
      confirm: "Sí, pausar",
    },
    finish: {
      title: "¿Cerrar y finalizar esta rifa?",
      description: "Una rifa finalizada no aceptará más reservas ni ediciones comerciales.",
      confirm: "Sí, finalizar",
    },
    archive: {
      title: "¿Archivar esta rifa?",
      description: "La rifa dejará de ser visible públicamente pero conservará su historial.",
      confirm: "Sí, archivar",
    },
  };

  return (
    <div className="space-y-6">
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

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-brand-surface p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <RaffleStatusBadge status={raffle.status} />
            <span className="text-xs font-semibold text-brand-forest">{clientName}</span>
            <span className="font-mono text-xs text-brand-muted">/r/{raffle.slug}</span>
          </div>
          <p className="text-xs text-brand-muted">
            {raffle.totalTickets} boletas ({raffle.numberDigits} dígitos) · Precio actual:{" "}
            {formatCop(raffle.ticketPriceCop)} · Tema publicado:{" "}
            {raffle.publishedThemeVersion ? `v${raffle.publishedThemeVersion}` : "Sin publicar"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/raffles/${raffle.id}/design`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-brand-border-strong bg-brand-sage-soft/60 px-4 py-2 text-xs font-semibold text-brand-ink hover:bg-brand-sage"
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            Estudio de diseño
          </Link>

          {raffle.status === "PUBLISHED" || raffle.status === "PAUSED" ? (
            <Link
              href={`/r/${raffle.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-brand-border-strong bg-white px-4 py-2 text-xs font-semibold"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Abrir enlace público
            </Link>
          ) : null}

          {raffle.status === "DRAFT" || raffle.status === "PAUSED" ? (
            <button
              type="button"
              onClick={() => setTransitionTarget("publish")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-ink px-4 py-2 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {raffle.status === "PAUSED" ? "Reanudar" : "Publicar"}
            </button>
          ) : null}

          {raffle.status === "PUBLISHED" ? (
            <button
              type="button"
              onClick={() => setTransitionTarget("pause")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-brand-border-strong bg-[#fcf0cc] px-4 py-2 text-xs font-semibold text-[#684600]"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pausar
            </button>
          ) : null}

          {raffle.status === "PUBLISHED" || raffle.status === "PAUSED" ? (
            <button
              type="button"
              onClick={() => setTransitionTarget("finish")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-brand-border-strong bg-white px-4 py-2 text-xs font-semibold"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              Finalizar
            </button>
          ) : null}

          {raffle.status === "PAUSED" || raffle.status === "FINISHED" ? (
            <button
              type="button"
              onClick={() => setTransitionTarget("archive")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#8c1d18]/40 bg-[#fbe4e2] px-4 py-2 text-xs font-semibold text-[#8c1d18]"
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              Archivar
            </button>
          ) : null}
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-brand-border bg-brand-surface p-6"
      >
        <h2 className="text-base font-bold text-brand-ink">Configuración comercial y legal</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ed-title" className="block text-sm font-semibold">
              Título
            </label>
            <input
              id="ed-title"
              type="text"
              disabled={isLocked}
              value={formState.title}
              onChange={(e) => setFormState((s) => ({ ...s, title: e.target.value }))}
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-prize" className="block text-sm font-semibold">
              Premio principal
            </label>
            <input
              id="ed-prize"
              type="text"
              disabled={isLocked}
              value={formState.prizeName}
              onChange={(e) => setFormState((s) => ({ ...s, prizeName: e.target.value }))}
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="ed-desc" className="block text-sm font-semibold">
              Descripción del premio
            </label>
            <textarea
              id="ed-desc"
              rows={3}
              disabled={isLocked}
              value={formState.prizeDescription}
              onChange={(e) => setFormState((s) => ({ ...s, prizeDescription: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-brand-border-strong p-3 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-price" className="block text-sm font-semibold">
              Precio por boleta (COP) — no afecta reservas previas
            </label>
            <input
              id="ed-price"
              type="number"
              min={1000}
              disabled={isLocked}
              value={formState.ticketPriceCop}
              onChange={(e) =>
                setFormState((s) => ({ ...s, ticketPriceCop: Number(e.target.value) }))
              }
              className="tabular-nums mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-lottery" className="block text-sm font-semibold">
              Lotería de referencia
            </label>
            <input
              id="ed-lottery"
              type="text"
              disabled={isLocked}
              value={formState.lotteryName}
              onChange={(e) => setFormState((s) => ({ ...s, lotteryName: e.target.value }))}
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-draw" className="block text-sm font-semibold">
              Fecha y hora del sorteo (Colombia)
            </label>
            <input
              id="ed-draw"
              type="datetime-local"
              disabled={isLocked}
              value={formState.drawAtLocal}
              onChange={(e) => setFormState((s) => ({ ...s, drawAtLocal: e.target.value }))}
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ed-max" className="block text-sm font-semibold">
                Máx. por reserva
              </label>
              <input
                id="ed-max"
                type="number"
                min={1}
                max={20}
                disabled={isLocked}
                value={formState.maxTicketsPerReservation}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    maxTicketsPerReservation: Number(e.target.value),
                  }))
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="ed-ttl" className="block text-sm font-semibold">
                Vencimiento (min)
              </label>
              <input
                id="ed-ttl"
                type="number"
                min={10}
                max={4320}
                disabled={isLocked}
                value={formState.reservationTtlMinutes}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, reservationTtlMinutes: Number(e.target.value) }))
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="ed-pay" className="block text-sm font-semibold">
              Instrucciones de pago
            </label>
            <textarea
              id="ed-pay"
              rows={3}
              disabled={isLocked}
              value={formState.paymentInstructions}
              onChange={(e) => setFormState((s) => ({ ...s, paymentInstructions: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-brand-border-strong p-3 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-auth" className="block text-sm font-semibold">
              Autorización / constancia legal
            </label>
            <input
              id="ed-auth"
              type="text"
              disabled={isLocked}
              value={formState.legalAuthorizationRef}
              onChange={(e) =>
                setFormState((s) => ({ ...s, legalAuthorizationRef: e.target.value }))
              }
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label htmlFor="ed-contact" className="block text-sm font-semibold">
              Contacto autorizado
            </label>
            <input
              id="ed-contact"
              type="text"
              disabled={isLocked}
              value={formState.contactInfo}
              onChange={(e) => setFormState((s) => ({ ...s, contactInfo: e.target.value }))}
              className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="ed-terms" className="block text-sm font-semibold">
              Términos legales
            </label>
            <textarea
              id="ed-terms"
              rows={3}
              disabled={isLocked}
              value={formState.legalTerms}
              onChange={(e) => setFormState((s) => ({ ...s, legalTerms: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-brand-border-strong p-3 text-sm disabled:opacity-60"
            />
          </div>
        </div>

        {!isLocked ? (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-6 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              Guardar cambios
            </button>
          </div>
        ) : null}
      </form>

      <ConfirmDialog
        open={Boolean(transitionTarget)}
        title={transitionTarget ? transitionLabels[transitionTarget].title : ""}
        description={transitionTarget ? transitionLabels[transitionTarget].description : ""}
        confirmLabel={transitionTarget ? transitionLabels[transitionTarget].confirm : "Confirmar"}
        destructive={transitionTarget === "archive" || transitionTarget === "finish"}
        loading={transitioning}
        onConfirm={confirmStatusTransition}
        onCancel={() => setTransitionTarget(null)}
      />
    </div>
  );
}
