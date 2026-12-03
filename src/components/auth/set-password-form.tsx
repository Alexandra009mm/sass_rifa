"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/infrastructure/supabase/browser";

const setPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres.")
      .max(72, "La contraseña no debe superar 72 caracteres."),
    confirmPassword: z.string().min(8, "Confirma tu contraseña."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Las contraseñas no coinciden.",
    path: ["confirmPassword"],
  });

type SetPasswordValues = z.infer<typeof setPasswordSchema>;

export function SetPasswordForm() {
  const router = useRouter();
  const [sessionState, setSessionState] = useState<"checking" | "ready" | "invalid">("checking");
  const [serverError, setServerError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    let active = true;

    async function hydrateInviteSession() {
      try {
        const supabase = createSupabaseBrowserClient();
        const searchParams = new URLSearchParams(window.location.search);
        const pkceCode = searchParams.get("code");

        if (pkceCode) {
          const { error: codeError } = await supabase.auth.exchangeCodeForSession(pkceCode);
          if (codeError) {
            throw codeError;
          }
          window.history.replaceState(null, "", "/set-password");
        } else if (window.location.hash.includes("access_token=")) {
          const hashParams = new URLSearchParams(window.location.hash.slice(1));
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken && refreshToken) {
            const { error: setError } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (setError) {
              throw setError;
            }
            window.history.replaceState(null, "", "/set-password");
          }
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (!active) {
          return;
        }

        if (userError || !user) {
          setSessionState("invalid");
          return;
        }

        setSessionState("ready");
      } catch {
        if (active) {
          setSessionState("invalid");
        }
      }
    }

    void hydrateInviteSession();
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(values: SetPasswordValues) {
    setServerError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError("No fue posible guardar la contraseña. Intenta con una clave más segura.");
        return;
      }

      setCompleted(true);
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setServerError("Ocurrió un error al guardar tu contraseña. Intenta nuevamente.");
    }
  }

  if (sessionState === "checking") {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-brand-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Validando invitación...
      </div>
    );
  }

  if (sessionState === "invalid") {
    return (
      <div className="space-y-4 text-center">
        <p className="rounded-xl border border-[#8c1d18]/30 bg-[#fbe4e2] px-4 py-3 text-sm font-medium text-[#8c1d18]">
          El enlace de invitación no es válido o ya expiró. Solicita una nueva invitación al
          administrador.
        </p>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
        >
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 className="h-8 w-8 text-brand-forest" aria-hidden="true" />
        <p className="text-sm font-semibold text-brand-ink">
          Contraseña configurada. Ingresando a tu panel...
        </p>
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
        <label htmlFor="new-password" className="block text-sm font-semibold text-brand-ink">
          Nueva contraseña
        </label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          {...register("password")}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-sm text-brand-ink"
          placeholder="Mínimo 8 caracteres"
        />
        {errors.password ? (
          <p className="mt-1.5 text-xs font-medium text-[#8c1d18]">{errors.password.message}</p>
        ) : null}
      </div>

      <div>
        <label htmlFor="confirm-password" className="block text-sm font-semibold text-brand-ink">
          Confirmar contraseña
        </label>
        <input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.confirmPassword)}
          {...register("confirmPassword")}
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-sm text-brand-ink"
          placeholder="Repite tu contraseña"
        />
        {errors.confirmPassword ? (
          <p className="mt-1.5 text-xs font-medium text-[#8c1d18]">
            {errors.confirmPassword.message}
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
            Guardando contraseña...
          </>
        ) : (
          <>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Guardar contraseña e ingresar
          </>
        )}
      </button>
    </form>
  );
}
