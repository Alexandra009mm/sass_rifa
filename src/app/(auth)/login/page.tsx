import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { BrandLogo } from "@/components/brand/brand-logo";
import { getAuthenticatedIdentity } from "@/modules/auth/auth.service";
import { sanitizeInternalRedirect } from "@/shared/security/redirect";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const identity = await getAuthenticatedIdentity();

  if (identity) {
    if (identity.platformRole === "SUPER_ADMIN") {
      redirect(identity.aalLevel === "aal2" ? "/admin" : "/mfa");
    }
    if (identity.isActive && identity.activeMemberships.length > 0) {
      const safeNext = sanitizeInternalRedirect(params.next, "/dashboard");
      redirect(safeNext.startsWith("/admin") ? "/dashboard" : safeNext);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-sage-soft/55 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-brand-olive/45 bg-brand-cream p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-brand-border pb-5">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <p className="text-xs font-semibold tracking-wide text-brand-forest">Sortia</p>
              <h1 className="text-lg font-bold text-brand-ink">Iniciar sesión</h1>
              <p className="text-xs text-brand-forest">Acceso exclusivo para cuentas autorizadas</p>
            </div>
          </div>
          <ShieldCheck className="h-5 w-5 text-brand-forest" aria-hidden="true" />
        </div>

        <div className="mt-6">
          <LoginForm nextPath={params.next} />
        </div>

        <p className="mt-6 text-center text-xs text-brand-muted">
          El registro público está deshabilitado. Los operadores acceden únicamente por invitación.{" "}
          <Link href="/" className="font-semibold text-brand-forest underline">
            Volver al inicio
          </Link>
        </p>
      </div>
    </main>
  );
}
