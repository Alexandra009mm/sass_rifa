import Link from "next/link";
import { ArrowRight, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { getAuthenticatedIdentity } from "@/modules/auth/auth.service";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const identity = await getAuthenticatedIdentity();

  if (identity) {
    if (identity.platformRole === "SUPER_ADMIN") {
      redirect(identity.aalLevel === "aal2" ? "/admin" : "/mfa");
    }
    if (identity.activeMemberships.length > 0) {
      redirect("/dashboard");
    }
  }

  return (
    <main className="min-h-screen bg-brand-sage-soft/45 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-4xl flex-col gap-8">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-olive/40 bg-brand-sage px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-ink text-sm font-bold text-brand-cream">
              S
            </span>
            <div>
              <p className="text-base font-bold tracking-tight text-brand-ink">Sortia</p>
              <p className="text-xs text-brand-forest">Gestión centralizada de rifas digitales</p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream transition-colors hover:bg-brand-forest"
          >
            Iniciar sesión
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </header>

        <section className="rounded-3xl border border-brand-olive/40 bg-brand-cream p-6 sm:p-10">
          <p className="inline-flex items-center gap-2 rounded-full border border-brand-olive/40 bg-brand-sage-soft px-3.5 py-1 text-xs font-semibold text-brand-forest">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Plataforma SaaS multi-tenant administrada
          </p>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-brand-ink sm:text-4xl">
            Rifas digitales personalizables con control financiero e integridad transaccional
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-brand-muted">
            Cada organizador opera únicamente sus rifas y reservas desde un panel simple, mientras
            los compradores reservan números disponibles en tiempo real desde enlaces públicos
            únicos.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <article className="rounded-2xl border border-brand-border bg-brand-surface p-5">
              <Lock className="h-5 w-5 text-brand-forest" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-brand-ink">Aislamiento estricto</h2>
              <p className="mt-1 text-sm text-brand-muted">
                Separación por cliente garantizada en servidor y PostgreSQL con políticas RLS.
              </p>
            </article>
            <article className="rounded-2xl border border-brand-border bg-brand-surface p-5">
              <ShieldCheck className="h-5 w-5 text-brand-forest" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-brand-ink">Sin números duplicados</h2>
              <p className="mt-1 text-sm text-brand-muted">
                Bloqueos atómicos, claves de idempotencia y cálculo de precios en el servidor.
              </p>
            </article>
            <article className="rounded-2xl border border-brand-border bg-brand-surface p-5">
              <Sparkles className="h-5 w-5 text-brand-forest" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-brand-ink">Diseño independiente</h2>
              <p className="mt-1 text-sm text-brand-muted">
                Plantillas seguras y piezas promocionales con código QR generadas desde datos
                reales.
              </p>
            </article>
          </div>
        </section>
      </div>
    </main>
  );
}
