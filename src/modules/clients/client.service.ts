import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import { clientMemberships, clients, profiles, raffles } from "@/infrastructure/database/schema";
import { createSupabaseAdminClient } from "@/infrastructure/supabase/admin";
import { recordAuditInTx } from "@/modules/audit/audit.service";
import type { SuperAdminActor } from "@/modules/auth/auth.service";
import { getPublicEnv } from "@/shared/config/env";
import { createConflictError, createNotFoundError } from "@/shared/errors/app-error";
import { slugSchema, uuidSchema } from "@/shared/validation/common";
import { colombianPhoneSchema } from "@/shared/validation/phone";

export const createClientInputSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(120),
  slug: slugSchema,
  contactEmail: z.string().trim().email("Ingresa un correo electrónico válido.").max(254),
  contactPhone: colombianPhoneSchema.optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional(),
});

export const updateClientInputSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  contactEmail: z.string().trim().email().max(254).optional(),
  contactPhone: colombianPhoneSchema.optional().or(z.literal("")),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const inviteOperatorInputSchema = z.object({
  clientId: uuidSchema,
  email: z.string().trim().email("Ingresa un correo electrónico válido.").max(254),
  fullName: z.string().trim().min(2, "Ingresa el nombre completo.").max(120),
});

export interface ClientListItem {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "INACTIVE";
  contactEmail: string;
  contactPhone: string | null;
  createdAt: Date;
  raffleCount: number;
  activeOperatorCount: number;
}

export async function listClients(
  actor: SuperAdminActor,
  filters: { search?: string; status?: "ACTIVE" | "INACTIVE"; page: number; pageSize: number },
): Promise<{ items: ClientListItem[]; total: number }> {
  return withAuthenticatedRls(actor.userId, async (tx) => {
    const conditions = [];
    if (filters.status) {
      conditions.push(eq(clients.status, filters.status));
    }
    if (filters.search?.trim()) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(clients.name, pattern),
          ilike(clients.slug, pattern),
          ilike(clients.contactEmail, pattern),
        ),
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (filters.page - 1) * filters.pageSize;

    const [countRow] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(clients)
      .where(whereClause);

    const rows = await tx
      .select({
        id: clients.id,
        name: clients.name,
        slug: clients.slug,
        status: clients.status,
        contactEmail: clients.contactEmail,
        contactPhone: clients.contactPhone,
        createdAt: clients.createdAt,
        raffleCount: sql<number>`(
          SELECT count(*)::int FROM public.raffles r WHERE r.client_id = ${clients.id}
        )`,
        activeOperatorCount: sql<number>`(
          SELECT count(*)::int FROM public.client_memberships cm
          WHERE cm.client_id = ${clients.id} AND cm.is_active = true
        )`,
      })
      .from(clients)
      .where(whereClause)
      .orderBy(desc(clients.createdAt))
      .limit(filters.pageSize)
      .offset(offset);

    return {
      items: rows,
      total: countRow?.total ?? 0,
    };
  });
}

export async function getClientById(actor: SuperAdminActor, clientId: string) {
  const safeId = uuidSchema.parse(clientId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [client] = await tx.select().from(clients).where(eq(clients.id, safeId)).limit(1);
    if (!client) {
      throw createNotFoundError("El cliente solicitado no existe.");
    }

    const memberships = await tx
      .select({
        id: clientMemberships.id,
        userId: clientMemberships.userId,
        fullName: profiles.fullName,
        role: clientMemberships.role,
        isActive: clientMemberships.isActive,
        createdAt: clientMemberships.createdAt,
      })
      .from(clientMemberships)
      .innerJoin(profiles, eq(profiles.id, clientMemberships.userId))
      .where(eq(clientMemberships.clientId, safeId))
      .orderBy(desc(clientMemberships.createdAt));

    const assignedRaffles = await tx
      .select({
        id: raffles.id,
        slug: raffles.slug,
        title: raffles.title,
        status: raffles.status,
        drawAt: raffles.drawAt,
        ticketPriceCop: raffles.ticketPriceCop,
      })
      .from(raffles)
      .where(eq(raffles.clientId, safeId))
      .orderBy(desc(raffles.createdAt));

    return { client, memberships, assignedRaffles };
  });
}

export async function createClient(
  actor: SuperAdminActor,
  rawInput: unknown,
  correlationId: string,
) {
  const input = createClientInputSchema.parse(rawInput);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const existingSlug = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.slug, input.slug))
      .limit(1);

    if (existingSlug.length > 0) {
      throw createConflictError("Ya existe un cliente registrado con ese identificador (slug).");
    }

    const [created] = await tx
      .insert(clients)
      .values({
        name: input.name,
        slug: input.slug,
        status: "ACTIVE",
        contactEmail: input.contactEmail.toLowerCase(),
        contactPhone: input.contactPhone || null,
        notes: input.notes ?? null,
        createdBy: actor.userId,
      })
      .returning();

    if (!created) {
      throw new Error("Client creation returned no record.");
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: created.id,
      entityType: "client",
      entityId: created.id,
      action: "CLIENT_CREATED",
      newState: { name: created.name, slug: created.slug, status: created.status },
    });

    return created;
  });
}

export async function updateClient(
  actor: SuperAdminActor,
  clientId: string,
  rawInput: unknown,
  correlationId: string,
) {
  const safeId = uuidSchema.parse(clientId);
  const input = updateClientInputSchema.parse(rawInput);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [existing] = await tx.select().from(clients).where(eq(clients.id, safeId)).limit(1);
    if (!existing) {
      throw createNotFoundError("El cliente no existe.");
    }

    const [updated] = await tx
      .update(clients)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.contactEmail !== undefined
          ? { contactEmail: input.contactEmail.toLowerCase() }
          : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      })
      .where(eq(clients.id, safeId))
      .returning();

    if (!updated) {
      throw createNotFoundError("No fue posible actualizar el cliente.");
    }

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: updated.id,
      entityType: "client",
      entityId: updated.id,
      action:
        input.status && input.status !== existing.status
          ? input.status === "INACTIVE"
            ? "CLIENT_DEACTIVATED"
            : "CLIENT_ACTIVATED"
          : "CLIENT_UPDATED",
      previousState: { status: existing.status, name: existing.name },
      newState: { status: updated.status, name: updated.name },
    });

    return updated;
  });
}

export async function inviteClientOperator(
  actor: SuperAdminActor,
  rawInput: unknown,
  correlationId: string,
) {
  const input = inviteOperatorInputSchema.parse(rawInput);

  // Verify tenant existence and ACTIVE status under RLS before calling Supabase Auth Admin.
  await withAuthenticatedRls(actor.userId, async (tx) => {
    const [client] = await tx
      .select({ id: clients.id, status: clients.status })
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);

    if (!client) {
      throw createNotFoundError("El cliente especificado no existe.");
    }
    if (client.status !== "ACTIVE") {
      throw createConflictError("No puedes invitar operadores a un cliente desactivado.");
    }
  });

  const adminSupabase = createSupabaseAdminClient();
  const normalizedEmail = input.email.toLowerCase();
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();

  // Check whether an auth account already exists for this email before issuing an invite.
  const { data: listData, error: listError } = await adminSupabase.auth.admin.listUsers({
    page: 1,
    perPage: 500,
  });
  if (listError) {
    throw listError;
  }

  let userId = listData.users.find((u) => u.email?.toLowerCase() === normalizedEmail)?.id;
  let invitationSent = false;

  if (!userId) {
    const { data: invited, error: inviteError } = await adminSupabase.auth.admin.inviteUserByEmail(
      normalizedEmail,
      {
        data: { full_name: input.fullName },
        redirectTo: `${NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/set-password`,
      },
    );

    if (inviteError || !invited.user) {
      throw inviteError ?? new Error("Failed to invite user via Supabase Auth Admin.");
    }
    userId = invited.user.id;
    invitationSent = true;
  }

  const membership = await withAuthenticatedRls(actor.userId, async (tx) => {
    const [membership] = await tx
      .insert(clientMemberships)
      .values({
        clientId: input.clientId,
        userId,
        role: "CLIENT_OPERATOR",
        isActive: true,
        invitedBy: actor.userId,
      })
      .onConflictDoUpdate({
        target: [clientMemberships.clientId, clientMemberships.userId],
        set: { isActive: true },
      })
      .returning();

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: input.clientId,
      entityType: "client_membership",
      entityId: membership?.id ?? userId,
      action: "OPERATOR_INVITED",
      newState: { userId, role: "CLIENT_OPERATOR", isActive: true },
    });

    return membership;
  });

  if (!membership) {
    throw new Error("Operator invitation returned no membership.");
  }

  return { ...membership, invitationSent };
}

export async function setMembershipActiveState(
  actor: SuperAdminActor,
  membershipId: string,
  isActive: boolean,
  correlationId: string,
) {
  const safeId = uuidSchema.parse(membershipId);

  return withAuthenticatedRls(actor.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(clientMemberships)
      .where(eq(clientMemberships.id, safeId))
      .limit(1);

    if (!existing) {
      throw createNotFoundError("La membresía no existe.");
    }

    const [updated] = await tx
      .update(clientMemberships)
      .set({ isActive })
      .where(eq(clientMemberships.id, safeId))
      .returning();

    await recordAuditInTx(tx, {
      correlationId,
      actorUserId: actor.userId,
      actorRole: "SUPER_ADMIN",
      clientId: existing.clientId,
      entityType: "client_membership",
      entityId: safeId,
      action: isActive ? "OPERATOR_ACTIVATED" : "OPERATOR_REVOKED",
      previousState: { isActive: existing.isActive },
      newState: { isActive },
    });

    return updated;
  });
}
