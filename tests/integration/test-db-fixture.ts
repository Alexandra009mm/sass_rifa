import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import type { ClientOperatorActor, SuperAdminActor } from "@/modules/auth/auth.service";

export interface TwoTenantTestFixture {
  adminSql: ReturnType<typeof postgres>;
  supabaseUrl: string;
  publishableKey: string;
  adminActor: SuperAdminActor;
  opNorthActor: ClientOperatorActor;
  opSouthActor: ClientOperatorActor;
  opNorthCredentials: { email: string; password: string };
  opSouthCredentials: { email: string; password: string };
  clientNorthId: string;
  clientSouthId: string;
  cleanup: () => Promise<void>;
}

async function createVerifiedTestUser(
  adminClient: SupabaseClient,
  email: string,
  password: string,
  fullName: string,
): Promise<string> {
  const { data: created, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });

  if (error || !created.user) {
    throw error ?? new Error(`Could not create test user ${email}`);
  }

  return created.user.id;
}

/**
 * Provisions two completely isolated clients, operators, and one SUPER_ADMIN against real Supabase + PostgreSQL.
 */
export async function setupTwoTenantFixture(tag: string): Promise<TwoTenantTestFixture> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const adminDbUrl =
    process.env.DATABASE_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

  if (!serviceRoleKey || !publishableKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY are required for DB integration tests.",
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const adminSql = postgres(adminDbUrl, { prepare: false });
  const suffix = `${tag}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = "TestPassword2026!";

  const adminEmail = `test-admin-${suffix}@sortia.local`;
  const northEmail = `test-north-${suffix}@sortia.local`;
  const southEmail = `test-south-${suffix}@sortia.local`;

  const adminUserId = await createVerifiedTestUser(adminClient, adminEmail, password, "Admin Test");
  const northUserId = await createVerifiedTestUser(adminClient, northEmail, password, "Op North");
  const southUserId = await createVerifiedTestUser(adminClient, southEmail, password, "Op South");

  await adminSql`
    UPDATE public.profiles SET platform_role = 'SUPER_ADMIN', is_active = true
    WHERE id = ${adminUserId}::uuid
  `;

  const [clientNorth] = await adminSql<{ id: string }[]>`
    INSERT INTO public.clients (name, slug, status, contact_email, created_by)
    VALUES (${`North ${suffix}`}, ${`north-${suffix}`}, 'ACTIVE', ${northEmail}, ${adminUserId}::uuid)
    RETURNING id
  `;

  const [clientSouth] = await adminSql<{ id: string }[]>`
    INSERT INTO public.clients (name, slug, status, contact_email, created_by)
    VALUES (${`South ${suffix}`}, ${`south-${suffix}`}, 'ACTIVE', ${southEmail}, ${adminUserId}::uuid)
    RETURNING id
  `;

  if (!clientNorth || !clientSouth) {
    throw new Error("Failed creating fixture clients");
  }

  await adminSql`
    INSERT INTO public.client_memberships (client_id, user_id, role, is_active, invited_by)
    VALUES
      (${clientNorth.id}::uuid, ${northUserId}::uuid, 'CLIENT_OPERATOR', true, ${adminUserId}::uuid),
      (${clientSouth.id}::uuid, ${southUserId}::uuid, 'CLIENT_OPERATOR', true, ${adminUserId}::uuid)
  `;

  return {
    adminSql,
    supabaseUrl,
    publishableKey,
    adminActor: {
      userId: adminUserId,
      email: adminEmail,
      fullName: "Admin Test",
      role: "SUPER_ADMIN",
    },
    opNorthActor: {
      userId: northUserId,
      email: northEmail,
      fullName: "Op North",
      role: "CLIENT_OPERATOR",
      clientIds: [clientNorth.id],
    },
    opSouthActor: {
      userId: southUserId,
      email: southEmail,
      fullName: "Op South",
      role: "CLIENT_OPERATOR",
      clientIds: [clientSouth.id],
    },
    opNorthCredentials: { email: northEmail, password },
    opSouthCredentials: { email: southEmail, password },
    clientNorthId: clientNorth.id,
    clientSouthId: clientSouth.id,
    cleanup: async () => {
      const clientIds = [clientNorth.id, clientSouth.id];
      const userIds = [adminUserId, northUserId, southUserId];

      await adminSql.begin(async (tx) => {
        // Test-only cleanup bypasses the immutability trigger within this transaction without disabling table triggers globally.
        await tx.unsafe(`SET LOCAL session_replication_role = 'replica'`);
        await tx`
          DELETE FROM public.audit_logs
          WHERE client_id = ANY(${clientIds}::uuid[])
             OR actor_user_id = ANY(${userIds}::uuid[])
        `;
        await tx.unsafe(`SET LOCAL session_replication_role = 'origin'`);

        await tx`DELETE FROM public.payments WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.reservation_items WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.reservations WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.tickets WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.buyers WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.promo_assets WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.raffle_assets WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.raffle_themes WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.raffles WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.client_memberships WHERE client_id = ANY(${clientIds}::uuid[])`;
        await tx`DELETE FROM public.clients WHERE id = ANY(${clientIds}::uuid[])`;
      });
      await adminClient.auth.admin.deleteUser(northUserId);
      await adminClient.auth.admin.deleteUser(southUserId);
      await adminClient.auth.admin.deleteUser(adminUserId);
      await adminSql.end();
    },
  };
}
