"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Lock } from "lucide-react";
import { createSupabaseBrowserClient } from "@/infrastructure/supabase/browser";
import { sanitizeInternalRedirect } from "@/shared/security/redirect";

const loginSchema = z.object({
  email: z.string().trim().email("Ingresa un correo electrónico válido."),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

interface LoginFormProps {
  nextPath?: string;
}

export function LoginForm({ nextPath }: LoginFormProps) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    const search = window.location.search;
    const isInviteOrRecoveryHash =
      hash.includes("access_token=") &&
      (hash.includes("type=invite") || hash.includes("type=recovery"));
    const hasPkceCode = new URLSearchParams(search).has("code");

    if (isInviteOrRecoveryHash || hasPkceCode) {
      window.location.replace(`/set-password${search}${hash}`);
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        setServerError("Credenciales inválidas o cuenta no habilitada. Verifica tus datos.");
        return;
      }

      const target = sanitizeInternalRedirect(nextPath, "/dashboard");
      router.replace(target);
      router.refresh();
    } catch {
      setServerError("No fue posible iniciar sesión en este momento. Intenta nuevamente.");
    }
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
        <label htmlFor="email" className="block text-sm font-semibold text-brand-ink">
          Correo electrónico
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-sm text-brand-ink placeholder:text-brand-muted/70"
          placeholder="usuario@empresa.com"
        />
        {errors.email ? (
          <p id="email-error" className="mt-1.5 text-xs font-medium text-[#8c1d18]">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-semibold text-brand-ink">
          Contraseña
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "password-error" : undefined}
          {...register("password")}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-sm text-brand-ink"
        />
        {errors.password ? (
          <p id="password-error" className="mt-1.5 text-xs font-medium text-[#8c1d18]">
            {errors.password.message}
          </p>
        ) : null}
        <div className="mt-2 text-right">
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-brand-forest underline underline-offset-2"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream transition-colors hover:bg-brand-forest disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Verificando acceso...
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" aria-hidden="true" />
            Ingresar a la plataforma
          </>
        )}
      </button>
    </form>
  );
}
