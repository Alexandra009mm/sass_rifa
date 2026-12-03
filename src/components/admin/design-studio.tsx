"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Monitor,
  Save,
  Smartphone,
  Upload,
} from "lucide-react";
import {
  RafflePublicRenderer,
  type PublicRenderableRaffle,
} from "@/components/templates/raffle-public-renderer";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  BOARD_VARIANTS,
  BORDER_VARIANTS,
  BUTTON_VARIANTS,
  DECORATIVE_MOTIFS,
  FONT_PRESETS,
  HEADER_VARIANTS,
  type SECTION_KEYS,
  TEMPLATE_KEYS,
  type RafflePromoConfig,
  type RaffleThemeConfig,
} from "@/modules/themes/theme.schema";
import type { PublicTicketView } from "@/modules/tickets/ticket.service";

interface UploadedAssetItem {
  id: string;
  objectPath: string;
  assetKind: "PRIZE" | "COVER" | "REFERENCE" | "LOGO" | "PAYMENT_PROOF";
  mimeType: string;
  signedUrl: string | null;
}

interface ThemeVersionSummary {
  id: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  templateKey: string;
  publishedAt: string | null;
}

interface DesignStudioProps {
  raffle: Omit<PublicRenderableRaffle, "theme" | "signedAssets">;
  initialDraftConfig: RaffleThemeConfig;
  initialPromoConfig: RafflePromoConfig;
  initialAssets: UploadedAssetItem[];
  versions: ThemeVersionSummary[];
  draftVersion: number | null;
  publishedVersion: number | null;
}

const SECTION_LABELS: Record<(typeof SECTION_KEYS)[number], string> = {
  hero: "Encabezado y premio",
  gallery: "Galería de fotos",
  board: "Tablero de números",
  instructions: "Instrucciones de pago",
  terms: "Términos legales",
};

const SAMPLE_PREVIEW_TICKETS: PublicTicketView[] = Array.from({ length: 24 }, (_, idx) => ({
  id: `preview-${idx}`,
  ticketNumber: String(idx).padStart(2, "0"),
  sortOrder: idx,
  status: idx === 2 || idx === 9 ? "PAID" : idx === 5 ? "RESERVED" : "AVAILABLE",
}));

export function DesignStudio({
  raffle,
  initialDraftConfig,
  initialPromoConfig,
  initialAssets,
  versions,
  draftVersion,
  publishedVersion,
}: DesignStudioProps) {
  const router = useRouter();
  const [config, setConfig] = useState<RaffleThemeConfig>(initialDraftConfig);
  const [promoConfig, setPromoConfig] = useState<RafflePromoConfig>(initialPromoConfig);
  const [assets, setAssets] = useState<UploadedAssetItem[]>(initialAssets);
  const [activeTab, setActiveTab] = useState<"public" | "promo" | "media" | "versions">("public");
  const [viewport, setViewport] = useState<"mobile" | "desktop">("desktop");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadKind, setUploadKind] = useState<"COVER" | "PRIZE" | "LOGO" | "REFERENCE">("COVER");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const assetUrlByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of assets) {
      if (item.signedUrl) {
        map.set(item.objectPath, item.signedUrl);
      }
    }
    return map;
  }, [assets]);

  const previewRaffle: PublicRenderableRaffle = useMemo(
    () => ({
      ...raffle,
      theme: config,
      signedAssets: {
        coverUrl: config.assets.coverAssetPath
          ? (assetUrlByPath.get(config.assets.coverAssetPath) ?? null)
          : null,
        logoUrl: config.assets.logoAssetPath
          ? (assetUrlByPath.get(config.assets.logoAssetPath) ?? null)
          : null,
        galleryUrls: config.assets.galleryAssetPaths
          .map((p) => assetUrlByPath.get(p))
          .filter((u): u is string => Boolean(u)),
      },
    }),
    [assetUrlByPath, config, raffle],
  );

  const visibleSectionOrder = config.sectionOrder.filter((sec) => sec !== "terms");

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= visibleSectionOrder.length) {
      return;
    }
    const next = [...visibleSectionOrder];
    const current = next[index]!;
    const swap = next[target]!;
    next[index] = swap;
    next[target] = current;
    setConfig((prev) => ({ ...prev, sectionOrder: next }));
  }

  async function handleSaveDraft() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/admin/raffles/${raffle.id}/theme`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, promoConfig }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo guardar el borrador.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: "Borrador guardado sin afectar la versión pública actual.",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishVersion() {
    setPublishing(true);
    setFeedback(null);
    try {
      // Save latest edits into draft before publishing immutable version.
      const saveRes = await fetch(`/api/v1/admin/raffles/${raffle.id}/theme`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, promoConfig }),
      });
      if (!saveRes.ok) {
        const err = (await saveRes.json()) as { error?: { message?: string } };
        setFeedback({ type: "error", text: err.error?.message ?? "Error al guardar borrador." });
        setConfirmPublishOpen(false);
        return;
      }

      const pubRes = await fetch(`/api/v1/admin/raffles/${raffle.id}/theme/publish`, {
        method: "POST",
      });
      const pubJson = (await pubRes.json()) as { error?: { message?: string } };
      if (!pubRes.ok) {
        setFeedback({
          type: "error",
          text: pubJson.error?.message ?? "No se pudo publicar la versión.",
        });
        setConfirmPublishOpen(false);
        return;
      }

      setConfirmPublishOpen(false);
      setFeedback({
        type: "success",
        text: "Nueva versión visual publicada correctamente.",
      });
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  async function handleUploadAsset(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setFeedback({
        type: "error",
        text: "La imagen no debe superar los 4 MB para garantizar una carga segura.",
      });
      event.target.value = "";
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("assetKind", uploadKind);

      const res = await fetch(`/api/v1/admin/raffles/${raffle.id}/assets`, {
        method: "POST",
        body: formData,
      });
      const rawText = await res.text();
      let parsedMessage: string | undefined;
      try {
        const json = JSON.parse(rawText) as { error?: { message?: string } };
        parsedMessage = json.error?.message;
      } catch {
        parsedMessage = undefined;
      }

      if (!res.ok) {
        setFeedback({
          type: "error",
          text:
            res.status === 413
              ? "La imagen supera el tamaño máximo permitido (4 MB)."
              : (parsedMessage ?? "No fue posible cargar la imagen."),
        });
        return;
      }

      const listRes = await fetch(`/api/v1/admin/raffles/${raffle.id}/assets`, {
        cache: "no-store",
      });
      if (listRes.ok) {
        const listJson = (await listRes.json()) as { data: UploadedAssetItem[] };
        setAssets(listJson.data);
      }
      setFeedback({ type: "success", text: "Imagen validada y cargada en Storage privado." });
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  return (
    <div className="space-y-5">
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

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-brand-surface p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-brand-sage-soft px-3 py-1 font-semibold text-brand-forest">
            Borrador: {draftVersion ? `v${draftVersion}` : "Nuevo"}
          </span>
          <span className="rounded-full bg-brand-cream px-3 py-1 font-semibold text-brand-ink">
            Publicada: {publishedVersion ? `v${publishedVersion}` : "Ninguna"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-brand-border-strong bg-white px-4 py-2 text-xs font-semibold hover:bg-brand-sage-soft/50 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Guardar borrador
          </button>
          <button
            type="button"
            onClick={() => setConfirmPublishOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand-ink px-4 py-2 text-xs font-semibold text-brand-cream hover:bg-brand-forest"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Publicar versión
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <aside className="space-y-4 rounded-2xl border border-brand-border bg-brand-surface p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-brand-cream p-1 text-xs font-semibold sm:grid-cols-4">
            {(
              [
                ["public", "Pública"],
                ["promo", "Promo"],
                ["media", "Fotos"],
                ["versions", "Versiones"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`min-h-9 rounded-lg px-2 py-1.5 transition-colors ${
                  activeTab === key ? "bg-brand-ink text-brand-cream" : "text-brand-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === "public" ? (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tpl" className="block text-xs font-semibold">
                    Plantilla
                  </label>
                  <select
                    id="tpl"
                    value={config.templateKey}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        templateKey: e.target.value as RaffleThemeConfig["templateKey"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {TEMPLATE_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="hdr" className="block text-xs font-semibold">
                    Encabezado
                  </label>
                  <select
                    id="hdr"
                    value={config.headerVariant}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        headerVariant: e.target.value as RaffleThemeConfig["headerVariant"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {HEADER_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="btnv" className="block text-xs font-semibold">
                    Botones
                  </label>
                  <select
                    id="btnv"
                    value={config.buttonVariant}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        buttonVariant: e.target.value as RaffleThemeConfig["buttonVariant"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {BUTTON_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="brdv" className="block text-xs font-semibold">
                    Tablero
                  </label>
                  <select
                    id="brdv"
                    value={config.boardVariant}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        boardVariant: e.target.value as RaffleThemeConfig["boardVariant"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {BOARD_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="bdrv" className="block text-xs font-semibold">
                    Bordes
                  </label>
                  <select
                    id="bdrv"
                    value={config.borderVariant}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        borderVariant: e.target.value as RaffleThemeConfig["borderVariant"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {BORDER_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="fnt" className="block text-xs font-semibold">
                    Tipografía
                  </label>
                  <select
                    id="fnt"
                    value={config.fontPreset}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        fontPreset: e.target.value as RaffleThemeConfig["fontPreset"],
                      }))
                    }
                    className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                  >
                    {FONT_PRESETS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="motif" className="block text-xs font-semibold">
                  Elemento decorativo
                </label>
                <select
                  id="motif"
                  value={config.decorativeMotif}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      decorativeMotif: e.target.value as RaffleThemeConfig["decorativeMotif"],
                    }))
                  }
                  className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5 text-xs"
                >
                  {DECORATIVE_MOTIFS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 border-t border-brand-border pt-3">
                <p className="text-xs font-bold uppercase text-brand-forest">Paleta de colores</p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      ["background", "Fondo"],
                      ["surface", "Tarjetas"],
                      ["primary", "Primario"],
                      ["accent", "Acento"],
                      ["text", "Texto"],
                      ["buttonBg", "Botón fondo"],
                      ["buttonText", "Botón texto"],
                      ["paidBg", "Pagado"],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="flex items-center justify-between gap-2 text-xs">
                      <span>{label}</span>
                      <input
                        type="color"
                        value={config.colors[field]}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            colors: { ...c.colors, [field]: e.target.value.toUpperCase() },
                          }))
                        }
                        className="h-8 w-11 cursor-pointer rounded border border-brand-border"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-brand-border pt-3">
                <p className="text-xs font-bold uppercase text-brand-forest">Textos visibles</p>
                <input
                  type="text"
                  value={config.copy.heroBadgeText}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      copy: { ...c.copy, heroBadgeText: e.target.value },
                    }))
                  }
                  placeholder="Etiqueta superior"
                  className="min-h-10 w-full rounded-xl border border-brand-border-strong px-3 text-xs"
                />
                <input
                  type="text"
                  value={config.copy.ctaLabel}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, copy: { ...c.copy, ctaLabel: e.target.value } }))
                  }
                  placeholder="Texto del botón de reserva"
                  className="min-h-10 w-full rounded-xl border border-brand-border-strong px-3 text-xs"
                />
              </div>

              <div className="space-y-2 border-t border-brand-border pt-3">
                <p className="text-xs font-bold uppercase text-brand-forest">Orden de secciones</p>
                <ul className="space-y-1.5">
                  {visibleSectionOrder.map((sec, idx) => (
                    <li
                      key={sec}
                      className="flex items-center justify-between rounded-xl border border-brand-border px-3 py-1.5 text-xs"
                    >
                      <span>{SECTION_LABELS[sec]}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSection(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Subir ${SECTION_LABELS[sec]}`}
                          className="rounded p-1 hover:bg-brand-cream disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(idx, 1)}
                          disabled={idx === visibleSectionOrder.length - 1}
                          aria-label={`Bajar ${SECTION_LABELS[sec]}`}
                          className="rounded p-1 hover:bg-brand-cream disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {activeTab === "promo" ? (
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="pr-org" className="block font-semibold">
                  Nombre visible del organizador
                </label>
                <input
                  id="pr-org"
                  type="text"
                  value={promoConfig.organizerDisplayName}
                  onChange={(e) =>
                    setPromoConfig((p) => ({ ...p, organizerDisplayName: e.target.value }))
                  }
                  className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong px-3"
                />
              </div>
              <div>
                <label htmlFor="pr-head" className="block font-semibold">
                  Titular promocional (opcional)
                </label>
                <input
                  id="pr-head"
                  type="text"
                  value={promoConfig.headlineOverride}
                  onChange={(e) =>
                    setPromoConfig((p) => ({ ...p, headlineOverride: e.target.value }))
                  }
                  placeholder={raffle.title}
                  className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong px-3"
                />
              </div>
              <div>
                <label htmlFor="pr-cta" className="block font-semibold">
                  Llamada a la acción
                </label>
                <input
                  id="pr-cta"
                  type="text"
                  value={promoConfig.ctaText}
                  onChange={(e) => setPromoConfig((p) => ({ ...p, ctaText: e.target.value }))}
                  className="mt-1 min-h-10 w-full rounded-xl border border-brand-border-strong px-3"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                {(
                  [
                    ["background", "Fondo promo"],
                    ["surface", "Tarjeta promo"],
                    ["accent", "Acento promo"],
                    ["text", "Texto promo"],
                    ["badgeBg", "Badge fondo"],
                    ["badgeText", "Badge texto"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center justify-between gap-2">
                    <span>{label}</span>
                    <input
                      type="color"
                      value={promoConfig.colors[field]}
                      onChange={(e) =>
                        setPromoConfig((p) => ({
                          ...p,
                          colors: { ...p.colors, [field]: e.target.value.toUpperCase() },
                        }))
                      }
                      className="h-8 w-11 rounded border border-brand-border"
                    />
                  </label>
                ))}
              </div>

              <div className="space-y-2 border-t border-brand-border pt-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={promoConfig.flags.showQrCode}
                    onChange={(e) =>
                      setPromoConfig((p) => ({
                        ...p,
                        flags: { ...p.flags, showQrCode: e.target.checked },
                      }))
                    }
                  />
                  Incluir código QR funcional
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={promoConfig.flags.showPriceBadge}
                    onChange={(e) =>
                      setPromoConfig((p) => ({
                        ...p,
                        flags: { ...p.flags, showPriceBadge: e.target.checked },
                      }))
                    }
                  />
                  Mostrar badge de precio COP
                </label>
              </div>
            </div>
          ) : null}

          {activeTab === "media" ? (
            <div className="space-y-4 text-xs">
              <div className="space-y-2 rounded-xl border border-brand-border bg-brand-cream/55 p-3">
                <label htmlFor="asset-kind" className="block font-semibold">
                  Tipo de archivo a cargar
                </label>
                <select
                  id="asset-kind"
                  value={uploadKind}
                  onChange={(e) =>
                    setUploadKind(e.target.value as "COVER" | "PRIZE" | "LOGO" | "REFERENCE")
                  }
                  className="min-h-10 w-full rounded-xl border border-brand-border-strong bg-white px-2.5"
                >
                  <option value="COVER">Portada principal (PNG/JPEG)</option>
                  <option value="PRIZE">Foto del premio (PNG/JPEG)</option>
                  <option value="LOGO">Logo autorizado (PNG/JPEG)</option>
                  <option value="REFERENCE">Referencia visual privada</option>
                </select>
                <label className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand-ink px-4 py-2 font-semibold text-brand-cream hover:bg-brand-forest">
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {uploading ? "Cargando..." : "Seleccionar imagen"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadAsset}
                    disabled={uploading}
                    className="sr-only"
                  />
                </label>
              </div>

              {assets.length === 0 ? (
                <p className="text-brand-muted">Aún no hay imágenes cargadas para esta rifa.</p>
              ) : (
                <ul className="space-y-2.5">
                  {assets.map((asset) => (
                    <li
                      key={asset.id}
                      className="space-y-2 rounded-xl border border-brand-border p-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        {asset.signedUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={asset.signedUrl}
                            alt={asset.assetKind}
                            className="h-12 w-12 rounded-lg object-cover"
                          />
                        ) : (
                          <ImagePlus className="h-8 w-8 text-brand-muted" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-bold">{asset.assetKind}</p>
                          <p className="truncate text-[11px] text-brand-muted">{asset.mimeType}</p>
                        </div>
                      </div>
                      {asset.assetKind !== "REFERENCE" && asset.assetKind !== "PAYMENT_PROOF" ? (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((c) => ({
                                ...c,
                                assets: { ...c.assets, coverAssetPath: asset.objectPath },
                              }))
                            }
                            className="rounded-full border border-brand-border-strong px-2.5 py-1 text-[11px] font-semibold"
                          >
                            Usar portada
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((c) => ({
                                ...c,
                                assets: { ...c.assets, logoAssetPath: asset.objectPath },
                              }))
                            }
                            className="rounded-full border border-brand-border-strong px-2.5 py-1 text-[11px] font-semibold"
                          >
                            Usar logo
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPromoConfig((p) => ({
                                ...p,
                                assets: { ...p.assets, heroAssetPath: asset.objectPath },
                              }))
                            }
                            className="rounded-full border border-brand-border-strong px-2.5 py-1 text-[11px] font-semibold"
                          >
                            Usar en promo
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {activeTab === "versions" ? (
            <ul className="space-y-2 text-xs">
              {versions.map((ver) => (
                <li
                  key={ver.id}
                  className="flex items-center justify-between rounded-xl border border-brand-border px-3 py-2"
                >
                  <div>
                    <p className="font-bold">
                      Versión v{ver.version} ({ver.templateKey})
                    </p>
                    <p className="text-brand-muted">{ver.status}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </aside>

        <section className="space-y-3 rounded-2xl border border-brand-border bg-brand-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border pb-3">
            <h2 className="text-sm font-bold text-brand-ink">Vista previa interactiva</h2>
            <div className="inline-flex rounded-full border border-brand-border-strong bg-brand-cream p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewport("mobile")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                  viewport === "mobile" ? "bg-brand-ink text-brand-cream" : ""
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                Móvil (375px)
              </button>
              <button
                type="button"
                onClick={() => setViewport("desktop")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                  viewport === "desktop" ? "bg-brand-ink text-brand-cream" : ""
                }`}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                Escritorio
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-brand-border bg-brand-cream/40 p-3">
            <div
              className={
                viewport === "mobile"
                  ? "mx-auto w-[375px] overflow-hidden rounded-[2rem] border-4 border-brand-ink"
                  : "w-full overflow-hidden rounded-2xl border border-brand-border"
              }
            >
              <RafflePublicRenderer
                raffle={previewRaffle}
                initialTickets={SAMPLE_PREVIEW_TICKETS}
                initialSummary={{ total: 100, available: 97, reserved: 1, paid: 2 }}
                previewMode
              />
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmPublishOpen}
        title="¿Publicar nueva versión visual?"
        description="Esta versión reemplazará inmediatamente el diseño visible para el público en /r/."
        confirmLabel="Sí, publicar diseño"
        loading={publishing}
        onConfirm={handlePublishVersion}
        onCancel={() => setConfirmPublishOpen(false)}
      />
    </div>
  );
}
