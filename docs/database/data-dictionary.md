# Data Dictionary

| Table                       | Purpose                                   | Key Columns & Constraints                                                                                                                   |
| :-------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.profiles`           | 1:1 extension of `auth.users`             | `id (PK)`, `platform_role ('SUPER_ADMIN'\|'USER')`, `is_active`                                                                             |
| `public.clients`            | Multi-tenant organizer accounts           | `id (PK)`, `slug (UNIQUE)`, `status ('ACTIVE'\|'INACTIVE')`, `contact_email`                                                                |
| `public.client_memberships` | Operator assignment per client            | `client_id`, `user_id`, `role ('CLIENT_OPERATOR')`, `is_active`, `UNIQUE(client_id, user_id)`                                               |
| `public.raffles`            | Raffle configuration & legal metadata     | `id`, `client_id`, `slug (UNIQUE)`, `ticket_price_cop`, `total_tickets`, `number_digits`, `number_start`, `status`, `UNIQUE(id, client_id)` |
| `public.raffle_themes`      | Versioned JSONB visual configurations     | `raffle_id`, `version`, `status ('DRAFT'\|'PUBLISHED'\|'ARCHIVED')`, `config_json`, `promo_config_json`                                     |
| `public.raffle_assets`      | Storage metadata & ownership registry     | `bucket`, `object_path (UNIQUE)`, `asset_kind`, `mime_type`, `byte_size <= 10MB`                                                            |
| `public.tickets`            | Pre-generated numbered tickets            | `raffle_id`, `ticket_number`, `sort_order`, `status`, `current_reservation_id`, `UNIQUE(raffle_id, ticket_number)`                          |
| `public.buyers`             | Tenant-scoped buyer contact data          | `client_id`, `full_name`, `phone_e164`, `privacy_accepted_at`, `anonymized_at`, `UNIQUE(client_id, phone_e164)`                             |
| `public.reservations`       | Buyer reservation headers & snapshots     | `raffle_id`, `buyer_id`, `reference_code`, `status`, `unit_price_cop`, `total_amount_cop`, `idempotency_key`, `request_hash`, `expires_at`  |
| `public.reservation_items`  | Per-ticket reservation history            | `reservation_id`, `ticket_id`, `status ('ACTIVE'\|'RELEASED'\|'PAID')`, partial unique active index                                         |
| `public.payments`           | Payment verification & totals             | `reservation_id`, `amount_cop`, `status ('PENDING'\|'CONFIRMED'\|'REJECTED')`, `proof_object_path`, `reviewed_by`                           |
| `public.promo_assets`       | Deduplicated generated PNG promo cards    | `raffle_id`, `theme_version`, `format`, `content_hash`, `storage_path`, `UNIQUE(raffle_id, theme_version, format, content_hash)`            |
| `public.audit_logs`         | Immutable security & business audit log   | `correlation_id`, `actor_user_id`, `actor_role`, `entity_type`, `action`, `previous_state`, `new_state`                                     |
| `public.rate_limit_buckets` | Persistent serverless rate-limit counters | `bucket_key (PK)`, `hit_count`, `window_start`, `expires_at`                                                                                |
