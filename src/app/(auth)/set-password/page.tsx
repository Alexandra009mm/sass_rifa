import Link from "next/link";
import { KeyRound } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { SetPasswordForm } from "@/components/auth/set-password-form";

export const dynamic = "force-dynamic";

export default function SetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-sage-soft/55 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-brand-olive/45 bg-brand-cream p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-brand-border pb-5">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <p className="text-xs font-semibold tracking-wide text-brand-forest">Sortia</p>
              <h1 className="text-lg font-bold text-brand-ink">Configura tu contraseña</h1>
              <p className="text-xs text-brand-forest">Crea o restablece tu acceso a Sortia</p>
            </div>
          </div>
          <KeyRound className="h-5 w-5 text-brand-forest" aria-hidden="true" />
        </div>

        <div className="mt-6">
          <SetPasswordForm />
        </div>

        <p className="mt-6 text-center text-xs text-brand-muted">
          ¿Ya tienes contraseña?{" "}
          <Link href="/login" className="font-semibold text-brand-forest underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </div>
    </main>
  );
}
