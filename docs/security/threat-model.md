# Threat Model

## Assets to Protect

1. **Buyer PII** (`buyers.full_name`, `phone_e164`, `email`).
2. **Financial Integrity** (`reservations.total_amount_cop`, `payments.status`, `tickets.status`).
3. **Tenant Separation** (Client A vs. Client B raffles, reservations, payments, and promo assets).
4. **Platform Administrative Control** (`profiles.platform_role`, `raffles` pricing/configuration, `raffle_themes`).
5. **Private Storage Objects** (`payment-proofs`, `design-references`, draft `raffle-assets`).

## Threats & Implemented Mitigations

| Threat                          | Vector                                                                             | Control Implemented                                                                                                                      | Residual Risk                                     |
| :------------------------------ | :--------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| Cross-tenant IDOR / BOLA        | Manipulating `raffleId`, `paymentId`, or `reservationId`                           | Composite tenant FKs, server `clientIds` checks, PostgreSQL RLS `is_active_client_operator(client_id)`.                                  | Low (verified by `pgTAP` & multi-tenant tests).   |
| Privilege Escalation            | Calling `/api/v1/admin/*` as `CLIENT_OPERATOR` or editing `profiles.platform_role` | `requireSuperAdmin()` (`AAL2`), `REVOKE UPDATE (platform_role, is_active)`, trigger ignores `user_metadata`.                             | Low.                                              |
| Race Condition / Double Booking | Simultaneous public requests for the same ticket                                   | `FOR SHARE` on raffle, ascending `sort_order` `FOR UPDATE` on tickets, partial unique index `uq_reservation_items_single_active_ticket`. | Low.                                              |
| Duplicate Reservations on Retry | Network retries or double-clicks                                                   | Mandatory `Idempotency-Key` + `request_hash` + `pg_advisory_xact_lock` + `UNIQUE (raffle_id, idempotency_key)`.                          | Low.                                              |
| Inventory Hoarding / Bot Spam   | Automated public reservation floods                                                | PostgreSQL `rate_limit_buckets` per `(slug, ip)` and `(ip)`, max tickets cap (`<= 20`), TTL expiration.                                  | Medium without CAPTCHA under distributed botnets. |
| Stored XSS / CSS Injection      | Custom raffle themes or filenames                                                  | Zod-validated design tokens only (`#RRGGBB`, allowlisted enums); no raw HTML/CSS/JS; React auto-escaping.                                | Low.                                              |
| Malicious File Upload           | Uploading SVG/HTML/scripts disguised as PNG/JPEG                                   | Magic-byte binary inspection (`detectImageMimeFromBytes`), 10 MB limit, UUID filenames, private buckets.                                 | Low.                                              |
| Pooler RLS Identity Leak        | Supavisor transaction mode reusing DB connections                                  | `SET LOCAL ROLE` + `set_config(..., true)` strictly inside `db.transaction()`.                                                           | Low.                                              |
