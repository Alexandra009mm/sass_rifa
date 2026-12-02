-- Migration 0001: Dedicated runtime role, core enums, normalized tables, constraints, and indexes.
-- Note: Supabase CLI (`supabase/migrations`) is the single source of truth for schema changes.

-- 1. Create dedicated private schema for internal security helpers and RPCs (never exposed via PostgREST).
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;

-- 2. Create least-privilege runtime role for Drizzle ORM server queries (NEVER BYPASSRLS).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_executor') THEN
    CREATE ROLE app_executor
      WITH LOGIN
      PASSWORD 'app_executor_local_dev_password'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO app_executor, anon, authenticated;
GRANT USAGE ON SCHEMA private TO app_executor;
GRANT anon, authenticated TO app_executor;

-- 3. Core domain enumerations (Spanish labels live strictly in the UI layer).
CREATE TYPE public.platform_role AS ENUM ('SUPER_ADMIN', 'USER');
CREATE TYPE public.client_status AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE public.membership_role AS ENUM ('CLIENT_OPERATOR');
CREATE TYPE public.raffle_status AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'FINISHED', 'ARCHIVED');
CREATE TYPE public.theme_status AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE public.ticket_status AS ENUM ('AVAILABLE', 'RESERVED', 'PAID');
CREATE TYPE public.reservation_status AS ENUM ('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED');
CREATE TYPE public.reservation_item_status AS ENUM ('ACTIVE', 'RELEASED', 'PAID');
CREATE TYPE public.payment_status AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
CREATE TYPE public.promo_format AS ENUM ('SQUARE_1080', 'STORY_1080_1920');
CREATE TYPE public.asset_kind AS ENUM ('PRIZE', 'COVER', 'REFERENCE', 'LOGO', 'PAYMENT_PROOF');

-- 4. Shared timestamp trigger function with locked search_path.
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 5. Profiles (1:1 with auth.users, platform_role controlled strictly server-side).
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  platform_role public.platform_role NOT NULL DEFAULT 'USER',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 6. Clients (Multi-tenant isolation root).
CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  status public.client_status NOT NULL DEFAULT 'ACTIVE',
  contact_email text NOT NULL CHECK (char_length(btrim(contact_email)) BETWEEN 5 AND 254),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(btrim(contact_phone)) BETWEEN 7 AND 25),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_clients_status ON public.clients(status);

CREATE TRIGGER trg_clients_updated_at
BEFORE UPDATE ON public.clients
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 7. Client memberships (maps authenticated users to tenant operator access).
CREATE TABLE public.client_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  role public.membership_role NOT NULL DEFAULT 'CLIENT_OPERATOR',
  is_active boolean NOT NULL DEFAULT true,
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_client_memberships_client_user UNIQUE (client_id, user_id)
);

CREATE INDEX idx_client_memberships_user_active ON public.client_memberships(user_id, is_active);
CREATE INDEX idx_client_memberships_client_active ON public.client_memberships(client_id, is_active);

CREATE TRIGGER trg_client_memberships_updated_at
BEFORE UPDATE ON public.client_memberships
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 8. Raffles (each raffle belongs to exactly one client; composite unique supports strict tenant FKs).
CREATE TABLE public.raffles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 80),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 160),
  prize_name text NOT NULL CHECK (char_length(btrim(prize_name)) BETWEEN 3 AND 160),
  prize_description text NOT NULL DEFAULT '',
  ticket_price_cop integer NOT NULL CHECK (ticket_price_cop >= 1000 AND ticket_price_cop <= 50000000),
  total_tickets integer NOT NULL CHECK (total_tickets >= 10 AND total_tickets <= 10000),
  number_digits smallint NOT NULL CHECK (number_digits BETWEEN 2 AND 4),
  number_start integer NOT NULL DEFAULT 0 CHECK (number_start IN (0, 1)),
  max_tickets_per_reservation smallint NOT NULL DEFAULT 10 CHECK (max_tickets_per_reservation BETWEEN 1 AND 20),
  reservation_ttl_minutes integer NOT NULL DEFAULT 30 CHECK (reservation_ttl_minutes BETWEEN 10 AND 4320),
  lottery_name text NOT NULL CHECK (char_length(btrim(lottery_name)) BETWEEN 2 AND 120),
  draw_at timestamptz NOT NULL,
  payment_instructions text NOT NULL DEFAULT '',
  legal_terms text NOT NULL DEFAULT '',
  legal_authorization_ref text NOT NULL DEFAULT '',
  contact_info text NOT NULL DEFAULT '',
  status public.raffle_status NOT NULL DEFAULT 'DRAFT',
  published_theme_version integer,
  published_at timestamptz,
  finished_at timestamptz,
  archived_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_raffles_id_client UNIQUE (id, client_id)
);

CREATE INDEX idx_raffles_client_status ON public.raffles(client_id, status);
CREATE INDEX idx_raffles_status ON public.raffles(status);

CREATE TRIGGER trg_raffles_updated_at
BEFORE UPDATE ON public.raffles
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 9. Versioned raffle themes (JSONB strictly validated by Zod; zero raw HTML/CSS/JS execution).
CREATE TABLE public.raffle_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  status public.theme_status NOT NULL DEFAULT 'DRAFT',
  template_key text NOT NULL CHECK (char_length(btrim(template_key)) BETWEEN 2 AND 64),
  config_json jsonb NOT NULL,
  promo_config_json jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_raffle_themes_raffle_client
    FOREIGN KEY (raffle_id, client_id) REFERENCES public.raffles(id, client_id) ON DELETE RESTRICT,
  CONSTRAINT uq_raffle_themes_raffle_version UNIQUE (raffle_id, version)
);

CREATE UNIQUE INDEX uq_raffle_themes_single_draft
  ON public.raffle_themes(raffle_id)
  WHERE status = 'DRAFT';

CREATE UNIQUE INDEX uq_raffle_themes_single_published
  ON public.raffle_themes(raffle_id)
  WHERE status = 'PUBLISHED';

CREATE INDEX idx_raffle_themes_client_raffle ON public.raffle_themes(client_id, raffle_id);

CREATE TRIGGER trg_raffle_themes_updated_at
BEFORE UPDATE ON public.raffle_themes
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 10. Media asset registry for Storage ownership enforcement and orphan cleanup.
CREATE TABLE public.raffle_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('raffle-assets', 'promotions', 'payment-proofs', 'design-references')),
  object_path text NOT NULL UNIQUE,
  asset_kind public.asset_kind NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_raffle_assets_raffle_client
    FOREIGN KEY (raffle_id, client_id) REFERENCES public.raffles(id, client_id) ON DELETE RESTRICT
);

CREATE INDEX idx_raffle_assets_raffle_kind ON public.raffle_assets(raffle_id, asset_kind);

-- 11. Tickets (pre-generated deterministic numbers per raffle).
CREATE TABLE public.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  ticket_number varchar(8) NOT NULL,
  sort_order integer NOT NULL CHECK (sort_order >= 0),
  status public.ticket_status NOT NULL DEFAULT 'AVAILABLE',
  current_reservation_id uuid,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_tickets_raffle_client
    FOREIGN KEY (raffle_id, client_id) REFERENCES public.raffles(id, client_id) ON DELETE RESTRICT,
  CONSTRAINT uq_tickets_raffle_number UNIQUE (raffle_id, ticket_number),
  CONSTRAINT uq_tickets_raffle_sort UNIQUE (raffle_id, sort_order),
  CONSTRAINT uq_tickets_id_raffle_client UNIQUE (id, raffle_id, client_id)
);

CREATE INDEX idx_tickets_raffle_status_sort ON public.tickets(raffle_id, status, sort_order);

CREATE TRIGGER trg_tickets_updated_at
BEFORE UPDATE ON public.tickets
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 12. Buyers (strictly scoped to a single client_id; never shared across tenants).
CREATE TABLE public.buyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text CHECK (email IS NULL OR char_length(btrim(email)) BETWEEN 5 AND 254),
  privacy_accepted_at timestamptz NOT NULL,
  anonymized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_buyers_id_client UNIQUE (id, client_id),
  CONSTRAINT uq_buyers_client_phone UNIQUE (client_id, phone_e164)
);

CREATE INDEX idx_buyers_client_id ON public.buyers(client_id);

CREATE TRIGGER trg_buyers_updated_at
BEFORE UPDATE ON public.buyers
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 13. Reservations (historical prices snapshotted; never deleted on release/expiration).
CREATE TABLE public.reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  buyer_id uuid NOT NULL,
  reference_code varchar(20) NOT NULL,
  status public.reservation_status NOT NULL DEFAULT 'PENDING',
  ticket_count integer NOT NULL CHECK (ticket_count > 0),
  unit_price_cop integer NOT NULL CHECK (unit_price_cop > 0),
  total_amount_cop integer NOT NULL CHECK (total_amount_cop = ticket_count * unit_price_cop),
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  confirmed_at timestamptz,
  released_at timestamptz,
  release_reason text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_reservations_raffle_client
    FOREIGN KEY (raffle_id, client_id) REFERENCES public.raffles(id, client_id) ON DELETE RESTRICT,
  CONSTRAINT fk_reservations_buyer_client
    FOREIGN KEY (buyer_id, client_id) REFERENCES public.buyers(id, client_id) ON DELETE RESTRICT,
  CONSTRAINT uq_reservations_raffle_idempotency UNIQUE (raffle_id, idempotency_key),
  CONSTRAINT uq_reservations_raffle_reference UNIQUE (raffle_id, reference_code),
  CONSTRAINT uq_reservations_id_raffle_client UNIQUE (id, raffle_id, client_id)
);

CREATE INDEX idx_reservations_raffle_status_expires ON public.reservations(raffle_id, status, expires_at);
CREATE INDEX idx_reservations_client_created ON public.reservations(client_id, created_at DESC);

CREATE TRIGGER trg_reservations_updated_at
BEFORE UPDATE ON public.reservations
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 14. Reservation items (partial unique index physically guarantees a ticket has at most one active/paid allocation).
CREATE TABLE public.reservation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL,
  ticket_id uuid NOT NULL,
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  ticket_number varchar(8) NOT NULL,
  unit_price_cop integer NOT NULL CHECK (unit_price_cop > 0),
  status public.reservation_item_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_reservation_items_reservation
    FOREIGN KEY (reservation_id, raffle_id, client_id)
    REFERENCES public.reservations(id, raffle_id, client_id) ON DELETE RESTRICT,
  CONSTRAINT fk_reservation_items_ticket
    FOREIGN KEY (ticket_id, raffle_id, client_id)
    REFERENCES public.tickets(id, raffle_id, client_id) ON DELETE RESTRICT,
  CONSTRAINT uq_reservation_items_res_ticket UNIQUE (reservation_id, ticket_id)
);

CREATE UNIQUE INDEX uq_reservation_items_single_active_ticket
  ON public.reservation_items(ticket_id)
  WHERE status IN ('ACTIVE', 'PAID');

CREATE INDEX idx_reservation_items_reservation ON public.reservation_items(reservation_id);

-- 15. Payments (full payment per reservation; partial unique index blocks double counting).
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL,
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  amount_cop integer NOT NULL CHECK (amount_cop > 0),
  status public.payment_status NOT NULL DEFAULT 'PENDING',
  payment_method_label text,
  proof_object_path text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_payments_reservation
    FOREIGN KEY (reservation_id, raffle_id, client_id)
    REFERENCES public.reservations(id, raffle_id, client_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_payments_single_confirmed_per_reservation
  ON public.payments(reservation_id)
  WHERE status = 'CONFIRMED';

CREATE UNIQUE INDEX uq_payments_single_pending_per_reservation
  ON public.payments(reservation_id)
  WHERE status = 'PENDING';

CREATE INDEX idx_payments_raffle_status ON public.payments(raffle_id, status);
CREATE INDEX idx_payments_client_created ON public.payments(client_id, created_at DESC);

CREATE TRIGGER trg_payments_updated_at
BEFORE UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- 16. Promotional assets (deduplicated deterministic Storage entries).
CREATE TABLE public.promo_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL,
  client_id uuid NOT NULL,
  theme_version integer NOT NULL CHECK (theme_version >= 1),
  format public.promo_format NOT NULL,
  content_hash text NOT NULL,
  storage_bucket text NOT NULL DEFAULT 'promotions',
  storage_path text NOT NULL UNIQUE,
  generated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT fk_promo_assets_raffle_client
    FOREIGN KEY (raffle_id, client_id) REFERENCES public.raffles(id, client_id) ON DELETE RESTRICT,
  CONSTRAINT uq_promo_assets_dedup UNIQUE (raffle_id, theme_version, format, content_hash)
);

-- 17. Audit logs (strictly append-only; immutable for application roles).
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correlation_id text NOT NULL,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_role text NOT NULL,
  client_id uuid REFERENCES public.clients(id) ON DELETE RESTRICT,
  raffle_id uuid REFERENCES public.raffles(id) ON DELETE RESTRICT,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  action text NOT NULL,
  previous_state jsonb,
  new_state jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_client_created ON public.audit_logs(client_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- Immutability guard on audit_logs even against accidental updates.
CREATE OR REPLACE FUNCTION private.prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs records are immutable and cannot be modified or deleted';
END;
$$;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION private.prevent_audit_mutation();

-- 18. Persistent PostgreSQL rate limiting table (serverless-safe without external Redis).
CREATE TABLE public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL CHECK (hit_count >= 0),
  window_start timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX idx_rate_limit_buckets_expires ON public.rate_limit_buckets(expires_at);

-- 19. Auth user sync trigger: always creates USER profile (never trusts mutable user_metadata for roles).
CREATE OR REPLACE FUNCTION private.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text;
BEGIN
  v_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(COALESCE(NEW.email, 'usuario'), '@', 1),
    'Usuario'
  );

  INSERT INTO public.profiles (id, full_name, platform_role, is_active)
  VALUES (NEW.id, left(v_name, 120), 'USER', true)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.handle_new_auth_user();
