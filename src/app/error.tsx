"use client";

import { useEffect } from "react";
import { RotateCcw, ShieldAlert } from "lucide-react";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[APP_BOUNDARY_ERROR]", { digest: error.digest ?? "none" });
  }, [error.digest]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-cream px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-brand-border bg-brand-surface p-8 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#fbe4e2] text-[#8c1d18]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-bold text-brand-ink">Algo salió mal</h1>
        <p className="mt-2 text-sm text-brand-muted">
          Ocurrió un inconveniente inesperado al cargar esta vista. Tus datos permanecen seguros.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reintentar
        </button>
      </div>
    </main>
  );
}
