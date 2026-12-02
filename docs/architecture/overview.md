# Architecture Overview

Sortia uses a **Feature-Oriented Modular Monolith** built on Next.js 16 App Router, TypeScript (`strict: true`), Drizzle ORM, and Supabase.

## Architectural Layers

1. **Presentation Layer (`src/app/`, `src/components/`)**:
   - Server Components read directly from domain services without internal HTTP hops.
   - Client Components (`TicketBoard`, `DesignStudio`, `ClientsManager`, `ReservationsManager`, `PaymentsManager`, `PromoGenerator`) handle interactive state, React Hook Form + Zod validation, and Realtime subscriptions.
   - `RafflePublicRenderer` renders declarative themes from validated JSONB configurations without executing user HTML, CSS, or JavaScript.
2. **Application Layer (`src/app/api/v1/`, `src/proxy.ts`)**:
   - `src/proxy.ts` refreshes SSR session cookies and performs early UX redirects on `/admin`, `/dashboard`, and `/mfa`.
   - Versioned REST endpoints validate input schemas with Zod, enforce payload limits, verify CSRF/Origin headers, apply PostgreSQL-backed rate limits, verify actor authorization, invoke domain services, and map exceptions via `toErrorResponse`.
3. **Domain & Services Layer (`src/modules/`, `src/shared/domain/`)**:
   - Encapsulates business rules (`RN-01` to `RN-25`), centralized state machine transitions, transactional orchestration, COP integer calculations, and audit emission.
4. **Infrastructure Layer (`src/infrastructure/`)**:
   - `client.ts` manages the `postgres` driver (`prepare: false` for Supavisor transaction pooling) and wraps every query in `withAuthenticatedRls`, `withAnonRls`, or `withServerExecutor`.
   - Supabase clients isolate browser, SSR cookie server, proxy, and server-only `service_role` admin responsibilities.

## High-Level Component Architecture

```mermaid
flowchart TB
  subgraph EdgeAndRouting["Routing & Proxy"]
    PROXY["src/proxy.ts"]
    API["/api/v1/* Route Handlers"]
    RSC["App Router Pages & Layouts"]
  end

  subgraph DomainModules["Domain Services (src/modules/*)"]
    AUTH["auth"]
    CLI["clients"]
    RAF["raffles"]
    THM["themes"]
    TCK["tickets"]
    RES["reservations"]
    PAY["payments"]
    PRM["promotions"]
    REP["reporting"]
    AUD["audit"]
  end

  subgraph DataLayer["Persistence & Storage"]
    DRZ["Drizzle ORM + app_executor (NOBYPASSRLS)"]
    RPCS["private.* SECURITY DEFINER RPCs"]
    BUCKETS["Private Buckets (raffle-assets, promotions, payment-proofs, design-references)"]
  end

  PROXY --> RSC
  RSC --> AUTH
  API --> AUTH
  RSC --> DomainModules
  API --> DomainModules
  AUTH --> DRZ
  CLI --> DRZ
  RAF --> DRZ
  THM --> DRZ
  THM --> BUCKETS
  TCK --> DRZ
  RES --> RPCS
  RES --> DRZ
  PAY --> DRZ
  PAY --> BUCKETS
  PRM --> DRZ
  PRM --> BUCKETS
  REP --> DRZ
  AUD --> DRZ
```
