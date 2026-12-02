import { z } from "zod";

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser un código hexadecimal válido (#RRGGBB).");

const safeStoragePathSchema = z
  .string()
  .trim()
  .regex(
    /^clients\/[0-9a-f-]{36}\/raffles\/[0-9a-f-]{36}\/(assets|references)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/,
    "Ruta de archivo multimedia no autorizada.",
  );

export const TEMPLATE_KEYS = ["editorial-clean", "bold-showcase", "minimal-card"] as const;
export const FONT_PRESETS = [
  "plus-jakarta",
  "dm-sans",
  "playfair-jakarta",
  "space-grotesk",
] as const;
export const HEADER_VARIANTS = ["centered", "split-hero", "banner-compact"] as const;
export const BUTTON_VARIANTS = ["pill", "rounded", "square-sharp"] as const;
export const BOARD_VARIANTS = ["grid-compact", "grid-elevated", "tiles-bordered"] as const;
export const BORDER_VARIANTS = ["hairline", "solid", "none"] as const;
export const DECORATIVE_MOTIFS = ["none", "dots", "frames", "confetti-subtle"] as const;
export const SECTION_KEYS = ["hero", "gallery", "board", "instructions", "terms"] as const;

export const raffleThemeConfigSchema = z.object({
  templateKey: z.enum(TEMPLATE_KEYS).default("editorial-clean"),
  fontPreset: z.enum(FONT_PRESETS).default("plus-jakarta"),
  headerVariant: z.enum(HEADER_VARIANTS).default("split-hero"),
  buttonVariant: z.enum(BUTTON_VARIANTS).default("pill"),
  boardVariant: z.enum(BOARD_VARIANTS).default("grid-elevated"),
  borderVariant: z.enum(BORDER_VARIANTS).default("hairline"),
  decorativeMotif: z.enum(DECORATIVE_MOTIFS).default("frames"),
  colors: z.object({
    background: hexColorSchema.default("#FDF6DD"),
    surface: hexColorSchema.default("#FFFFFF"),
    primary: hexColorSchema.default("#BAD29E"),
    accent: hexColorSchema.default("#424F35"),
    text: hexColorSchema.default("#1E1B1A"),
    mutedText: hexColorSchema.default("#524D48"),
    buttonBg: hexColorSchema.default("#1E1B1A"),
    buttonText: hexColorSchema.default("#FDF6DD"),
    availableBg: hexColorSchema.default("#FFFFFF"),
    reservedBg: hexColorSchema.default("#FCF0CC"),
    paidBg: hexColorSchema.default("#E4EFDA"),
  }),
  copy: z.object({
    heroBadgeText: z.string().trim().min(2).max(50).default("Sorteo oficial"),
    ctaLabel: z.string().trim().min(2).max(40).default("Reservar números"),
    prizeSectionTitle: z.string().trim().min(2).max(60).default("Sobre el premio"),
    instructionsTitle: z.string().trim().min(2).max(60).default("Cómo pagar tu reserva"),
  }),
  sectionOrder: z
    .array(z.enum(SECTION_KEYS))
    .min(4)
    .max(5)
    .refine((items) => new Set(items).size === items.length, {
      message: "Las secciones no pueden repetirse.",
    })
    .default(["hero", "gallery", "board", "instructions", "terms"]),
  flags: z.object({
    showProgressBar: z.boolean().default(true),
    showCountdown: z.boolean().default(true),
    showAvailabilityCounter: z.boolean().default(true),
  }),
  assets: z.object({
    coverAssetPath: safeStoragePathSchema.nullable().default(null),
    logoAssetPath: safeStoragePathSchema.nullable().default(null),
    galleryAssetPaths: z.array(safeStoragePathSchema).max(6).default([]),
  }),
});

export const rafflePromoConfigSchema = z.object({
  organizerDisplayName: z.string().trim().max(80).default(""),
  headlineOverride: z.string().trim().max(90).default(""),
  ctaText: z.string().trim().min(2).max(50).default("Escanea el QR y elige tu número"),
  decorativePattern: z.enum(["none", "frames", "dots"]).default("frames"),
  colors: z.object({
    background: hexColorSchema.default("#BAD29E"),
    surface: hexColorSchema.default("#FDF6DD"),
    accent: hexColorSchema.default("#424F35"),
    text: hexColorSchema.default("#1E1B1A"),
    badgeBg: hexColorSchema.default("#1E1B1A"),
    badgeText: hexColorSchema.default("#FDF6DD"),
  }),
  flags: z.object({
    showPriceBadge: z.boolean().default(true),
    showLotteryInfo: z.boolean().default(true),
    showQrCode: z.boolean().default(true),
  }),
  assets: z.object({
    heroAssetPath: safeStoragePathSchema.nullable().default(null),
    logoAssetPath: safeStoragePathSchema.nullable().default(null),
  }),
});

export type RaffleThemeConfig = z.infer<typeof raffleThemeConfigSchema>;
export type RafflePromoConfig = z.infer<typeof rafflePromoConfigSchema>;

export const DEFAULT_RAFFLE_THEME_CONFIG: RaffleThemeConfig = raffleThemeConfigSchema.parse({
  colors: {},
  copy: {},
  flags: {},
  assets: {},
});

export const DEFAULT_RAFFLE_PROMO_CONFIG: RafflePromoConfig = rafflePromoConfigSchema.parse({
  colors: {},
  flags: {},
  assets: {},
});
