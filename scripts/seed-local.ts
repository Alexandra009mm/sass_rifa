/**
 * Local development seed script using Supabase Auth Admin API + PostgreSQL admin connection.
 * Usage: npm run db:seed
 * Never execute against production databases.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import {
  DEFAULT_RAFFLE_PROMO_CONFIG,
  DEFAULT_RAFFLE_THEME_CONFIG,
} from "../src/modules/themes/theme.schema";

async function ensureUser(
  adminClient: SupabaseClient,
  email: string,
  password: string,
  fullName: string,
): Promise<string> {
  const { data: listData, error: listError } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });

  if (listError) {
    throw listError;
  }

  const existing = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) {
    return existing.id;
  }

  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (createError || !created.user) {
    throw createError ?? new Error(`Failed creating seed user ${email}`);
  }

  return created.user.id;
}

async function seedTicketsIfEmpty(
  sql: ReturnType<typeof postgres>,
  raffleId: string,
  clientId: string,
  total: number,
  digits: number,
) {
  const [countRow] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM public.tickets WHERE raffle_id = ${raffleId}::uuid
  `;
  if ((countRow?.count ?? 0) > 0) {
    return;
  }

  const rows = Array.from({ length: total }, (_, idx) => ({
    raffle_id: raffleId,
    client_id: clientId,
    ticket_number: String(idx).padStart(digits, "0"),
    sort_order: idx,
    status: "AVAILABLE",
  }));

  await sql`INSERT INTO public.tickets ${sql(rows, "raffle_id", "client_id", "ticket_number", "sort_order", "status")}`;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run local seed in production.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adminDbUrl =
    process.env.DATABASE_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

  if (!serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to run local seed.");
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const sql = postgres(adminDbUrl, { prepare: false });

  try {
    const adminEmail = process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@sortia.local";
    const northEmail = process.env.SEED_OPERATOR_NORTH_EMAIL ?? "operador.norte@sortia.local";
    const southEmail = process.env.SEED_OPERATOR_SOUTH_EMAIL ?? "operador.sur@sortia.local";
    const devPassword = process.env.SEED_DEFAULT_PASSWORD ?? "SortiaDev2026!";

    const adminId = await ensureUser(adminClient, adminEmail, devPassword, "Administradora Sortia");
    const northUserId = await ensureUser(adminClient, northEmail, devPassword, "Operador Norte");
    const southUserId = await ensureUser(adminClient, southEmail, devPassword, "Operador Sur");

    await sql`
      UPDATE public.profiles
      SET platform_role = 'SUPER_ADMIN', is_active = true
      WHERE id = ${adminId}::uuid
    `;

    const [clientNorth] = await sql<{ id: string }[]>`
      INSERT INTO public.clients (name, slug, status, contact_email, contact_phone, created_by)
      VALUES ('Eventos del Norte SAS', 'eventos-norte', 'ACTIVE', ${northEmail}, '+573001112233', ${adminId}::uuid)
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `;

    const [clientSouth] = await sql<{ id: string }[]>`
      INSERT INTO public.clients (name, slug, status, contact_email, contact_phone, created_by)
      VALUES ('Sorteos del Sur Ltda', 'sorteos-sur', 'ACTIVE', ${southEmail}, '+573004445566', ${adminId}::uuid)
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `;

    if (!clientNorth || !clientSouth) {
      throw new Error("Failed seeding client tenants.");
    }

    await sql`
      INSERT INTO public.client_memberships (client_id, user_id, role, is_active, invited_by)
      VALUES
        (${clientNorth.id}::uuid, ${northUserId}::uuid, 'CLIENT_OPERATOR', true, ${adminId}::uuid),
        (${clientSouth.id}::uuid, ${southUserId}::uuid, 'CLIENT_OPERATOR', true, ${adminId}::uuid)
      ON CONFLICT (client_id, user_id) DO UPDATE SET is_active = true
    `;

    const drawFuture = new Date(Date.now() + 14 * 86400_000);
    const [northRaffle] = await sql<{ id: string }[]>`
      INSERT INTO public.raffles (
        client_id, slug, title, prize_name, prize_description,
        ticket_price_cop, total_tickets, number_digits, number_start,
        max_tickets_per_reservation, reservation_ttl_minutes,
        lottery_name, draw_at, payment_instructions, legal_terms,
        legal_authorization_ref, contact_info, status, published_theme_version,
        published_at, created_by
      )
      VALUES (
        ${clientNorth.id}::uuid,
        'gran-rifa-navidad',
        'Gran Rifa de Fin de Año',
        'Motocicleta 0 km + Bono de $2.000.000',
        'Participa por una motocicleta modelo 2026 con matrícula incluida.',
        25000,
        100,
        2,
        0,
        10,
        30,
        'Lotería de Bogotá',
        ${drawFuture},
        'Transfiere por Nequi o Bancolombia al 300 000 0001 indicando tu código de reserva.',
        'Sorteo válido únicamente para mayores de 18 años residentes en Colombia.',
        'DEMO-LOCAL-001',
        'WhatsApp +57 300 000 0001',
        'PUBLISHED',
        1,
        timezone('utc', now()),
        ${adminId}::uuid
      )
      ON CONFLICT (slug) DO UPDATE SET status = 'PUBLISHED'
      RETURNING id
    `;

    if (northRaffle) {
      await sql`
        INSERT INTO public.raffle_themes (
          raffle_id, client_id, version, status, template_key, config_json, promo_config_json, published_at, created_by
        )
        VALUES (
          ${northRaffle.id}::uuid,
          ${clientNorth.id}::uuid,
          1,
          'PUBLISHED',
          ${DEFAULT_RAFFLE_THEME_CONFIG.templateKey},
          ${JSON.stringify(DEFAULT_RAFFLE_THEME_CONFIG)}::jsonb,
          ${JSON.stringify(DEFAULT_RAFFLE_PROMO_CONFIG)}::jsonb,
          timezone('utc', now()),
          ${adminId}::uuid
        )
        ON CONFLICT (raffle_id, version) DO NOTHING
      `;

      await seedTicketsIfEmpty(sql, northRaffle.id, clientNorth.id, 100, 2);
    }

    const [southRaffle] = await sql<{ id: string }[]>`
      INSERT INTO public.raffles (
        client_id, slug, title, prize_name, prize_description,
        ticket_price_cop, total_tickets, number_digits, number_start,
        lottery_name, draw_at, payment_instructions, legal_terms,
        legal_authorization_ref, contact_info, status, created_by
      )
      VALUES (
        ${clientSouth.id}::uuid,
        'sorteo-sur-demo',
        'Sorteo Tecnológico del Sur',
        'Portátil Profesional 16 pulgadas',
        'Edición de prueba aislada para el segundo cliente.',
        15000,
        100,
        2,
        0,
        'Lotería de Medellín',
        ${drawFuture},
        'Pendiente de publicación.',
        'Mayores de 18 años.',
        'DEMO-LOCAL-002',
        'WhatsApp +57 300 000 0002',
        'DRAFT',
        ${adminId}::uuid
      )
      ON CONFLICT (slug) DO NOTHING
      RETURNING id
    `;

    if (southRaffle) {
      await sql`
        INSERT INTO public.raffle_themes (
          raffle_id, client_id, version, status, template_key, config_json, promo_config_json, created_by
        )
        VALUES (
          ${southRaffle.id}::uuid,
          ${clientSouth.id}::uuid,
          1,
          'DRAFT',
          ${DEFAULT_RAFFLE_THEME_CONFIG.templateKey},
          ${JSON.stringify(DEFAULT_RAFFLE_THEME_CONFIG)}::jsonb,
          ${JSON.stringify(DEFAULT_RAFFLE_PROMO_CONFIG)}::jsonb,
          ${adminId}::uuid
        )
        ON CONFLICT (raffle_id, version) DO NOTHING
      `;

      await seedTicketsIfEmpty(sql, southRaffle.id, clientSouth.id, 100, 2);
    }

    console.warn("Local development seed applied successfully.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
