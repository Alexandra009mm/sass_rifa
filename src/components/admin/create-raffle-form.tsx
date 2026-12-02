"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { bogotaInputToUtcIso } from "@/shared/validation/colombia";
import { slugSchema, uuidSchema } from "@/shared/validation/common";

const formSchema = z.object({
  clientId: uuidSchema,
  title: z.string().trim().min(3, "Mínimo 3 caracteres.").max(160),
  slug: slugSchema,
  prizeName: z.string().trim().min(3, "Mínimo 3 caracteres.").max(160),
  prizeDescription: z.string().trim().max(2000),
  ticketPriceCop: z.coerce.number().int().min(1000, "Mínimo $1.000 COP.").max(50_000_000),
  preset: z.enum(["100", "1000", "10000", "custom"]),
  totalTickets: z.coerce.number().int().min(10).max(10_000),
  numberDigits: z.coerce.number().int().min(2).max(4),
  numberStart: z.coerce
    .number()
    .int()
    .refine((v) => v === 0 || v === 1),
  maxTicketsPerReservation: z.coerce.number().int().min(1).max(20),
  reservationTtlMinutes: z.coerce.number().int().min(10).max(4320),
  lotteryName: z.string().trim().min(2, "Indica la lotería oficial.").max(120),
  drawAtLocal: z.string().min(10, "Selecciona fecha y hora del sorteo."),
  paymentInstructions: z.string().trim().max(2000),
  legalAuthorizationRef: z.string().trim().max(200),
  legalTerms: z.string().trim().max(4000),
  contactInfo: z.string().trim().max(300),
});

type FormValues = z.infer<typeof formSchema>;

interface ClientOption {
  id: string;
  name: string;
}

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
}

export function CreateRaffleForm({ activeClients }: { activeClients: ClientOption[] }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [preset, setPreset] = useState<"100" | "1000" | "10000" | "custom">("100");

  const [defaultFutureDate] = useState(() =>
    new Date(Date.now() + 7 * 86400_000 - 5 * 3600_000).toISOString().slice(0, 16),
  );

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema) as never,
    defaultValues: {
      clientId: activeClients[0]?.id ?? "",
      title: "",
      slug: "",
      prizeName: "",
      prizeDescription: "",
      ticketPriceCop: 20000,
      preset: "100",
      totalTickets: 100,
      numberDigits: 2,
      numberStart: 0,
      maxTicketsPerReservation: 10,
      reservationTtlMinutes: 30,
      lotteryName: "Lotería de Bogotá",
      drawAtLocal: defaultFutureDate,
      paymentInstructions: "Nequi / Daviplata al 3000000000. Envía tu comprobante con el código.",
      legalAuthorizationRef: "Autorización local en trámite",
      legalTerms: "Participación exclusiva para mayores de 18 años en Colombia.",
      contactInfo: "WhatsApp 300 000 0000",
    },
  });

  function applyPreset(nextPreset: "100" | "1000" | "10000" | "custom") {
    setPreset(nextPreset);
    setValue("preset", nextPreset);
    if (nextPreset === "100") {
      setValue("totalTickets", 100);
      setValue("numberDigits", 2);
      setValue("numberStart", 0);
    } else if (nextPreset === "1000") {
      setValue("totalTickets", 1000);
      setValue("numberDigits", 3);
      setValue("numberStart", 0);
    } else if (nextPreset === "10000") {
      setValue("totalTickets", 10000);
      setValue("numberDigits", 4);
      setValue("numberStart", 0);
    }
  }

  async function onSubmit(values: FormValues) {
    setServerError(null);

    const res = await fetch("/api/v1/admin/raffles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: values.clientId,
        title: values.title,
        slug: values.slug,
        prizeName: values.prizeName,
        prizeDescription: values.prizeDescription,
        ticketPriceCop: values.ticketPriceCop,
        totalTickets: values.totalTickets,
        numberDigits: values.numberDigits,
        numberStart: values.numberStart,
        maxTicketsPerReservation: values.maxTicketsPerReservation,
        reservationTtlMinutes: values.reservationTtlMinutes,
        lotteryName: values.lotteryName,
        drawAt: bogotaInputToUtcIso(values.drawAtLocal),
        paymentInstructions: values.paymentInstructions,
        legalAuthorizationRef: values.legalAuthorizationRef,
        legalTerms: values.legalTerms,
        contactInfo: values.contactInfo,
      }),
    });

    const json = (await res.json()) as { data?: { id: string }; error?: { message?: string } };
    if (!res.ok || !json.data) {
      setServerError(json.error?.message ?? "No se pudo crear la rifa.");
      return;
    }

    router.push(`/admin/raffles/${json.data.id}`);
    router.refresh();
  }

  if (activeClients.length === 0) {
    return (
      <div className="rounded-2xl border border-brand-border bg-brand-surface p-6 text-sm text-brand-muted">
        Debes registrar y activar al menos un cliente antes de crear una rifa.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-6 rounded-2xl border border-brand-border bg-brand-surface p-6"
    >
      {serverError ? (
        <div
          role="alert"
          className="rounded-xl border border-[#8c1d18]/30 bg-[#fbe4e2] px-4 py-3 text-sm font-medium text-[#8c1d18]"
        >
          {serverError}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="clientId" className="block text-sm font-semibold">
            Cliente propietario
          </label>
          <select
            id="clientId"
            {...register("clientId")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 text-sm"
          >
            {activeClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="slug" className="block text-sm font-semibold">
            Enlace público (/r/slug)
          </label>
          <input
            id="slug"
            type="text"
            {...register("slug")}
            className="font-mono mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
            placeholder="gran-rifa-navidad"
          />
          {errors.slug ? (
            <p className="mt-1 text-xs text-[#8c1d18]">{errors.slug.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="title" className="block text-sm font-semibold">
            Título de la rifa
          </label>
          <input
            id="title"
            type="text"
            {...register("title", {
              onChange: (e) => {
                setValue("slug", slugifyTitle(e.target.value), { shouldValidate: false });
              },
            })}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
            placeholder="Gran Rifa Fin de Año"
          />
          {errors.title ? (
            <p className="mt-1 text-xs text-[#8c1d18]">{errors.title.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="prizeName" className="block text-sm font-semibold">
            Premio principal
          </label>
          <input
            id="prizeName"
            type="text"
            {...register("prizeName")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
            placeholder="Motocicleta 0 km o $10.000.000"
          />
          {errors.prizeName ? (
            <p className="mt-1 text-xs text-[#8c1d18]">{errors.prizeName.message}</p>
          ) : null}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="prizeDescription" className="block text-sm font-semibold">
            Descripción del premio
          </label>
          <textarea
            id="prizeDescription"
            rows={3}
            {...register("prizeDescription")}
            className="mt-1.5 w-full rounded-xl border border-brand-border-strong p-3 text-sm"
          />
        </div>

        <div>
          <label htmlFor="ticketPriceCop" className="block text-sm font-semibold">
            Valor por boleta (COP)
          </label>
          <input
            id="ticketPriceCop"
            type="number"
            min={1000}
            step={500}
            {...register("ticketPriceCop")}
            className="tabular-nums mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
          {errors.ticketPriceCop ? (
            <p className="mt-1 text-xs text-[#8c1d18]">{errors.ticketPriceCop.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor="preset" className="block text-sm font-semibold">
            Formato de boletería
          </label>
          <select
            id="preset"
            value={preset}
            onChange={(e) => applyPreset(e.target.value as "100" | "1000" | "10000" | "custom")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 text-sm"
          >
            <option value="100">100 números (00 al 99)</option>
            <option value="1000">1.000 números (000 al 999)</option>
            <option value="10000">10.000 números (0000 al 9999)</option>
            <option value="custom">Personalizado</option>
          </select>
        </div>

        {preset === "custom" ? (
          <>
            <div>
              <label htmlFor="totalTickets" className="block text-sm font-semibold">
                Cantidad total
              </label>
              <input
                id="totalTickets"
                type="number"
                min={10}
                max={10000}
                {...register("totalTickets")}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="numberDigits" className="block text-sm font-semibold">
                  Dígitos
                </label>
                <input
                  id="numberDigits"
                  type="number"
                  min={2}
                  max={4}
                  {...register("numberDigits")}
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="numberStart" className="block text-sm font-semibold">
                  Inicia en
                </label>
                <select
                  id="numberStart"
                  {...register("numberStart")}
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3 text-sm"
                >
                  <option value={0}>0</option>
                  <option value={1}>1</option>
                </select>
              </div>
            </div>
          </>
        ) : null}

        <div>
          <label htmlFor="lotteryName" className="block text-sm font-semibold">
            Lotería de referencia
          </label>
          <input
            id="lotteryName"
            type="text"
            {...register("lotteryName")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="drawAtLocal" className="block text-sm font-semibold">
            Fecha y hora del sorteo (Colombia)
          </label>
          <input
            id="drawAtLocal"
            type="datetime-local"
            {...register("drawAtLocal")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="maxTicketsPerReservation" className="block text-sm font-semibold">
            Máximo números por reserva
          </label>
          <input
            id="maxTicketsPerReservation"
            type="number"
            min={1}
            max={20}
            {...register("maxTicketsPerReservation")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="reservationTtlMinutes" className="block text-sm font-semibold">
            Vencimiento de reserva (minutos)
          </label>
          <input
            id="reservationTtlMinutes"
            type="number"
            min={10}
            max={4320}
            {...register("reservationTtlMinutes")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="paymentInstructions" className="block text-sm font-semibold">
            Instrucciones de pago para compradores
          </label>
          <textarea
            id="paymentInstructions"
            rows={3}
            {...register("paymentInstructions")}
            className="mt-1.5 w-full rounded-xl border border-brand-border-strong p-3 text-sm"
          />
        </div>

        <div>
          <label htmlFor="legalAuthorizationRef" className="block text-sm font-semibold">
            Referencia o autorización legal
          </label>
          <input
            id="legalAuthorizationRef"
            type="text"
            {...register("legalAuthorizationRef")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div>
          <label htmlFor="contactInfo" className="block text-sm font-semibold">
            Contacto autorizado
          </label>
          <input
            id="contactInfo"
            type="text"
            {...register("contactInfo")}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="legalTerms" className="block text-sm font-semibold">
            Términos y condiciones de la rifa
          </label>
          <textarea
            id="legalTerms"
            rows={3}
            {...register("legalTerms")}
            className="mt-1.5 w-full rounded-xl border border-brand-border-strong p-3 text-sm"
          />
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-6 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest disabled:opacity-60"
        >
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          Crear rifa en borrador
        </button>
      </div>
    </form>
  );
}
