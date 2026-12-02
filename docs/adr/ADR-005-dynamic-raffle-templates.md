# ADR-005: Dynamic Raffle Templates

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Each raffle needs an independent visual identity tailored to the organizer's brand reference without creating per-client HTML repositories or introducing XSS/CSS-injection risks.

## Alternatives Considered

1. **Storing custom HTML/CSS/JS per raffle**: Rejected immediately due to Stored XSS, maintenance fragility, and CSP violations.
2. **Per-client deployments or branches**: Rejected because the platform must operate from a single repository and deployment.

## Decision

Store structured visual configurations as `JSONB` in `public.raffle_themes`, strictly validated by `raffleThemeConfigSchema` and `rafflePromoConfigSchema` (Zod allowlisted templates, layout variants, font presets, `#RRGGBB` colors, section ordering, and verified Storage paths). Render pages declaratively via `RafflePublicRenderer` with `DRAFT` vs `PUBLISHED` versioning.

## Consequences

- Safe live mobile/desktop preview in the Design Studio without affecting published raffles until explicitly published.
- New visual styles are added cleanly as safe component variants in React without touching reservation or payment logic.
