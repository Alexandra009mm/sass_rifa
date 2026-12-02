"use client";

import { useState } from "react";
import { Download, Image as ImageIcon, Loader2, Sparkles } from "lucide-react";
import { CopyLinkButton } from "@/components/operator/copy-link-button";
import type { PromoFormat } from "@/modules/promotions/promotion.service";
import { formatBogotaDateTime } from "@/shared/validation/colombia";

interface PromoAssetItem {
  id: string;
  format: PromoFormat;
  themeVersion: number;
  createdAt: string;
  signedUrl: string | null;
}

interface PromoGeneratorProps {
  raffleId: string;
  slug: string;
  initialAssets: PromoAssetItem[];
}

export function PromoGenerator({ raffleId, slug, initialAssets }: PromoGeneratorProps) {
  const [assets, setAssets] = useState<PromoAssetItem[]>(initialAssets);
  const [generating, setGenerating] = useState<PromoFormat | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  async function handleGenerate(format: PromoFormat) {
    setGenerating(format);
    setFeedback(null);

    try {
      const res = await fetch(`/api/v1/raffles/${raffleId}/promotions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format }),
      });

      const json = (await res.json()) as {
        data?: { reused: boolean };
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No pudimos generar la imagen promocional.",
        });
        return;
      }

      const listRes = await fetch(`/api/v1/raffles/${raffleId}/promotions`, { cache: "no-store" });
      if (listRes.ok) {
        const listJson = (await listRes.json()) as { data: PromoAssetItem[] };
        setAssets(listJson.data);
      }

      setFeedback({
        type: "success",
        text: json.data?.reused
          ? "La imagen actualizada ya existía para esta versión y está lista para descargar."
          : "Imagen promocional generada con éxito.",
      });
    } finally {
      setGenerating(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-[#27471f]/30 bg-[#e4efda] text-[#27471f]"
              : "border-[#8c1d18]/30 bg-[#fbe4e2] text-[#8c1d18]"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-brand-border bg-brand-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-brand-ink">
              Generar pieza lista para redes sociales
            </h2>
            <p className="mt-1 text-xs text-brand-muted">
              Se crea automáticamente con el precio, fecha, premio oficial y un código QR al enlace
              de tu rifa.
            </p>
          </div>
          <CopyLinkButton slug={slug} />
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={generating !== null}
            onClick={() => void handleGenerate("SQUARE_1080")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2.5 text-sm font-semibold text-brand-cream hover:bg-brand-forest disabled:opacity-60"
          >
            {generating === "SQUARE_1080" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            Generar publicación (1080 × 1080)
          </button>

          <button
            type="button"
            disabled={generating !== null}
            onClick={() => void handleGenerate("STORY_1080_1920")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-border-strong bg-brand-sage-soft/65 px-5 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-sage disabled:opacity-60"
          >
            {generating === "STORY_1080_1920" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            Generar historia (1080 × 1920)
          </button>
        </div>
      </section>

      {assets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border-strong bg-brand-surface/70 p-8 text-center text-sm text-brand-muted">
          <ImageIcon className="mx-auto h-8 w-8 text-brand-forest" aria-hidden="true" />
          <p className="mt-3 font-semibold text-brand-ink">Aún no has generado imágenes</p>
          <p className="mt-1">
            Presiona uno de los botones superiores para generar tu primera pieza.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((asset) => (
            <article
              key={asset.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-brand-border bg-brand-surface p-4"
            >
              {asset.signedUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={asset.signedUrl}
                  alt={`Material promocional ${asset.format}`}
                  className="h-64 w-full rounded-xl border border-brand-border object-contain bg-brand-cream"
                />
              ) : null}

              <div className="flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-brand-ink">
                    {asset.format === "SQUARE_1080" ? "Cuadrada 1080×1080" : "Historia 1080×1920"}
                  </p>
                  <p className="text-brand-muted">
                    Versión v{asset.themeVersion} · {formatBogotaDateTime(asset.createdAt)}
                  </p>
                </div>

                {asset.signedUrl ? (
                  <a
                    href={asset.signedUrl}
                    download
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-brand-ink px-4 py-2 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Descargar
                  </a>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
