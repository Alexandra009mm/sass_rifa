"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/infrastructure/supabase/browser";

interface EnrolledFactor {
  id: string;
  friendlyName?: string;
}

export function MfaChallengeForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [verifiedFactor, setVerifiedFactor] = useState<EnrolledFactor | null>(null);
  const [enrollment, setEnrollment] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);

  useEffect(() => {
    let active = true;

    async function loadFactors() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: factorsData, error: listError } = await supabase.auth.mfa.listFactors();
        if (listError) {
          throw listError;
        }

        const existingTotp = factorsData?.totp?.find((f) => f.status === "verified");
        if (existingTotp) {
          if (active) {
            setVerifiedFactor({ id: existingTotp.id, friendlyName: existingTotp.friendly_name });
            setLoading(false);
          }
          return;
        }

        // Remove stale unverified TOTP factors before enrolling a fresh one.
        const unverified = factorsData?.all?.filter(
          (f) => f.factor_type === "totp" && f.status === "unverified",
        );
        if (unverified) {
          for (const stale of unverified) {
            const { error: unenrollError } = await supabase.auth.mfa.unenroll({
              factorId: stale.id,
            });
            if (unenrollError && unenrollError.code !== "mfa_factor_not_found") {
              throw unenrollError;
            }
          }
        }

        const { data: enrollData, error: enrollError } = await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: `Sortia Admin ${crypto.randomUUID().slice(0, 8)}`,
        });
        if (enrollError || !enrollData) {
          throw enrollError ?? new Error("MFA enroll failed");
        }

        if (active) {
          setEnrollment({
            factorId: enrollData.id,
            qrCode: enrollData.totp.qr_code,
            secret: enrollData.totp.secret,
          });
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("No fue posible preparar la verificación en dos pasos.");
          setLoading(false);
        }
      }
    }

    void loadFactors();
    return () => {
      active = false;
    };
  }, []);

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const factorId = verifiedFactor?.id ?? enrollment?.factorId;
    if (!factorId) {
      setError("No hay un factor MFA activo.");
      return;
    }

    const sanitizedCode = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(sanitizedCode)) {
      setError("Ingresa el código de 6 dígitos de tu aplicación autenticadora.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: sanitizedCode,
      });

      if (verifyError) {
        setError("El código ingresado es inválido o ha expirado.");
        setSubmitting(false);
        return;
      }

      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Error al validar el código MFA.");
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-brand-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Preparando verificación en dos pasos...
      </div>
    );
  }

  return (
    <form onSubmit={handleVerify} className="space-y-5">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#8c1d18]/30 bg-[#fbe4e2] px-4 py-3 text-sm font-medium text-[#8c1d18]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {enrollment ? (
        <div className="space-y-3 rounded-2xl border border-brand-border bg-brand-surface p-4">
          <p className="text-sm font-semibold text-brand-ink">
            Configura tu autenticador TOTP (Google Authenticator, 1Password o similar)
          </p>
          <div className="flex justify-center rounded-xl bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={enrollment.qrCode}
              alt="Código QR para configurar verificación en dos pasos"
              className="h-44 w-44"
            />
          </div>
          <div className="rounded-lg bg-brand-cream px-3 py-2 text-xs text-brand-ink">
            <span className="font-semibold">Clave manual: </span>
            <code className="font-mono break-all select-all">{enrollment.secret}</code>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-brand-border bg-brand-surface p-4 text-sm text-brand-muted">
          Ingresa el código temporal generado en tu autenticador para completar el acceso como
          administrador.
        </div>
      )}

      <div>
        <label htmlFor="mfa-code" className="block text-sm font-semibold text-brand-ink">
          Código de 6 dígitos
        </label>
        <input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="000000"
          className="mt-1.5 block min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface px-3.5 py-2.5 text-center font-mono text-lg tracking-widest text-brand-ink"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream transition-colors hover:bg-brand-forest disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Verificando...
          </>
        ) : (
          <>
            {verifiedFactor ? (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            Confirmar acceso seguro
          </>
        )}
      </button>
    </form>
  );
}
