# ADR-007: Deterministic Promotional Image Generation

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

`CLIENT_OPERATOR` users need one-click generation and download of social media assets (`1080x1080` square posts and `1080x1920` vertical stories) reflecting real published raffle data without paid AI image APIs.

## Alternatives Considered

1. **External AI generation APIs**: Violates zero-cost constraint and produces non-deterministic/hallucinated prices, dates, or QR codes.
2. **Headless Chromium screenshot rendering**: Heavy serverless binary footprint incompatible with lightweight Vercel deployments.

## Decision

Use Next.js built-in **`ImageResponse`** (`next/og`) paired with local **`qrcode`** data URL generation (`src/modules/promotions/promotion.service.ts` & `promo-template.tsx`), reading private hero/logo PNG/JPEG images directly via Supabase Storage server SDK and persisting deduplicated PNGs in the private `promotions` bucket keyed by `UNIQUE (raffle_id, theme_version, format, content_hash)`.

## Consequences

- Deterministic, zero-cost artwork rendered natively on Vercel Node.js runtime.
- Identical raffle/theme/format configurations reuse the existing Storage asset rather than duplicating files.
- Satori layout uses flexbox-only constraints and PNG/JPEG source photos to ensure reliable rendering.

## Promotion Generation Flow

```mermaid
sequenceDiagram
  actor Op as CLIENT_OPERATOR
  participant API as POST /api/v1/raffles/[id]/promotions
  participant Svc as promotion.service.ts
  participant DB as PostgreSQL (promo_assets)
  participant STG as Supabase Storage (promotions)

  Op->>API: Request format (SQUARE_1080 | STORY_1080_1920)
  API->>Svc: Verify active operator & published raffle/theme
  Svc->>Svc: Compute contentHash (raffle + themeVersion + format)
  Svc->>DB: Check existing (raffleId, themeVersion, format, contentHash)
  alt Cache hit
    Svc->>STG: Create signed download URL
    Svc-->>Op: 200 OK (reused: true)
  else Cache miss
    Svc->>STG: Download private hero/logo PNG/JPEG
    Svc->>Svc: Render ImageResponse + local QR PNG
    Svc->>STG: Upload PNG to promotions bucket
    Svc->>DB: Insert promo_assets + audit_logs
    Svc-->>Op: 201 Created + signed download URL
  end
```
