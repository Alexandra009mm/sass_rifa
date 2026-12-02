import type { RafflePromoConfig } from "@/modules/themes/theme.schema";

export interface PromoRenderData {
  width: number;
  height: number;
  isSquare: boolean;
  headline: string;
  prizeName: string;
  formattedPrice: string;
  lotteryName: string;
  formattedDrawAt: string;
  publicUrl: string;
  organizerName: string;
  promoConfig: RafflePromoConfig;
  heroDataUrl: string | null;
  logoDataUrl: string | null;
  qrDataUrl: string | null;
}

/**
 * Pure deterministic JSX layout rendered by Next.js ImageResponse (Satori).
 * Uses flexbox exclusively for full @vercel/og runtime compatibility.
 */
export function renderPromoImageElement(data: PromoRenderData) {
  const { colors, flags, ctaText, decorativePattern } = data.promoConfig;

  return (
    <div
      style={{
        width: `${data.width}px`,
        height: `${data.height}px`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: colors.background,
        color: colors.text,
        padding: data.isSquare ? "52px" : "72px",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          {data.logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.logoDataUrl}
              alt=""
              width={64}
              height={64}
              style={{ borderRadius: "9999px", objectFit: "cover" }}
            />
          ) : null}
          <div
            style={{
              fontSize: "26px",
              fontWeight: 700,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            {data.organizerName}
          </div>
        </div>

        {flags.showPriceBadge ? (
          <div
            style={{
              display: "flex",
              backgroundColor: colors.badgeBg,
              color: colors.badgeText,
              padding: "14px 28px",
              borderRadius: "9999px",
              fontSize: "28px",
              fontWeight: 700,
            }}
          >
            {`Boleta ${data.formattedPrice}`}
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: data.isSquare ? "20px" : "28px",
          backgroundColor: colors.surface,
          borderRadius: "36px",
          border:
            decorativePattern === "frames"
              ? `3px solid ${colors.accent}`
              : `1px solid ${colors.accent}`,
          padding: data.isSquare ? "36px" : "48px",
        }}
      >
        {data.heroDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.heroDataUrl}
            alt=""
            width={data.isSquare ? 880 : 820}
            height={data.isSquare ? 310 : 540}
            style={{
              width: "100%",
              height: data.isSquare ? "310px" : "540px",
              objectFit: "cover",
              borderRadius: "24px",
            }}
          />
        ) : null}

        <div
          style={{
            fontSize: data.isSquare ? "42px" : "52px",
            fontWeight: 800,
            lineHeight: 1.14,
          }}
        >
          {data.headline}
        </div>

        <div
          style={{
            fontSize: data.isSquare ? "28px" : "34px",
            fontWeight: 700,
            color: colors.accent,
          }}
        >
          {`Premio: ${data.prizeName}`}
        </div>

        {flags.showLotteryInfo ? (
          <div style={{ fontSize: "24px", fontWeight: 500 }}>
            {`Juega con ${data.lotteryName} · ${data.formattedDrawAt}`}
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "24px",
          backgroundColor: colors.surface,
          borderRadius: "28px",
          border: `2px solid ${colors.accent}`,
          padding: "24px 32px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            maxWidth: data.qrDataUrl ? "640px" : "900px",
          }}
        >
          <div style={{ fontSize: "28px", fontWeight: 700 }}>{ctaText}</div>
          <div style={{ fontSize: "20px", color: colors.accent }}>{data.publicUrl}</div>
        </div>

        {data.qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.qrDataUrl}
            alt=""
            width={164}
            height={164}
            style={{
              borderRadius: "16px",
              border: `2px solid ${colors.accent}`,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

export interface OgRenderData {
  title: string;
  prizeName: string;
  formattedPrice: string;
  lotteryName: string;
  formattedDrawAt: string;
  slug: string;
  badgeText: string;
  colors: {
    background: string;
    surface: string;
    primary: string;
    accent: string;
    text: string;
    mutedText: string;
    buttonBg: string;
    buttonText: string;
  };
}

/**
 * Pure deterministic JSX card rendered by ImageResponse for Open Graph social previews (1200x630).
 */
export function renderOgCardElement(data: OgRenderData) {
  const { colors } = data;
  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: colors.background,
        color: colors.text,
        padding: "56px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          style={{
            backgroundColor: colors.primary,
            color: colors.text,
            padding: "10px 24px",
            borderRadius: "9999px",
            fontSize: "24px",
            fontWeight: 700,
          }}
        >
          {data.badgeText}
        </div>
        <div
          style={{
            backgroundColor: colors.buttonBg,
            color: colors.buttonText,
            padding: "12px 28px",
            borderRadius: "9999px",
            fontSize: "28px",
            fontWeight: 700,
          }}
        >
          {`Boleta ${data.formattedPrice}`}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          backgroundColor: colors.surface,
          borderRadius: "28px",
          border: `2px solid ${colors.accent}`,
          padding: "40px",
        }}
      >
        <div style={{ fontSize: "52px", fontWeight: 800, lineHeight: 1.15 }}>{data.title}</div>
        <div style={{ fontSize: "34px", fontWeight: 700, color: colors.accent }}>
          {`Premio: ${data.prizeName}`}
        </div>
        <div style={{ fontSize: "24px", color: colors.mutedText }}>
          {`${data.lotteryName} · ${data.formattedDrawAt}`}
        </div>
      </div>

      <div style={{ fontSize: "22px", fontWeight: 600, color: colors.accent }}>
        {`Reserva tus números en /r/${data.slug}`}
      </div>
    </div>
  );
}
