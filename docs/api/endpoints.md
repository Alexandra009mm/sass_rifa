# REST API Reference (`/api/v1`)

All endpoints return JSON payloads and attach `X-Correlation-Id` and `Cache-Control: no-store` on dynamic/private responses. Errors follow a standardized shape without leaking SQL or stack traces.

## Public Endpoints

| Method | Path                                         | Auth                                     | Purpose                                                    |
| :----- | :------------------------------------------- | :--------------------------------------- | :--------------------------------------------------------- |
| `GET`  | `/api/v1/health`                             | Public                                   | Liveness health check                                      |
| `GET`  | `/api/v1/public/raffles/[slug]`              | Public (Rate limited)                    | Published raffle metadata, theme config, signed media URLs |
| `GET`  | `/api/v1/public/raffles/[slug]/tickets`      | Public (Rate limited)                    | Paginated non-PII ticket availability & summary            |
| `GET`  | `/api/v1/public/raffles/[slug]/og`           | Public                                   | Dynamic `1200x630` Open Graph PNG card                     |
| `POST` | `/api/v1/public/raffles/[slug]/reservations` | Public (`Idempotency-Key`, Rate limited) | Atomic multi-ticket reservation                            |

## Auth & Operator Endpoints

| Method | Path                                | Auth                              | Purpose                                                     |
| :----- | :---------------------------------- | :-------------------------------- | :---------------------------------------------------------- |
| `POST` | `/api/v1/auth/logout`               | Session + Origin                  | Clears SSR Auth cookies                                     |
| `GET`  | `/api/v1/raffles`                   | `CLIENT_OPERATOR`                 | Lists active client's assigned raffles                      |
| `GET`  | `/api/v1/raffles/[id]/summary`      | `CLIENT_OPERATOR` / `SUPER_ADMIN` | Real inventory & COP financial totals                       |
| `GET`  | `/api/v1/raffles/[id]/reservations` | `CLIENT_OPERATOR`                 | Paginated, filterable reservations for own client           |
| `GET`  | `/api/v1/raffles/[id]/payments`     | `CLIENT_OPERATOR`                 | Paginated payments for own client                           |
| `POST` | `/api/v1/reservations/[id]/release` | `CLIENT_OPERATOR` + Origin        | Releases pending/expired reservation preserving history     |
| `POST` | `/api/v1/payments/[id]/confirm`     | `CLIENT_OPERATOR` + Origin        | Confirms pending payment atomically                         |
| `POST` | `/api/v1/payments/[id]/reject`      | `CLIENT_OPERATOR` + Origin        | Rejects payment with reason and frees reserved tickets      |
| `GET`  | `/api/v1/payments/[id]/proof`       | `CLIENT_OPERATOR`                 | Short-lived signed URL for private payment proof            |
| `POST` | `/api/v1/payments/[id]/proof`       | `CLIENT_OPERATOR` + Origin        | Uploads validated image proof to private Storage            |
| `GET`  | `/api/v1/raffles/[id]/promotions`   | `CLIENT_OPERATOR`                 | Lists generated promotional PNGs with signed URLs           |
| `POST` | `/api/v1/raffles/[id]/promotions`   | `CLIENT_OPERATOR` + Origin        | Generates/reuses `1080x1080` or `1080x1920` promotional PNG |

## Super Admin Endpoints (`SUPER_ADMIN` + MFA `AAL2`)

| Method         | Path                                       | Purpose                                                    |
| :------------- | :----------------------------------------- | :--------------------------------------------------------- |
| `GET`, `POST`  | `/api/v1/admin/clients`                    | List and create client tenants                             |
| `GET`, `PATCH` | `/api/v1/admin/clients/[id]`               | Inspect client details or activate/deactivate tenant       |
| `POST`         | `/api/v1/admin/clients/[id]/invite`        | Invite `CLIENT_OPERATOR` via Auth Admin API                |
| `PATCH`        | `/api/v1/admin/memberships/[id]`           | Activate or revoke operator membership                     |
| `GET`, `POST`  | `/api/v1/admin/raffles`                    | List all raffles and create draft raffle with tickets      |
| `GET`, `PATCH` | `/api/v1/admin/raffles/[id]`               | Inspect or update raffle settings                          |
| `POST`         | `/api/v1/admin/raffles/[id]/publish`       | Publish raffle after legal & theme checks                  |
| `POST`         | `/api/v1/admin/raffles/[id]/pause`         | Pause active raffle                                        |
| `POST`         | `/api/v1/admin/raffles/[id]/finish`        | Close raffle permanently                                   |
| `POST`         | `/api/v1/admin/raffles/[id]/archive`       | Archive paused/finished raffle                             |
| `GET`, `PUT`   | `/api/v1/admin/raffles/[id]/theme`         | Read Design Studio workspace or save draft theme           |
| `POST`         | `/api/v1/admin/raffles/[id]/theme/publish` | Publish draft theme as new immutable version               |
| `GET`, `POST`  | `/api/v1/admin/raffles/[id]/assets`        | List or upload validated visual media into private Storage |
| `GET`          | `/api/v1/admin/audit-logs`                 | Paginated audit trail                                      |
