-- Migration 0002: Security helper functions, Row-Level Security (RLS) policies, column grants, Realtime, and Storage buckets.

-- 1. Security helper functions in private schema (locked search_path, never exposed to anon).
CREATE OR REPLACE FUNCTION private.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.platform_role = 'SUPER_ADMIN'
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_active_client_operator(p_client_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.client_memberships cm ON cm.user_id = p.id
    JOIN public.clients c ON c.id = cm.client_id
    WHERE p.id = auth.uid()
      AND p.is_active = true
      AND cm.client_id = p_client_id
      AND cm.role = 'CLIENT_OPERATOR'
      AND cm.is_active = true
      AND c.status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION private.is_public_raffle(p_raffle_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.raffles r
    JOIN public.clients c ON c.id = r.client_id
    WHERE r.id = p_raffle_id
      AND c.status = 'ACTIVE'
      AND r.status IN ('PUBLISHED', 'PAUSED', 'FINISHED')
  );
$$;

REVOKE ALL ON FUNCTION private.is_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_client_operator(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_public_raffle(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated, app_executor;
GRANT EXECUTE ON FUNCTION private.is_active_client_operator(uuid) TO authenticated, app_executor;
GRANT EXECUTE ON FUNCTION private.is_public_raffle(uuid) TO anon, authenticated, app_executor;

-- 2. Persistent PostgreSQL rate-limiting primitive (used solely by server runtime via app_executor).
CREATE OR REPLACE FUNCTION private.consume_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS TABLE(allowed boolean, current_hits integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_window interval := make_interval(secs => p_window_seconds);
  v_hits integer;
  v_expires timestamptz;
BEGIN
  IF p_max_hits <= 0 OR p_window_seconds <= 0 THEN
    RAISE EXCEPTION 'Invalid rate limit configuration';
  END IF;

  INSERT INTO public.rate_limit_buckets (bucket_key, hit_count, window_start, expires_at)
  VALUES (p_bucket_key, 1, v_now, v_now + v_window)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN 1
      ELSE public.rate_limit_buckets.hit_count + 1
    END,
    window_start = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now
      ELSE public.rate_limit_buckets.window_start
    END,
    expires_at = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now + v_window
      ELSE public.rate_limit_buckets.expires_at
    END
  RETURNING hit_count, expires_at INTO v_hits, v_expires;

  RETURN QUERY SELECT (v_hits <= p_max_hits), v_hits, v_expires;
END;
$$;

REVOKE ALL ON FUNCTION private.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.consume_rate_limit(text, integer, integer) TO app_executor;

-- 3. Enable RLS on all tables in public schema.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raffles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raffle_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raffle_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- 4. Revoke default overly broad privileges and enforce least-privilege table/column grants.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- profiles: users can read own profile; SUPER_ADMIN reads all; users may only update full_name.
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR private.is_super_admin());

CREATE POLICY profiles_update_own_name ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND is_active = true)
  WITH CHECK (id = auth.uid());

-- clients: SUPER_ADMIN full access; CLIENT_OPERATOR read-only on own active client.
GRANT SELECT, INSERT, UPDATE ON public.clients TO authenticated;

CREATE POLICY clients_admin_all ON public.clients
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY clients_operator_select_own ON public.clients
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(id));

-- client_memberships: SUPER_ADMIN manages; operator can read own active membership.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_memberships TO authenticated;

CREATE POLICY memberships_admin_all ON public.client_memberships
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY memberships_operator_select_own ON public.client_memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND is_active = true);

-- raffles: anon gets safe public columns ONLY for PUBLISHED/PAUSED/FINISHED of ACTIVE clients.
-- CLIENT_OPERATOR can read own client's raffles, NEVER mutate configuration/prices/prizes.
GRANT SELECT (
  id, slug, title, prize_name, prize_description, ticket_price_cop,
  total_tickets, number_digits, number_start, max_tickets_per_reservation,
  reservation_ttl_minutes, lottery_name, draw_at, payment_instructions,
  legal_terms, legal_authorization_ref, contact_info, status,
  published_theme_version, published_at, finished_at, updated_at
) ON public.raffles TO anon;
GRANT SELECT, INSERT, UPDATE ON public.raffles TO authenticated;

CREATE POLICY raffles_anon_public_select ON public.raffles
  FOR SELECT TO anon
  USING (private.is_public_raffle(id));

CREATE POLICY raffles_admin_all ON public.raffles
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY raffles_operator_select_own ON public.raffles
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

-- raffle_themes: anon sees only PUBLISHED themes of public raffles; only SUPER_ADMIN can mutate.
GRANT SELECT (
  id, raffle_id, version, status, template_key, config_json, promo_config_json, published_at, updated_at
) ON public.raffle_themes TO anon;
GRANT SELECT, INSERT, UPDATE ON public.raffle_themes TO authenticated;

CREATE POLICY raffle_themes_anon_published_select ON public.raffle_themes
  FOR SELECT TO anon
  USING (status = 'PUBLISHED' AND private.is_public_raffle(raffle_id));

CREATE POLICY raffle_themes_admin_all ON public.raffle_themes
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY raffle_themes_operator_select_published ON public.raffle_themes
  FOR SELECT TO authenticated
  USING (status = 'PUBLISHED' AND private.is_active_client_operator(client_id));

-- raffle_assets: never accessible directly to anon; SUPER_ADMIN manages visual assets,
-- operator may read non-reference assets and upload payment proofs for their client.
GRANT SELECT, INSERT, DELETE ON public.raffle_assets TO authenticated;

CREATE POLICY raffle_assets_admin_all ON public.raffle_assets
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY raffle_assets_operator_select ON public.raffle_assets
  FOR SELECT TO authenticated
  USING (
    asset_kind <> 'REFERENCE'
    AND private.is_active_client_operator(client_id)
  );

CREATE POLICY raffle_assets_operator_insert_proof ON public.raffle_assets
  FOR INSERT TO authenticated
  WITH CHECK (
    asset_kind = 'PAYMENT_PROOF'
    AND bucket = 'payment-proofs'
    AND uploaded_by = auth.uid()
    AND private.is_active_client_operator(client_id)
  );

-- tickets: anon only reads non-PII availability columns for public raffles.
GRANT SELECT (id, raffle_id, ticket_number, sort_order, status, updated_at) ON public.tickets TO anon;
GRANT SELECT, INSERT, DELETE ON public.tickets TO authenticated;
GRANT UPDATE (status, current_reservation_id, updated_at) ON public.tickets TO authenticated;

CREATE POLICY tickets_anon_public_select ON public.tickets
  FOR SELECT TO anon
  USING (private.is_public_raffle(raffle_id));

CREATE POLICY tickets_admin_select_insert_update ON public.tickets
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY tickets_admin_delete_draft_only ON public.tickets
  FOR DELETE TO authenticated
  USING (
    private.is_super_admin()
    AND EXISTS (
      SELECT 1 FROM public.raffles r
      WHERE r.id = tickets.raffle_id AND r.status = 'DRAFT'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.reservations res
      WHERE res.raffle_id = tickets.raffle_id
    )
  );

CREATE POLICY tickets_operator_select_own ON public.tickets
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

CREATE POLICY tickets_operator_update_own ON public.tickets
  FOR UPDATE TO authenticated
  USING (private.is_active_client_operator(client_id))
  WITH CHECK (private.is_active_client_operator(client_id));

-- buyers: completely closed to anon; scoped strictly by client_id.
GRANT SELECT, UPDATE (full_name, phone_e164, email, anonymized_at) ON public.buyers TO authenticated;

CREATE POLICY buyers_admin_select_update ON public.buyers
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY buyers_operator_select_own ON public.buyers
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

-- reservations: completely closed to anon; operator can read and update operational status columns only.
GRANT SELECT ON public.reservations TO authenticated;
GRANT UPDATE (status, confirmed_at, released_at, release_reason, updated_at) ON public.reservations TO authenticated;

CREATE POLICY reservations_admin_select ON public.reservations
  FOR SELECT TO authenticated
  USING (private.is_super_admin());

CREATE POLICY reservations_operator_select_own ON public.reservations
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

CREATE POLICY reservations_operator_update_own ON public.reservations
  FOR UPDATE TO authenticated
  USING (private.is_active_client_operator(client_id))
  WITH CHECK (private.is_active_client_operator(client_id));

-- reservation_items: completely closed to anon; operator can read and update item status during confirm/release.
GRANT SELECT ON public.reservation_items TO authenticated;
GRANT UPDATE (status) ON public.reservation_items TO authenticated;

CREATE POLICY reservation_items_admin_select ON public.reservation_items
  FOR SELECT TO authenticated
  USING (private.is_super_admin());

CREATE POLICY reservation_items_operator_select_own ON public.reservation_items
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

CREATE POLICY reservation_items_operator_update_own ON public.reservation_items
  FOR UPDATE TO authenticated
  USING (private.is_active_client_operator(client_id))
  WITH CHECK (private.is_active_client_operator(client_id));

-- payments: completely closed to anon; NEVER deletable; operator updates review columns only.
GRANT SELECT ON public.payments TO authenticated;
GRANT UPDATE (status, payment_method_label, proof_object_path, reviewed_by, reviewed_at, rejection_reason, updated_at) ON public.payments TO authenticated;

CREATE POLICY payments_admin_select ON public.payments
  FOR SELECT TO authenticated
  USING (private.is_super_admin());

CREATE POLICY payments_operator_select_own ON public.payments
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

CREATE POLICY payments_operator_update_own ON public.payments
  FOR UPDATE TO authenticated
  USING (private.is_active_client_operator(client_id))
  WITH CHECK (
    private.is_active_client_operator(client_id)
    AND (reviewed_by IS NULL OR reviewed_by = auth.uid())
  );

-- promo_assets: completely closed to anon; operator and admin scoped by client_id.
GRANT SELECT, INSERT ON public.promo_assets TO authenticated;
GRANT DELETE ON public.promo_assets TO authenticated;

CREATE POLICY promo_assets_admin_all ON public.promo_assets
  FOR ALL TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

CREATE POLICY promo_assets_operator_select_insert ON public.promo_assets
  FOR SELECT TO authenticated
  USING (private.is_active_client_operator(client_id));

CREATE POLICY promo_assets_operator_insert_own ON public.promo_assets
  FOR INSERT TO authenticated
  WITH CHECK (
    generated_by = auth.uid()
    AND private.is_active_client_operator(client_id)
  );

-- audit_logs: append-only for authenticated actors; ONLY SUPER_ADMIN can read.
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (private.is_super_admin());

CREATE POLICY audit_logs_admin_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (private.is_super_admin());

CREATE POLICY audit_logs_operator_insert_own ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_user_id = auth.uid()
    AND client_id IS NOT NULL
    AND private.is_active_client_operator(client_id)
  );

-- 5. Enable Realtime updates for public ticket availability (respects anon column grants and RLS).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tickets;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;

-- 6. Storage buckets (all private by default; published images use server-signed URLs).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('raffle-assets', 'raffle-assets', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('promotions', 'promotions', false, 10485760, ARRAY['image/png', 'image/jpeg']),
  ('payment-proofs', 'payment-proofs', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('design-references', 'design-references', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies enforcing strict client/raffle folder partitioning:
-- Expected object key format: clients/<client_uuid>/raffles/<raffle_uuid>/<folder>/<filename>
CREATE OR REPLACE FUNCTION private.extract_storage_client_id(p_bucket_id text, object_name text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_parts text[];
  v_client_id uuid;
  v_raffle_id uuid;
  v_expected_folder text;
BEGIN
  v_parts := string_to_array(object_name, '/');
  IF array_length(v_parts, 1) <> 6 THEN
    RETURN NULL;
  END IF;

  IF v_parts[1] <> 'clients' OR v_parts[3] <> 'raffles' THEN
    RETURN NULL;
  END IF;

  v_expected_folder := CASE p_bucket_id
    WHEN 'raffle-assets' THEN 'assets'
    WHEN 'promotions' THEN 'promotions'
    WHEN 'payment-proofs' THEN 'proofs'
    WHEN 'design-references' THEN 'references'
    ELSE NULL
  END;

  IF v_expected_folder IS NULL OR v_parts[5] <> v_expected_folder THEN
    RETURN NULL;
  END IF;

  IF v_parts[6] !~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$' OR position('..' in v_parts[6]) > 0 THEN
    RETURN NULL;
  END IF;

  v_client_id := v_parts[2]::uuid;
  v_raffle_id := v_parts[4]::uuid;

  IF NOT EXISTS (
    SELECT 1 FROM public.raffles r WHERE r.id = v_raffle_id AND r.client_id = v_client_id
  ) THEN
    RETURN NULL;
  END IF;

  RETURN v_client_id;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.extract_storage_client_id(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.extract_storage_client_id(text, text) TO authenticated, app_executor;

CREATE POLICY storage_admin_all ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id IN ('raffle-assets', 'promotions', 'payment-proofs', 'design-references')
    AND private.extract_storage_client_id(bucket_id, name) IS NOT NULL
    AND private.is_super_admin()
  )
  WITH CHECK (
    bucket_id IN ('raffle-assets', 'promotions', 'payment-proofs', 'design-references')
    AND private.extract_storage_client_id(bucket_id, name) IS NOT NULL
    AND private.is_super_admin()
  );

CREATE POLICY storage_operator_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('raffle-assets', 'promotions', 'payment-proofs')
    AND private.extract_storage_client_id(bucket_id, name) IS NOT NULL
    AND private.is_active_client_operator(private.extract_storage_client_id(bucket_id, name))
  );

CREATE POLICY storage_operator_insert_promotions_or_proofs ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('promotions', 'payment-proofs')
    AND private.extract_storage_client_id(bucket_id, name) IS NOT NULL
    AND private.is_active_client_operator(private.extract_storage_client_id(bucket_id, name))
  );

-- Internal security audit writer for unauthenticated/system events (denied access, public failures).
-- Granted strictly to app_executor (NEVER to anon or authenticated PostgREST callers).
CREATE OR REPLACE FUNCTION private.write_system_audit_log(
  p_correlation_id text,
  p_actor_user_id uuid,
  p_actor_role text,
  p_client_id uuid,
  p_raffle_id uuid,
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_previous_state jsonb DEFAULT NULL,
  p_new_state jsonb DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_log_id uuid;
BEGIN
  INSERT INTO public.audit_logs (
    correlation_id,
    actor_user_id,
    actor_role,
    client_id,
    raffle_id,
    entity_type,
    entity_id,
    action,
    previous_state,
    new_state,
    metadata
  )
  VALUES (
    p_correlation_id,
    p_actor_user_id,
    p_actor_role,
    p_client_id,
    p_raffle_id,
    p_entity_type,
    p_entity_id,
    p_action,
    p_previous_state,
    p_new_state,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

REVOKE ALL ON FUNCTION private.write_system_audit_log(text, uuid, text, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.write_system_audit_log(text, uuid, text, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) TO app_executor;
