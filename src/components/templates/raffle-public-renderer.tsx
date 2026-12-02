import { Calendar, Landmark, Phone, ShieldCheck, Ticket } from "lucide-react";
import { TicketBoard } from "@/components/public/ticket-board";
import type { RaffleThemeConfig } from "@/modules/themes/theme.schema";
import type { PublicTicketView, TicketGridSummary } from "@/modules/tickets/ticket.service";
import type { RaffleStatus } from "@/shared/domain/state-machines";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";

export interface PublicRenderableRaffle {
  id: string;
  slug: string;
  title: string;
  prizeName: string;
  prizeDescription: string;
  ticketPriceCop: number;
  totalTickets: number;
  maxTicketsPerReservation: number;
  reservationTtlMinutes: number;
  lotteryName: string;
  drawAt: Date | string;
  paymentInstructions: string;
  legalTerms: string;
  legalAuthorizationRef: string;
  contactInfo: string;
  status: RaffleStatus;
  theme: RaffleThemeConfig;
  signedAssets: {
    coverUrl: string | null;
    logoUrl: string | null;
    galleryUrls: string[];
  };
}

interface RafflePublicRendererProps {
  raffle: PublicRenderableRaffle;
  initialTickets: PublicTicketView[];
  initialSummary: TicketGridSummary;
  previewMode?: boolean;
}

/**
 * Declarative multi-template public raffle renderer strictly driven by validated theme tokens.
 * Shared across live `/r/[slug]` pages and the SUPER_ADMIN Design Studio preview.
 */
export function RafflePublicRenderer({
  raffle,
  initialTickets,
  initialSummary,
  previewMode = false,
}: RafflePublicRendererProps) {
  const { theme, signedAssets } = raffle;
  const { colors } = theme;

  const fontClass =
    theme.fontPreset === "playfair-jakarta"
      ? "font-serif"
      : theme.fontPreset === "space-grotesk"
        ? "tracking-tight"
        : "font-sans";

  const borderStyleClass =
    theme.borderVariant === "none"
      ? "border-transparent"
      : theme.borderVariant === "solid"
        ? "border-2"
        : "border";

  const cardRadiusClass =
    theme.templateKey === "minimal-card"
      ? "rounded-xl"
      : theme.templateKey === "bold-showcase"
        ? "rounded-3xl"
        : "rounded-2xl";

  const sections: Record<RaffleThemeConfig["sectionOrder"][number], React.ReactNode> = {
    hero: (
      <header
        key="hero"
        className={`${cardRadiusClass} ${borderStyleClass} overflow-hidden p-5 sm:p-8`}
        style={{
          backgroundColor:
            theme.headerVariant === "banner-compact" ? colors.primary : colors.surface,
          borderColor: `${colors.accent}44`,
        }}
      >
        <div
          className={`flex flex-col gap-6 ${
            theme.headerVariant === "split-hero" && signedAssets.coverUrl
              ? "md:grid md:grid-cols-[1.15fr_0.85fr] md:items-center"
              : theme.headerVariant === "centered"
                ? "items-center text-center"
                : ""
          }`}
        >
          <div className="space-y-4">
            <div
              className={`flex flex-wrap items-center gap-3 ${
                theme.headerVariant === "centered" ? "justify-center" : ""
              }`}
            >
              {signedAssets.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signedAssets.logoUrl}
                  alt={`Logo de ${raffle.title}`}
                  className="h-11 w-11 rounded-full object-cover"
                />
              ) : null}
              <span
                className="inline-flex items-center rounded-full px-3.5 py-1 text-xs font-bold tracking-wide uppercase"
                style={{
                  backgroundColor: colors.primary,
                  color: colors.text,
                }}
              >
                {theme.copy.heroBadgeText}
              </span>
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{raffle.title}</h1>
            <p className="text-lg font-bold sm:text-xl" style={{ color: colors.accent }}>
              Premio: {raffle.prizeName}
            </p>
            {raffle.prizeDescription ? (
              <p className="text-sm leading-relaxed" style={{ color: colors.mutedText }}>
                {raffle.prizeDescription}
              </p>
            ) : null}

            <div
              className={`grid gap-2.5 pt-2 sm:grid-cols-3 ${
                theme.headerVariant === "centered" ? "mx-auto max-w-2xl text-left" : ""
              }`}
            >
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: colors.background,
                  borderColor: `${colors.accent}33`,
                }}
              >
                <p
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase"
                  style={{ color: colors.mutedText }}
                >
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  Valor boleta
                </p>
                <p className="tabular-nums mt-1 text-base font-extrabold">
                  {formatCop(raffle.ticketPriceCop)}
                </p>
              </div>
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: colors.background,
                  borderColor: `${colors.accent}33`,
                }}
              >
                <p
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase"
                  style={{ color: colors.mutedText }}
                >
                  <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                  Lotería
                </p>
                <p className="mt-1 text-sm font-bold">{raffle.lotteryName}</p>
              </div>
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: colors.background,
                  borderColor: `${colors.accent}33`,
                }}
              >
                <p
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase"
                  style={{ color: colors.mutedText }}
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Fecha sorteo
                </p>
                <p className="mt-1 text-xs font-bold sm:text-sm">
                  {formatBogotaDateTime(raffle.drawAt)}
                </p>
              </div>
            </div>
          </div>

          {signedAssets.coverUrl ? (
            <div
              className="overflow-hidden rounded-2xl border"
              style={{ borderColor: `${colors.accent}33` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signedAssets.coverUrl}
                alt={`Fotografía principal de ${raffle.prizeName}`}
                className="h-60 w-full object-cover sm:h-72"
              />
            </div>
          ) : null}
        </div>
      </header>
    ),
    gallery:
      signedAssets.galleryUrls.length > 0 ? (
        <section
          key="gallery"
          className={`${cardRadiusClass} ${borderStyleClass} p-5 sm:p-6`}
          style={{
            backgroundColor: colors.surface,
            borderColor: `${colors.accent}33`,
          }}
        >
          <h2 className="text-lg font-bold">{theme.copy.prizeSectionTitle}</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {signedAssets.galleryUrls.map((url, idx) => (
              <div
                key={url}
                className="overflow-hidden rounded-xl border"
                style={{ borderColor: `${colors.accent}22` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`Detalle del premio ${idx + 1}`}
                  className="h-44 w-full object-cover"
                />
              </div>
            ))}
          </div>
        </section>
      ) : null,
    board: (
      <section
        key="board"
        className={`${cardRadiusClass} ${borderStyleClass} p-5 sm:p-6`}
        style={{
          backgroundColor: colors.surface,
          borderColor: `${colors.accent}33`,
        }}
      >
        <h2 className="mb-4 text-lg font-bold">Elige tus números</h2>
        <TicketBoard
          raffleId={raffle.id}
          slug={raffle.slug}
          raffleStatus={raffle.status}
          ticketPriceCop={raffle.ticketPriceCop}
          maxTicketsPerReservation={raffle.maxTicketsPerReservation}
          totalTickets={raffle.totalTickets}
          initialTickets={initialTickets}
          initialSummary={initialSummary}
          theme={theme}
          previewMode={previewMode}
        />
      </section>
    ),
    instructions: (
      <section
        key="instructions"
        className={`${cardRadiusClass} ${borderStyleClass} p-5 sm:p-6`}
        style={{
          backgroundColor: colors.surface,
          borderColor: `${colors.accent}33`,
        }}
      >
        <h2 className="text-lg font-bold">{theme.copy.instructionsTitle}</h2>
        <p
          className="mt-2 whitespace-pre-line text-sm leading-relaxed"
          style={{ color: colors.mutedText }}
        >
          {raffle.paymentInstructions}
        </p>
        <div
          className="mt-4 flex flex-wrap items-center gap-4 border-t pt-4 text-xs"
          style={{ borderColor: `${colors.accent}22`, color: colors.mutedText }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            Contacto autorizado: {raffle.contactInfo}
          </span>
          <span>Plazo máximo de pago tras reservar: {raffle.reservationTtlMinutes} minutos.</span>
        </div>
      </section>
    ),
    terms: (
      <footer
        key="terms"
        className={`${cardRadiusClass} ${borderStyleClass} p-5 sm:p-6`}
        style={{
          backgroundColor: colors.surface,
          borderColor: `${colors.accent}33`,
        }}
      >
        <div className="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck className="h-4 w-4" style={{ color: colors.accent }} aria-hidden="true" />
          Condiciones y términos aplicables
        </div>
        <p
          className="mt-2 whitespace-pre-line text-xs leading-relaxed"
          style={{ color: colors.mutedText }}
        >
          {raffle.legalTerms}
        </p>
        {raffle.legalAuthorizationRef ? (
          <p className="mt-2 text-xs font-semibold" style={{ color: colors.accent }}>
            Referencia / autorización: {raffle.legalAuthorizationRef}
          </p>
        ) : null}
      </footer>
    ),
  };

  return (
    <div
      className={`min-h-screen px-3 py-6 sm:px-6 sm:py-10 ${fontClass}`}
      style={{
        backgroundColor: colors.background,
        color: colors.text,
        backgroundImage:
          theme.decorativeMotif === "dots"
            ? `radial-gradient(${colors.accent}22 1px, transparent 1px)`
            : undefined,
        backgroundSize: theme.decorativeMotif === "dots" ? "20px 20px" : undefined,
      }}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5 sm:gap-6">
        {theme.sectionOrder.map((key) => sections[key])}
      </div>
    </div>
  );
}
