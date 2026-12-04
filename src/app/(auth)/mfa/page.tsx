import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { getAuthenticatedIdentity } from "@/modules/auth/auth.service";

export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const identity = await getAuthenticatedIdentity();
  if (!identity) {
    redirect("/login");
  }

  if (identity.platformRole !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  if (identity.aalLevel === "aal2") {
    redirect("/admin");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-sage-soft/55 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-brand-olive/45 bg-brand-cream p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-brand-border pb-5">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <p className="text-xs font-semibold tracking-wide text-brand-forest">Sortia</p>
              <h1 className="text-lg font-bold text-brand-ink">Verificación en dos pasos</h1>
              <p className="text-xs text-brand-forest">Requisito obligatorio para administración</p>
            </div>
          </div>
          <ShieldCheck className="h-5 w-5 text-brand-forest" aria-hidden="true" />
        </div>

        <div className="mt-6">
          <MfaChallengeForm />
        </div>
      </div>
    </main>
  );
}
