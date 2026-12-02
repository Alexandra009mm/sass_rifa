import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-cream px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-surface p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-sage-soft text-brand-forest">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-bold text-brand-ink">Página no encontrada</h1>
        <p className="mt-2 text-sm text-brand-muted">
          El enlace que intentaste abrir no existe, fue archivado o ya no se encuentra disponible.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Ir al inicio
        </Link>
      </div>
    </main>
  );
}
