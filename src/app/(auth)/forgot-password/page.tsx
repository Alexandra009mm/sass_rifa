import Link from "next/link";
import { BrandLogo } from "@/components/brand/brand-logo";
import { PasswordRecoveryForm } from "@/components/auth/password-recovery-form";

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-sage-soft/55 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-brand-olive/45 bg-brand-cream p-6 sm:p-8">
        <header className="flex items-center gap-3 border-b border-brand-border pb-5">
          <BrandLogo />
          <div>
            <p className="text-xs font-semibold tracking-wide text-brand-forest">Sortia</p>
            <h1 className="text-lg font-bold text-brand-ink">Recupera tu contraseña</h1>
            <p className="text-xs text-brand-forest">
              Te enviaremos instrucciones al correo de tu cuenta.
            </p>
          </div>
        </header>

        <div className="mt-6">
          <PasswordRecoveryForm />
        </div>

        <p className="mt-6 text-center text-xs text-brand-muted">
          ¿Recordaste tu contraseña?{" "}
          <Link href="/login" className="font-semibold text-brand-forest underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </div>
    </main>
  );
}
