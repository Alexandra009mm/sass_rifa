"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { requestPasswordRecovery } from "@/modules/auth/password-recovery";

const passwordRecoverySchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido."),
});

type PasswordRecoveryValues = z.infer<typeof passwordRecoverySchema>;

export function PasswordRecoveryForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [requestSent, setRequestSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PasswordRecoveryValues>({
    resolver: zodResolver(passwordRecoverySchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: PasswordRecoveryValues) {
    setServerError(null);
    try {
      await requestPasswordRecovery(values.email);
      setRequestSent(true);
    } catch {
      setServerError("No fue posible solicitar la recuperación. Intenta nuevamente más tarde.");
    }
  }

  if (requestSent) {
    return (
      <div className="space-y-4 text-center" role="status" aria-live="polite">
        <CheckCircle2 className="mx-auto h-8 w-8 text-brand-forest" aria-hidden="true" />
        <p className="text-sm text-brand-ink">
          Si existe una cuenta con ese correo, recibirás un enlace para restablecer tu contraseña.
          Revisa también la carpeta de spam.
        </p>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
        >
          Volver a iniciar sesión
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {serverError ? (
        <div
          role="alert"
          className="rounded-xl border border-[#8c1d18]/30 bg-[#fbe4e2] px-4 py-3 text-sm font-medium text-[#8c1d18]"
        >
          {serverError}
        </div>
      ) : null}

      <div>
        <label htmlFor="recovery-email" className="block text-sm font-semibold text-brand-ink">
          Correo electrónico
        </label>
        <input
          id="recovery-email"
          type="email"
          autoComplete="email"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "recovery-email-error" : undefined}
          {...register("email")}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-sm text-brand-ink placeholder:text-brand-muted/70"
          placeholder="usuario@empresa.com"
        />
        {errors.email ? (
          <p id="recovery-email-error" className="mt-1.5 text-xs font-medium text-[#8c1d18]">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream transition-colors hover:bg-brand-forest disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Enviando solicitud...
          </>
        ) : (
          <>
            <Mail className="h-4 w-4" aria-hidden="true" />
            Enviar enlace de recuperación
          </>
        )}
      </button>
    </form>
  );
}
