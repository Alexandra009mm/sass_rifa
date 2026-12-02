import { and, eq } from "drizzle-orm";
import { withAuthenticatedRls } from "@/infrastructure/database/client";
import { clientMemberships, clients, profiles } from "@/infrastructure/database/schema";
import { createSupabaseServerClient } from "@/infrastructure/supabase/server";
import {
  createForbiddenError,
  createMfaRequiredError,
  createUnauthorizedError,
} from "@/shared/errors/app-error";

export type PlatformRole = "SUPER_ADMIN" | "USER";

export interface AuthenticatedIdentity {
  userId: string;
  email: string | null;
  fullName: string;
  platformRole: PlatformRole;
  isActive: boolean;
  aalLevel: "aal1" | "aal2" | null;
  nextAalLevel: "aal1" | "aal2" | null;
  activeMemberships: Array<{
    clientId: string;
    clientName: string;
    clientSlug: string;
    role: "CLIENT_OPERATOR";
  }>;
}

export interface SuperAdminActor {
  userId: string;
  email: string | null;
  fullName: string;
  role: "SUPER_ADMIN";
}

export interface ClientOperatorActor {
  userId: string;
  email: string | null;
  fullName: string;
  role: "CLIENT_OPERATOR";
  clientIds: string[];
}

/**
 * Resolves the verified Supabase Auth user and authoritative PostgreSQL profile/memberships.
 * Never trusts mutable user_metadata or unverified session cookies for authorization.
 */
export async function getAuthenticatedIdentity(): Promise<AuthenticatedIdentity | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  const dbIdentity = await withAuthenticatedRls(user.id, async (tx) => {
    const [profile] = await tx
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        platformRole: profiles.platformRole,
        isActive: profiles.isActive,
      })
      .from(profiles)
      .where(eq(profiles.id, user.id))
      .limit(1);

    if (!profile) {
      return null;
    }

    const memberships = await tx
      .select({
        clientId: clientMemberships.clientId,
        clientName: clients.name,
        clientSlug: clients.slug,
        role: clientMemberships.role,
      })
      .from(clientMemberships)
      .innerJoin(clients, eq(clients.id, clientMemberships.clientId))
      .where(
        and(
          eq(clientMemberships.userId, user.id),
          eq(clientMemberships.isActive, true),
          eq(clients.status, "ACTIVE"),
        ),
      );

    return {
      profile,
      memberships,
    };
  });

  if (!dbIdentity) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    fullName: dbIdentity.profile.fullName,
    platformRole: dbIdentity.profile.platformRole,
    isActive: dbIdentity.profile.isActive,
    aalLevel:
      aalData?.currentLevel === "aal2" ? "aal2" : aalData?.currentLevel === "aal1" ? "aal1" : null,
    nextAalLevel:
      aalData?.nextLevel === "aal2" ? "aal2" : aalData?.nextLevel === "aal1" ? "aal1" : null,
    activeMemberships: dbIdentity.memberships,
  };
}

/**
 * Ensures the caller is an active SUPER_ADMIN who has completed MFA verification (AAL2).
 */
export async function requireSuperAdmin(): Promise<SuperAdminActor> {
  const identity = await getAuthenticatedIdentity();
  if (!identity) {
    throw createUnauthorizedError();
  }

  if (!identity.isActive || identity.platformRole !== "SUPER_ADMIN") {
    throw createForbiddenError("Acceso restringido al administrador de la plataforma.");
  }

  if (identity.aalLevel !== "aal2") {
    throw createMfaRequiredError();
  }

  return {
    userId: identity.userId,
    email: identity.email,
    fullName: identity.fullName,
    role: "SUPER_ADMIN",
  };
}

/**
 * Ensures the caller is an active CLIENT_OPERATOR with at least one active client membership,
 * and optionally verifies ownership of a specific target clientId.
 */
export async function requireClientOperator(
  requiredClientId?: string,
): Promise<ClientOperatorActor> {
  const identity = await getAuthenticatedIdentity();
  if (!identity) {
    throw createUnauthorizedError();
  }

  if (!identity.isActive) {
    throw createForbiddenError("Tu cuenta se encuentra desactivada.");
  }

  if (identity.activeMemberships.length === 0) {
    throw createForbiddenError(
      "Tu usuario no cuenta con un cliente activo asignado. Contacta al administrador.",
    );
  }

  const clientIds = identity.activeMemberships.map((m) => m.clientId);

  if (requiredClientId && !clientIds.includes(requiredClientId)) {
    throw createForbiddenError("No tienes autorización para acceder a este cliente.");
  }

  return {
    userId: identity.userId,
    email: identity.email,
    fullName: identity.fullName,
    role: "CLIENT_OPERATOR",
    clientIds,
  };
}
