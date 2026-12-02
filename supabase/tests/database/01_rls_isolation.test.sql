BEGIN;

SELECT plan(18);

-- 1. Verify least-privilege runtime role exists and cannot bypass RLS.
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'app_executor'
      AND rolsuper = false
      AND rolbypassrls = false
      AND rolinherit = false
  ),
  'app_executor role must exist without superuser, inherit, or bypassrls privileges'
);

-- 2. Verify RLS is enabled on every public table.
SELECT ok(
  (
    SELECT bool_and(c.relrowsecurity)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname IN (
        'profiles', 'clients', 'client_memberships', 'raffles', 'raffle_themes',
        'raffle_assets', 'tickets', 'buyers', 'reservations', 'reservation_items',
        'payments', 'promo_assets', 'audit_logs', 'rate_limit_buckets'
      )
  ),
  'RLS must be enabled on all 14 public tables'
);

-- Setup deterministic fixture identities and tenants as postgres/owner before switching roles.
DO $$
DECLARE
  v_admin_id uuid := '11111111-1111-4111-8111-111111111111';
  v_op_north_id uuid := '22222222-2222-4222-8222-222222222222';
  v_op_south_id uuid := '33333333-3333-4333-8333-333333333333';
  v_client_north uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_client_south uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_raffle_north uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_raffle_south_draft uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_buyer_north uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  v_buyer_south uuid := 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  v_ticket_north uuid := '12121212-1212-4121-8121-121212121212';
  v_ticket_south uuid := '34343434-3434-4343-8343-343434343434';
  v_res_north uuid := '56565656-5656-4565-8565-565656565656';
  v_res_south uuid := '78787878-7878-4787-8787-787878787878';
BEGIN
  INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-admin@sortia.local', 'hash', now(), '{"full_name":"Admin Test"}', now(), now()),
    (v_op_north_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-norte@sortia.local', 'hash', now(), '{"full_name":"Operador Norte"}', now(), now()),
    (v_op_south_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-sur@sortia.local', 'hash', now(), '{"full_name":"Operador Sur"}', now(), now())
  ON CONFLICT (id) DO NOTHING;

  UPDATE public.profiles SET platform_role = 'SUPER_ADMIN' WHERE id = v_admin_id;

  INSERT INTO public.clients (id, name, slug, status, contact_email, created_by)
  VALUES
    (v_client_north, 'Cliente Norte', 'cliente-norte-test', 'ACTIVE', 'norte@sortia.local', v_admin_id),
    (v_client_south, 'Cliente Sur', 'cliente-sur-test', 'ACTIVE', 'sur@sortia.local', v_admin_id);

  INSERT INTO public.client_memberships (client_id, user_id, role, is_active, invited_by)
  VALUES
    (v_client_north, v_op_north_id, 'CLIENT_OPERATOR', true, v_admin_id),
    (v_client_south, v_op_south_id, 'CLIENT_OPERATOR', true, v_admin_id);

  INSERT INTO public.raffles (
    id, client_id, slug, title, prize_name, ticket_price_cop, total_tickets,
    number_digits, number_start, lottery_name, draw_at, status, created_by
  )
  VALUES
    (v_raffle_north, v_client_north, 'rifa-norte-pub', 'Rifa Norte', 'Moto 0km', 10000, 100, 2, 0, 'Lotería de Bogotá', now() + interval '10 days', 'PUBLISHED', v_admin_id),
    (v_raffle_south_draft, v_client_south, 'rifa-sur-draft', 'Rifa Sur Borrador', 'Portátil', 20000, 100, 2, 0, 'Lotería de Medellín', now() + interval '15 days', 'DRAFT', v_admin_id);

  INSERT INTO public.tickets (id, raffle_id, client_id, ticket_number, sort_order, status)
  VALUES
    (v_ticket_north, v_raffle_north, v_client_north, '00', 0, 'RESERVED'),
    (v_ticket_south, v_raffle_south_draft, v_client_south, '00', 0, 'AVAILABLE');

  INSERT INTO public.buyers (id, client_id, full_name, phone_e164, privacy_accepted_at)
  VALUES
    (v_buyer_north, v_client_north, 'Comprador Norte', '+573001112233', now()),
    (v_buyer_south, v_client_south, 'Comprador Sur', '+573004445566', now());

  INSERT INTO public.reservations (
    id, raffle_id, client_id, buyer_id, reference_code, status,
    ticket_count, unit_price_cop, total_amount_cop, idempotency_key, request_hash, expires_at
  )
  VALUES
    (v_res_north, v_raffle_north, v_client_north, v_buyer_north, 'REF-N1', 'PENDING', 1, 10000, 10000, 'idem-n1', 'hash-n1', now() + interval '30 minutes'),
    (v_res_south, v_raffle_south_draft, v_client_south, v_buyer_south, 'REF-S1', 'PENDING', 1, 20000, 20000, 'idem-s1', 'hash-s1', now() + interval '30 minutes');

  INSERT INTO public.payments (reservation_id, raffle_id, client_id, amount_cop, status)
  VALUES
    (v_res_north, v_raffle_north, v_client_north, 10000, 'PENDING'),
    (v_res_south, v_raffle_south_draft, v_client_south, 20000, 'PENDING');

  INSERT INTO public.audit_logs (correlation_id, actor_user_id, actor_role, client_id, raffle_id, entity_type, entity_id, action)
  VALUES
    ('corr-test-1', v_admin_id, 'SUPER_ADMIN', v_client_north, v_raffle_north, 'raffle', v_raffle_north::text, 'RAFFLE_CREATED');
END
$$;

-- 3. Verify partial unique index prevents two active allocations on same ticket.
SELECT throws_ok(
  $$
    INSERT INTO public.reservation_items (reservation_id, ticket_id, raffle_id, client_id, ticket_number, unit_price_cop, status)
    VALUES
      ('56565656-5656-4565-8565-565656565656', '12121212-1212-4121-8121-121212121212', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00', 10000, 'ACTIVE'),
      ('56565656-5656-4565-8565-565656565656', '12121212-1212-4121-8121-121212121212', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00', 10000, 'ACTIVE')
  $$,
  '23505',
  NULL,
  'Duplicate ticket item in same reservation must violate unique constraint'
);

-- 4. Verify audit_logs immutability trigger.
SELECT throws_ok(
  $$ UPDATE public.audit_logs SET action = 'TAMPERED' WHERE correlation_id = 'corr-test-1' $$,
  NULL,
  'audit_logs records are immutable and cannot be modified or deleted',
  'Updating audit_logs must raise immutability exception'
);

-- 5. Verify anon role surface restrictions.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);

SELECT is(
  (SELECT count(*)::int FROM public.raffles WHERE slug = 'rifa-norte-pub'),
  1,
  'anon can see published raffle public metadata'
);

SELECT is(
  (SELECT count(*)::int FROM public.raffles WHERE slug = 'rifa-sur-draft'),
  0,
  'anon must NOT see draft raffles'
);

SELECT throws_ok(
  $$ SELECT current_reservation_id FROM public.tickets LIMIT 1 $$,
  '42501',
  NULL,
  'anon must NOT have column privilege on tickets.current_reservation_id'
);

SELECT throws_ok(
  $$ SELECT count(*) FROM public.buyers $$,
  '42501',
  NULL,
  'anon must NOT read buyers table'
);

SELECT throws_ok(
  $$ SELECT count(*) FROM public.reservations $$,
  '42501',
  NULL,
  'anon must NOT read reservations table'
);

SELECT throws_ok(
  $$ SELECT count(*) FROM public.payments $$,
  '42501',
  NULL,
  'anon must NOT read payments table'
);

SELECT throws_ok(
  $$ SELECT count(*) FROM public.audit_logs $$,
  '42501',
  NULL,
  'anon must NOT read audit_logs table'
);

-- 6. Verify CLIENT_OPERATOR cross-tenant isolation & privilege boundaries (Client North vs Client South).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

SELECT is(
  (SELECT count(*)::int FROM public.buyers WHERE client_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  1,
  'North operator can read own client buyers'
);

SELECT is(
  (SELECT count(*)::int FROM public.buyers WHERE client_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  0,
  'North operator must NOT read South client buyers'
);

SELECT is(
  (SELECT count(*)::int FROM public.reservations WHERE client_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  0,
  'North operator must NOT read South client reservations'
);

SELECT is(
  (SELECT count(*)::int FROM public.audit_logs),
  0,
  'CLIENT_OPERATOR must NOT read audit_logs'
);

SELECT throws_ok(
  $$ UPDATE public.profiles SET platform_role = 'SUPER_ADMIN' WHERE id = '22222222-2222-4222-8222-222222222222' $$,
  '42501',
  NULL,
  'Operator must NOT escalate their own platform_role'
);

UPDATE public.raffles
SET ticket_price_cop = 1000
WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

SELECT is(
  (SELECT ticket_price_cop FROM public.raffles WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  10000,
  'Operator must NOT update raffle ticket_price_cop (RLS blocks update)'
);

-- 7. Verify deactivated client immediately blocks operator queries (RN-24).
RESET ROLE;
UPDATE public.clients SET status = 'INACTIVE' WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

SELECT is(
  (SELECT count(*)::int FROM public.reservations WHERE client_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  0,
  'Deactivated client immediately blocks operator access to reservations'
);

SELECT * FROM finish();
ROLLBACK;
