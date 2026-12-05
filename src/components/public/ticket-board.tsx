"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/infrastructure/supabase/browser";
import type { RaffleThemeConfig } from "@/modules/themes/theme.schema";
import type { PublicTicketView, TicketGridSummary } from "@/modules/tickets/ticket.service";
import type { RaffleStatus } from "@/shared/domain/state-machines";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";
import { colombianPhoneInputSchema } from "@/shared/validation/phone";

const reservationFormSchema = z.object({
  buyerName: z.string().trim().min(2, "Ingresa tu nombre completo.").max(120),
  buyerPhone: colombianPhoneInputSchema,
  buyerEmail: z
    .string()
    .trim()
    .email("Ingresa un correo electrónico válido.")
    .max(254)
    .optional()
    .or(z.literal("")),
  privacyAccepted: z.boolean().refine((v) => v === true, {
    message: "Debes aceptar la política de tratamiento de datos para continuar.",
  }),
});

type ReservationFormValues = z.infer<typeof reservationFormSchema>;

interface ReservationReceipt {
  reservationId: string;
  referenceCode: string;
  ticketNumbers: string[];
  totalAmountCop: number;
  expiresAt: string;
  paymentInstructions: string;
}

interface TicketBoardProps {
  raffleId: string;
  slug: string;
  raffleStatus: RaffleStatus;
  ticketPriceCop: number;
  maxTicketsPerReservation: number;
  totalTickets: number;
  initialTickets: PublicTicketView[];
  initialSummary: TicketGridSummary;
  theme: RaffleThemeConfig;
  previewMode?: boolean;
}

const PAGE_SIZE = 100;

export function TicketBoard({
  raffleId,
  slug,
  raffleStatus,
  ticketPriceCop,
  maxTicketsPerReservation,
  totalTickets,
  initialTickets,
  initialSummary,
  theme,
  previewMode = false,
}: TicketBoardProps) {
  const [tickets, setTickets] = useState<PublicTicketView[]>(initialTickets);
  const [summary, setSummary] = useState<TicketGridSummary>(initialSummary);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [selectedNumbers, setSelectedNumbers] = useState<string[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<"live" | "reconnecting" | "offline">(
    previewMode ? "live" : "reconnecting",
  );
  const realtimeStatusRef = useRef(realtimeStatus);
  useEffect(() => {
    realtimeStatusRef.current = realtimeStatus;
  }, [realtimeStatus]);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReservationReceipt | null>(null);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "",
  );

  const totalPages = Math.max(1, Math.ceil(totalTickets / PAGE_SIZE));
  const canReserve = raffleStatus === "PUBLISHED" && !previewMode;

  const buttonRadiusClass =
    theme.buttonVariant === "pill"
      ? "rounded-full"
      : theme.buttonVariant === "rounded"
        ? "rounded-xl"
        : "rounded-md";

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ReservationFormValues>({
    resolver: zodResolver(reservationFormSchema),
    defaultValues: {
      buyerName: "",
      buyerPhone: "",
      buyerEmail: "",
      privacyAccepted: false,
    },
  });

  const fetchTicketPage = useCallback(
    async (targetPage: number, query: string, availableOnly: boolean) => {
      if (previewMode) {
        return;
      }

      setLoadingPage(true);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (query.trim()) {
          params.set("search", query.trim());
        }
        if (availableOnly) {
          params.set("status", "AVAILABLE");
        }

        const res = await fetch(
          `/api/v1/public/raffles/${encodeURIComponent(slug)}/tickets?${params.toString()}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          return;
        }
        const json = (await res.json()) as {
          data: { items: PublicTicketView[]; summary: TicketGridSummary };
        };
        setTickets(json.data.items);
        setSummary(json.data.summary);
      } finally {
        setLoadingPage(false);
      }
    },
    [previewMode, slug],
  );

  // Subscribe to Supabase Realtime ticket status updates with automatic resync on reconnect.
  useEffect(() => {
    if (previewMode) {
      return;
    }

    let isMounted = true;
    const supabase = createSupabaseBrowserClient();

    const channel = supabase
      .channel(`public-tickets-${raffleId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tickets",
          filter: `raffle_id=eq.${raffleId}`,
        },
        (payload) => {
          if (!isMounted) {
            return;
          }
          const updated = payload.new as {
            id?: string;
            ticket_number?: string;
            status?: "AVAILABLE" | "RESERVED" | "PAID";
          };

          if (!updated.ticket_number || !updated.status) {
            return;
          }

          setTickets((prev) =>
            prev.map((t) =>
              t.ticketNumber === updated.ticket_number || t.id === updated.id
                ? { ...t, status: updated.status! }
                : t,
            ),
          );

          if (updated.status !== "AVAILABLE") {
            setSelectedNumbers((prev) => {
              if (!prev.includes(updated.ticket_number!)) {
                return prev;
              }
              setLiveNotice(
                `El número ${updated.ticket_number} acaba de ser tomado por otro participante.`,
              );
              setIdempotencyKey(crypto.randomUUID());
              return prev.filter((n) => n !== updated.ticket_number);
            });
          }

          void fetchTicketPage(page, searchInput, onlyAvailable);
        },
      )
      .subscribe((status) => {
        if (!isMounted) {
          return;
        }
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("reconnecting");
        }
      });

    const fallbackInterval = window.setInterval(() => {
      if (realtimeStatusRef.current !== "live") {
        void fetchTicketPage(page, searchInput, onlyAvailable);
      }
    }, 15000);

    return () => {
      isMounted = false;
      window.clearInterval(fallbackInterval);
      void supabase.removeChannel(channel);
    };
  }, [fetchTicketPage, onlyAvailable, page, previewMode, raffleId, searchInput]);

  const selectedTotalCop = useMemo(
    () => selectedNumbers.length * ticketPriceCop,
    [selectedNumbers.length, ticketPriceCop],
  );

  function toggleTicket(ticket: PublicTicketView) {
    if (!canReserve || ticket.status !== "AVAILABLE") {
      return;
    }

    setSubmitError(null);
    setLiveNotice(null);
    setIdempotencyKey(crypto.randomUUID());

    setSelectedNumbers((prev) => {
      if (prev.includes(ticket.ticketNumber)) {
        return prev.filter((n) => n !== ticket.ticketNumber);
      }
      if (prev.length >= maxTicketsPerReservation) {
        setSubmitError(
          `Puedes seleccionar hasta ${maxTicketsPerReservation} números por cada reserva.`,
        );
        return prev;
      }
      return [...prev, ticket.ticketNumber].sort((a, b) => a.localeCompare(b));
    });
  }

  async function onSubmitReservation(values: ReservationFormValues) {
    if (!canReserve || selectedNumbers.length === 0) {
      return;
    }

    setSubmitError(null);
    const activeKey = idempotencyKey || crypto.randomUUID();
    if (!idempotencyKey) {
      setIdempotencyKey(activeKey);
    }

    try {
      const response = await fetch(
        `/api/v1/public/raffles/${encodeURIComponent(slug)}/reservations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": activeKey,
          },
          body: JSON.stringify({
            ticketNumbers: selectedNumbers,
            buyerName: values.buyerName,
            buyerPhone: values.buyerPhone,
            buyerEmail: values.buyerEmail || "",
            privacyAccepted: values.privacyAccepted,
          }),
        },
      );

      const payload = (await response.json()) as {
        data?: ReservationReceipt;
        error?: { message?: string };
      };

      if (!response.ok || !payload.data) {
        setSubmitError(
          payload.error?.message ?? "No pudimos completar tu reserva. Intenta nuevamente.",
        );
        // Generate a fresh idempotency key after rejection so user can adjust selection safely.
        setIdempotencyKey(crypto.randomUUID());
        void fetchTicketPage(page, searchInput, onlyAvailable);
        return;
      }

      setReceipt(payload.data);
      setSelectedNumbers([]);
      reset();
      setIdempotencyKey(crypto.randomUUID());
      void fetchTicketPage(page, searchInput, onlyAvailable);
    } catch {
      setSubmitError("Error de conexión al registrar tu reserva. Revisa tu internet.");
    }
  }

  const progressPercent =
    summary.total > 0 ? Math.round(((summary.paid + summary.reserved) / summary.total) * 100) : 0;

  return (
    <div className="space-y-6">
      {theme.flags.showAvailabilityCounter ? (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div
            className="rounded-2xl border p-3.5 text-center"
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: `${theme.colors.accent}33`,
            }}
          >
            <p
              className="text-xs font-semibold uppercase"
              style={{ color: theme.colors.mutedText }}
            >
              Disponibles
            </p>
            <p className="tabular-nums mt-1 text-xl font-bold sm:text-2xl">{summary.available}</p>
          </div>
          <div
            className="rounded-2xl border p-3.5 text-center"
            style={{
              backgroundColor: theme.colors.reservedBg,
              borderColor: `${theme.colors.accent}33`,
            }}
          >
            <p
              className="text-xs font-semibold uppercase"
              style={{ color: theme.colors.mutedText }}
            >
              Reservados
            </p>
            <p className="tabular-nums mt-1 text-xl font-bold sm:text-2xl">{summary.reserved}</p>
          </div>
          <div
            className="rounded-2xl border p-3.5 text-center"
            style={{
              backgroundColor: theme.colors.paidBg,
              borderColor: `${theme.colors.accent}33`,
            }}
          >
            <p
              className="text-xs font-semibold uppercase"
              style={{ color: theme.colors.mutedText }}
            >
              Pagados
            </p>
            <p className="tabular-nums mt-1 text-xl font-bold sm:text-2xl">{summary.paid}</p>
          </div>
        </div>
      ) : null}

      {theme.flags.showProgressBar ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Progreso del sorteo</span>
            <span className="tabular-nums">{progressPercent}% ocupado</span>
          </div>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: `${theme.colors.accent}22` }}
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progreso de ocupación de números"
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: theme.colors.accent,
              }}
            />
          </div>
        </div>
      ) : null}

      {raffleStatus !== "PUBLISHED" ? (
        <div
          role="status"
          className="rounded-2xl border px-4 py-3 text-sm font-semibold"
          style={{
            backgroundColor: theme.colors.reservedBg,
            borderColor: `${theme.colors.accent}44`,
          }}
        >
          {raffleStatus === "PAUSED"
            ? "Esta rifa se encuentra pausada temporalmente y no acepta nuevas reservas en este momento."
            : "Este sorteo ya finalizó y no admite nuevas reservas."}
        </div>
      ) : null}

      {receipt ? (
        <div
          role="status"
          aria-live="polite"
          className="space-y-4 rounded-3xl border-2 p-5 sm:p-6"
          style={{
            backgroundColor: theme.colors.paidBg,
            borderColor: theme.colors.accent,
          }}
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 h-6 w-6 shrink-0"
              style={{ color: theme.colors.accent }}
            />
            <div>
              <h3 className="text-lg font-bold">¡Reserva registrada con éxito!</h3>
              <p className="mt-1 text-sm">
                Código de referencia:{" "}
                <strong className="font-mono tracking-wide">{receipt.referenceCode}</strong>
              </p>
            </div>
          </div>

          <div className="grid gap-3 rounded-2xl bg-white/80 p-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs font-semibold uppercase text-brand-muted">Números</p>
              <p className="font-mono mt-1 font-bold">{receipt.ticketNumbers.join(", ")}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-brand-muted">Total a pagar</p>
              <p className="tabular-nums mt-1 font-bold">{formatCop(receipt.totalAmountCop)}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-brand-muted">Vence el</p>
              <p className="mt-1 font-semibold">{formatBogotaDateTime(receipt.expiresAt)}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-white/85 p-4 text-sm">
            <p className="font-bold">Instrucciones para completar tu pago:</p>
            <p className="mt-1 whitespace-pre-line">{receipt.paymentInstructions}</p>
          </div>

          <button
            type="button"
            onClick={() => setReceipt(null)}
            className={`inline-flex min-h-11 items-center px-5 py-2 text-sm font-semibold ${buttonRadiusClass}`}
            style={{
              backgroundColor: theme.colors.buttonBg,
              color: theme.colors.buttonText,
            }}
          >
            Reservar otros números
          </button>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 opacity-60"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => {
              const next = e.target.value;
              setSearchInput(next);
              setPage(1);
              void fetchTicketPage(1, next, onlyAvailable);
            }}
            placeholder="Buscar número (ej. 07)"
            aria-label="Buscar número en el tablero"
            className="min-h-11 w-full rounded-xl border bg-white/90 pr-3 pl-10 text-sm text-brand-ink"
            style={{ borderColor: `${theme.colors.accent}44` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !onlyAvailable;
              setOnlyAvailable(next);
              setPage(1);
              void fetchTicketPage(1, searchInput, next);
            }}
            className={`min-h-11 border px-4 py-2 text-xs font-semibold ${buttonRadiusClass}`}
            style={{
              backgroundColor: onlyAvailable ? theme.colors.buttonBg : theme.colors.surface,
              color: onlyAvailable ? theme.colors.buttonText : theme.colors.text,
              borderColor: `${theme.colors.accent}55`,
            }}
          >
            {onlyAvailable ? "Mostrando disponibles" : "Solo disponibles"}
          </button>

          <button
            type="button"
            onClick={() => void fetchTicketPage(page, searchInput, onlyAvailable)}
            disabled={loadingPage || previewMode}
            aria-label="Actualizar disponibilidad"
            className={`inline-flex min-h-11 items-center gap-1.5 border px-3.5 py-2 text-xs font-semibold ${buttonRadiusClass}`}
            style={{
              backgroundColor: theme.colors.surface,
              borderColor: `${theme.colors.accent}55`,
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingPage ? "animate-spin" : ""}`} />
            Actualizar
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium">
            {realtimeStatus === "live" ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-[#27471f]" aria-hidden="true" />
                En vivo
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-[#684600]" aria-hidden="true" />
                Sincronizando
              </>
            )}
          </span>
        </div>
      </div>

      {liveNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border px-4 py-2.5 text-xs font-semibold"
          style={{
            backgroundColor: theme.colors.reservedBg,
            borderColor: `${theme.colors.accent}55`,
          }}
        >
          {liveNotice}
        </div>
      ) : null}

      <div
        className={`grid gap-2 ${
          theme.boardVariant === "grid-compact"
            ? "grid-cols-5 sm:grid-cols-10"
            : "grid-cols-4 sm:grid-cols-8 md:grid-cols-10"
        }`}
      >
        {tickets.map((ticket) => {
          const isSelected = selectedNumbers.includes(ticket.ticketNumber);
          const isAvailable = ticket.status === "AVAILABLE";

          let bg = theme.colors.availableBg;
          let textColor = theme.colors.text;
          if (isSelected) {
            bg = theme.colors.buttonBg;
            textColor = theme.colors.buttonText;
          } else if (ticket.status === "RESERVED") {
            bg = theme.colors.reservedBg;
          } else if (ticket.status === "PAID") {
            bg = theme.colors.paidBg;
          }

          return (
            <button
              key={ticket.id}
              type="button"
              disabled={!canReserve || !isAvailable}
              onClick={() => toggleTicket(ticket)}
              aria-pressed={isSelected}
              aria-label={`Número ${ticket.ticketNumber}, ${
                isSelected
                  ? "seleccionado"
                  : isAvailable
                    ? "disponible"
                    : ticket.status === "RESERVED"
                      ? "reservado"
                      : "pagado"
              }`}
              className={`tabular-nums min-h-11 border font-mono text-sm font-bold transition-transform ${
                theme.boardVariant === "tiles-bordered" ? "rounded-lg border-2" : "rounded-xl"
              } ${
                isAvailable && canReserve
                  ? "cursor-pointer hover:-translate-y-0.5"
                  : "cursor-not-allowed opacity-65"
              }`}
              style={{
                backgroundColor: bg,
                color: textColor,
                borderColor: isSelected ? theme.colors.buttonBg : `${theme.colors.accent}44`,
              }}
            >
              {ticket.ticketNumber}
            </button>
          );
        })}
      </div>

      {totalPages > 1 && !searchInput.trim() ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <p className="text-xs" style={{ color: theme.colors.mutedText }}>
            Bloque {page} de {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loadingPage || previewMode}
              onClick={() => {
                const next = page - 1;
                setPage(next);
                void fetchTicketPage(next, searchInput, onlyAvailable);
              }}
              className={`min-h-10 border px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 ${buttonRadiusClass}`}
              style={{ borderColor: `${theme.colors.accent}55` }}
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loadingPage || previewMode}
              onClick={() => {
                const next = page + 1;
                setPage(next);
                void fetchTicketPage(next, searchInput, onlyAvailable);
              }}
              className={`min-h-10 border px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 ${buttonRadiusClass}`}
              style={{ borderColor: `${theme.colors.accent}55` }}
            >
              Siguiente
            </button>
          </div>
        </div>
      ) : null}

      {canReserve ? (
        <section
          aria-label="Formulario de reserva"
          className="rounded-3xl border p-5 sm:p-6"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: `${theme.colors.accent}44`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold">
                <Sparkles className="h-4 w-4" style={{ color: theme.colors.accent }} />
                Completa tu reserva
              </h3>
              <p className="mt-0.5 text-xs" style={{ color: theme.colors.mutedText }}>
                {selectedNumbers.length > 0
                  ? `Números seleccionados (${selectedNumbers.length}): ${selectedNumbers.join(", ")}`
                  : `Selecciona entre 1 y ${maxTicketsPerReservation} números disponibles del tablero.`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase" style={{ color: theme.colors.mutedText }}>
                Total estimado
              </p>
              <p className="tabular-nums text-xl font-extrabold">{formatCop(selectedTotalCop)}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSubmitReservation)} noValidate className="mt-5 space-y-4">
            {submitError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#8c1d18]/30 bg-[#fbe4e2] px-4 py-3 text-sm font-medium text-[#8c1d18]"
              >
                {submitError}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="buyerName" className="block text-sm font-semibold">
                  Nombre completo
                </label>
                <input
                  id="buyerName"
                  type="text"
                  {...register("buyerName")}
                  placeholder="Ej. Camilo Andrés Torres"
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 py-2 text-sm text-brand-ink"
                />
                {errors.buyerName ? (
                  <p className="mt-1 text-xs font-medium text-[#8c1d18]">
                    {errors.buyerName.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="buyerPhone" className="block text-sm font-semibold">
                  Celular / WhatsApp
                </label>
                <input
                  id="buyerPhone"
                  type="tel"
                  inputMode="tel"
                  {...register("buyerPhone")}
                  placeholder="Ej. 3001234567"
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 py-2 text-sm text-brand-ink"
                />
                {errors.buyerPhone ? (
                  <p className="mt-1 text-xs font-medium text-[#8c1d18]">
                    {errors.buyerPhone.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <label htmlFor="buyerEmail" className="block text-sm font-semibold">
                Correo electrónico <span className="font-normal opacity-75">(opcional)</span>
              </label>
              <input
                id="buyerEmail"
                type="email"
                {...register("buyerEmail")}
                placeholder="correo@ejemplo.com"
                className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 py-2 text-sm text-brand-ink"
              />
              {errors.buyerEmail ? (
                <p className="mt-1 text-xs font-medium text-[#8c1d18]">
                  {errors.buyerEmail.message}
                </p>
              ) : null}
            </div>

            <div className="flex items-start gap-2.5">
              <input
                id="privacyAccepted"
                type="checkbox"
                {...register("privacyAccepted")}
                className="mt-1 h-4 w-4 accent-[#424f35]"
              />
              <label htmlFor="privacyAccepted" className="text-xs leading-relaxed">
                Acepto el tratamiento de mis datos personales únicamente para gestionar esta
                reserva, verificar el pago y notificar novedades de esta rifa.
              </label>
            </div>
            {errors.privacyAccepted ? (
              <p className="text-xs font-medium text-[#8c1d18]">{errors.privacyAccepted.message}</p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p
                className="flex items-center gap-1.5 text-xs"
                style={{ color: theme.colors.mutedText }}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                El precio y disponibilidad se validan en el servidor al reservar.
              </p>
              <button
                type="submit"
                disabled={isSubmitting || selectedNumbers.length === 0}
                className={`inline-flex min-h-11 items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-50 ${buttonRadiusClass}`}
                style={{
                  backgroundColor: theme.colors.buttonBg,
                  color: theme.colors.buttonText,
                }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Registrando reserva...
                  </>
                ) : (
                  theme.copy.ctaLabel
                )}
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
