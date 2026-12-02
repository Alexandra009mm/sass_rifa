-- Migration 0003: Atomic concurrency-safe public reservation and expiration RPCs.
-- Executed strictly by Next.js server runtime via `app_executor` (NEVER exposed directly to anon PostgREST).

CREATE OR REPLACE FUNCTION private.expire_overdue_reservations(p_raffle_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_res record;
  v_expired_count integer := 0;
  v_ticket_ids uuid[];
BEGIN
  -- Lock overdue PENDING reservations in deterministic order without blocking unrelated rows.
  FOR v_res IN
    SELECT r.id, r.raffle_id, r.client_id, r.reference_code
    FROM public.reservations r
    WHERE r.status = 'PENDING'
      AND r.expires_at <= v_now
      AND (p_raffle_id IS NULL OR r.raffle_id = p_raffle_id)
    ORDER BY r.id ASC
    FOR UPDATE SKIP LOCKED
  LOOP
    -- Collect and lock tickets in ascending sort_order to prevent deadlocks.
    SELECT ARRAY(
      SELECT t.id
      FROM public.reservation_items ri
      JOIN public.tickets t ON t.id = ri.ticket_id
      WHERE ri.reservation_id = v_res.id
        AND ri.status = 'ACTIVE'
      ORDER BY t.sort_order ASC
      FOR UPDATE OF t
    ) INTO v_ticket_ids;

    UPDATE public.reservations
    SET
      status = 'EXPIRED',
      released_at = v_now,
      release_reason = 'TTL_EXPIRED'
    WHERE id = v_res.id;

    UPDATE public.reservation_items
    SET status = 'RELEASED'
    WHERE reservation_id = v_res.id
      AND status = 'ACTIVE';

    IF array_length(v_ticket_ids, 1) > 0 THEN
      UPDATE public.tickets
      SET
        status = 'AVAILABLE',
        current_reservation_id = NULL
      WHERE id = ANY(v_ticket_ids)
        AND current_reservation_id = v_res.id
        AND status = 'RESERVED';
    END IF;

    INSERT INTO public.audit_logs (
      correlation_id, actor_user_id, actor_role, client_id, raffle_id,
      entity_type, entity_id, action, previous_state, new_state, metadata
    )
    VALUES (
      'ttl-expire-' || v_res.id::text,
      NULL,
      'SYSTEM',
      v_res.client_id,
      v_res.raffle_id,
      'reservation',
      v_res.id::text,
      'RESERVATION_EXPIRED_TTL',
      jsonb_build_object('status', 'PENDING'),
      jsonb_build_object('status', 'EXPIRED'),
      jsonb_build_object('referenceCode', v_res.reference_code)
    );

    v_expired_count := v_expired_count + 1;
  END LOOP;

  RETURN v_expired_count;
END;
$$;

CREATE OR REPLACE FUNCTION private.create_public_reservation(
  p_slug text,
  p_ticket_numbers text[],
  p_buyer_name text,
  p_buyer_phone_e164 text,
  p_buyer_email text,
  p_privacy_accepted boolean,
  p_idempotency_key text,
  p_request_hash text,
  p_correlation_id text
)
RETURNS TABLE (
  reservation_id uuid,
  reference_code text,
  status public.reservation_status,
  ticket_numbers text[],
  ticket_count integer,
  unit_price_cop integer,
  total_amount_cop integer,
  expires_at timestamptz,
  payment_instructions text,
  is_replay boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_raffle record;
  v_existing record;
  v_normalized_numbers text[];
  v_req_count integer;
  v_locked_tickets record;
  v_locked_ticket_ids uuid[] := ARRAY[]::uuid[];
  v_locked_numbers text[] := ARRAY[]::text[];
  v_overdue_res_id uuid;
  v_buyer_id uuid;
  v_reservation_id uuid;
  v_reference_code text;
  v_total_cop integer;
  v_expires_at timestamptz;
BEGIN
  IF NOT p_privacy_accepted THEN
    RAISE EXCEPTION 'SORTIA_ERR:PRIVACY_REQUIRED';
  END IF;

  IF p_ticket_numbers IS NULL OR array_length(p_ticket_numbers, 1) IS NULL THEN
    RAISE EXCEPTION 'SORTIA_ERR:EMPTY_TICKETS';
  END IF;

  SELECT ARRAY(
    SELECT DISTINCT btrim(x)
    FROM unnest(p_ticket_numbers) AS x
    WHERE btrim(x) <> ''
    ORDER BY 1
  ) INTO v_normalized_numbers;

  v_req_count := COALESCE(array_length(v_normalized_numbers, 1), 0);
  IF v_req_count = 0 OR v_req_count <> array_length(p_ticket_numbers, 1) THEN
    RAISE EXCEPTION 'SORTIA_ERR:INVALID_TICKET_SELECTION';
  END IF;

  -- Lock raffle row in SHARE mode so concurrent publish/pause transitions serialize cleanly.
  SELECT
    r.id,
    r.client_id,
    r.status,
    r.draw_at,
    r.ticket_price_cop,
    r.max_tickets_per_reservation,
    r.reservation_ttl_minutes,
    r.payment_instructions,
    c.status AS client_status
  INTO v_raffle
  FROM public.raffles r
  JOIN public.clients c ON c.id = r.client_id
  WHERE r.slug = p_slug
  FOR SHARE OF r;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SORTIA_ERR:RAFFLE_NOT_FOUND';
  END IF;

  IF v_raffle.status <> 'PUBLISHED' OR v_raffle.client_status <> 'ACTIVE' OR v_raffle.draw_at <= v_now THEN
    RAISE EXCEPTION 'SORTIA_ERR:RAFFLE_NOT_OPEN';
  END IF;

  IF v_req_count > v_raffle.max_tickets_per_reservation THEN
    RAISE EXCEPTION 'SORTIA_ERR:MAX_TICKETS_EXCEEDED';
  END IF;

  -- Serialize simultaneous retries carrying the exact same idempotency key for this raffle.
  PERFORM pg_advisory_xact_lock(hashtext(v_raffle.id::text || ':' || p_idempotency_key));

  SELECT
    res.id,
    res.reference_code,
    res.status,
    res.ticket_count,
    res.unit_price_cop,
    res.total_amount_cop,
    res.expires_at,
    res.request_hash
  INTO v_existing
  FROM public.reservations res
  WHERE res.raffle_id = v_raffle.id
    AND res.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.request_hash <> p_request_hash THEN
      RAISE EXCEPTION 'SORTIA_ERR:IDEMPOTENCY_CONFLICT';
    END IF;

    RETURN QUERY
    SELECT
      v_existing.id,
      v_existing.reference_code::text,
      v_existing.status,
      ARRAY(
        SELECT ri.ticket_number::text
        FROM public.reservation_items ri
        WHERE ri.reservation_id = v_existing.id
        ORDER BY ri.ticket_number ASC
      ),
      v_existing.ticket_count,
      v_existing.unit_price_cop,
      v_existing.total_amount_cop,
      v_existing.expires_at,
      v_raffle.payment_instructions,
      true;
    RETURN;
  END IF;

  -- Lazily release any overdue PENDING reservations inside this raffle before locking target tickets.
  PERFORM private.expire_overdue_reservations(v_raffle.id);

  -- Lock requested tickets in deterministic ascending sort_order to prevent deadlocks.
  FOR v_locked_tickets IN
    SELECT t.id, t.ticket_number, t.status, t.current_reservation_id
    FROM public.tickets t
    WHERE t.raffle_id = v_raffle.id
      AND t.ticket_number = ANY(v_normalized_numbers)
    ORDER BY t.sort_order ASC
    FOR UPDATE OF t
  LOOP
    v_locked_ticket_ids := array_append(v_locked_ticket_ids, v_locked_tickets.id);
    v_locked_numbers := array_append(v_locked_numbers, v_locked_tickets.ticket_number::text);

    IF v_locked_tickets.status <> 'AVAILABLE' THEN
      RAISE EXCEPTION 'SORTIA_ERR:TICKETS_UNAVAILABLE';
    END IF;
  END LOOP;

  IF COALESCE(array_length(v_locked_ticket_ids, 1), 0) <> v_req_count THEN
    RAISE EXCEPTION 'SORTIA_ERR:INVALID_TICKET_SELECTION';
  END IF;

  -- Upsert buyer scoped strictly to this raffle's client_id (RN-03 & RN-12).
  INSERT INTO public.buyers (
    client_id, full_name, phone_e164, email, privacy_accepted_at
  )
  VALUES (
    v_raffle.client_id,
    btrim(p_buyer_name),
    p_buyer_phone_e164,
    NULLIF(btrim(COALESCE(p_buyer_email, '')), ''),
    v_now
  )
  ON CONFLICT (client_id, phone_e164) DO UPDATE
  SET
    full_name = EXCLUDED.full_name,
    email = COALESCE(EXCLUDED.email, public.buyers.email),
    privacy_accepted_at = EXCLUDED.privacy_accepted_at,
    anonymized_at = NULL
  RETURNING id INTO v_buyer_id;

  v_total_cop := v_req_count * v_raffle.ticket_price_cop;
  v_expires_at := v_now + make_interval(mins => v_raffle.reservation_ttl_minutes);
  v_reference_code := 'RES-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.reservations (
    raffle_id, client_id, buyer_id, reference_code, status,
    ticket_count, unit_price_cop, total_amount_cop,
    idempotency_key, request_hash, expires_at
  )
  VALUES (
    v_raffle.id,
    v_raffle.client_id,
    v_buyer_id,
    v_reference_code,
    'PENDING',
    v_req_count,
    v_raffle.ticket_price_cop,
    v_total_cop,
    p_idempotency_key,
    p_request_hash,
    v_expires_at
  )
  RETURNING id INTO v_reservation_id;

  INSERT INTO public.reservation_items (
    reservation_id, ticket_id, raffle_id, client_id, ticket_number, unit_price_cop, status
  )
  SELECT
    v_reservation_id,
    t.id,
    v_raffle.id,
    v_raffle.client_id,
    t.ticket_number,
    v_raffle.ticket_price_cop,
    'ACTIVE'
  FROM public.tickets t
  WHERE t.id = ANY(v_locked_ticket_ids)
  ORDER BY t.sort_order ASC;

  UPDATE public.tickets
  SET
    status = 'RESERVED',
    current_reservation_id = v_reservation_id
  WHERE id = ANY(v_locked_ticket_ids);

  INSERT INTO public.payments (
    reservation_id, raffle_id, client_id, amount_cop, status
  )
  VALUES (
    v_reservation_id,
    v_raffle.id,
    v_raffle.client_id,
    v_total_cop,
    'PENDING'
  );

  INSERT INTO public.audit_logs (
    correlation_id, actor_user_id, actor_role, client_id, raffle_id,
    entity_type, entity_id, action, previous_state, new_state, metadata
  )
  VALUES (
    p_correlation_id,
    NULL,
    'PUBLIC_BUYER',
    v_raffle.client_id,
    v_raffle.id,
    'reservation',
    v_reservation_id::text,
    'RESERVATION_CREATED',
    NULL,
    jsonb_build_object('status', 'PENDING', 'ticketCount', v_req_count, 'totalAmountCop', v_total_cop),
    jsonb_build_object('referenceCode', v_reference_code)
  );

  RETURN QUERY
  SELECT
    v_reservation_id,
    v_reference_code,
    'PENDING'::public.reservation_status,
    v_locked_numbers,
    v_req_count,
    v_raffle.ticket_price_cop,
    v_total_cop,
    v_expires_at,
    v_raffle.payment_instructions,
    false;
END;
$$;

REVOKE ALL ON FUNCTION private.expire_overdue_reservations(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.expire_overdue_reservations(uuid) TO app_executor;

REVOKE ALL ON FUNCTION private.create_public_reservation(text, text[], text, text, text, boolean, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.create_public_reservation(text, text[], text, text, text, boolean, text, text, text) TO app_executor;
