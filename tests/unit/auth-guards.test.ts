import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/shared/errors/app-error";

const mockGetUser = vi.fn();
const mockGetAal = vi.fn();
const mockWithAuthenticatedRls = vi.fn();

vi.mock("@/infrastructure/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      mfa: {
        getAuthenticatorAssuranceLevel: mockGetAal,
      },
    },
  })),
}));

vi.mock("@/infrastructure/database/client", () => ({
  withAuthenticatedRls: mockWithAuthenticatedRls,
}));

describe("Auth RBAC and MFA enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated callers with 401 UNAUTHORIZED", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const { requireSuperAdmin, requireClientOperator } =
      await import("@/modules/auth/auth.service");

    await expect(requireSuperAdmin()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
    await expect(requireClientOperator()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
  });

  it("rejects SUPER_ADMIN without AAL2 MFA with 403 MFA_REQUIRED", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "11111111-1111-4111-8111-111111111111", email: "admin@sortia.local" } },
      error: null,
    });
    mockGetAal.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    mockWithAuthenticatedRls.mockResolvedValue({
      profile: {
        id: "11111111-1111-4111-8111-111111111111",
        fullName: "Admin",
        platformRole: "SUPER_ADMIN",
        isActive: true,
      },
      memberships: [],
    });

    const { requireSuperAdmin } = await import("@/modules/auth/auth.service");
    await expect(requireSuperAdmin()).rejects.toMatchObject({
      code: "MFA_REQUIRED",
      statusCode: 403,
    });
  });

  it("allows active SUPER_ADMIN with AAL2 MFA", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "11111111-1111-4111-8111-111111111111", email: "admin@sortia.local" } },
      error: null,
    });
    mockGetAal.mockResolvedValue({ data: { currentLevel: "aal2", nextLevel: "aal2" } });
    mockWithAuthenticatedRls.mockResolvedValue({
      profile: {
        id: "11111111-1111-4111-8111-111111111111",
        fullName: "Admin",
        platformRole: "SUPER_ADMIN",
        isActive: true,
      },
      memberships: [],
    });

    const { requireSuperAdmin } = await import("@/modules/auth/auth.service");
    const actor = await requireSuperAdmin();
    expect(actor.role).toBe("SUPER_ADMIN");
  });

  it("blocks CLIENT_OPERATOR from accessing another tenant clientId", async () => {
    const clientNorth = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const clientSouth = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    mockGetUser.mockResolvedValue({
      data: { user: { id: "22222222-2222-4222-8222-222222222222", email: "op@sortia.local" } },
      error: null,
    });
    mockGetAal.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" } });
    mockWithAuthenticatedRls.mockResolvedValue({
      profile: {
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Operador Norte",
        platformRole: "USER",
        isActive: true,
      },
      memberships: [
        {
          clientId: clientNorth,
          clientName: "Cliente Norte",
          clientSlug: "cliente-norte",
          role: "CLIENT_OPERATOR",
        },
      ],
    });

    const { requireClientOperator } = await import("@/modules/auth/auth.service");
    await expect(requireClientOperator(clientSouth)).rejects.toBeInstanceOf(AppError);
    await expect(requireClientOperator(clientSouth)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });

    const allowed = await requireClientOperator(clientNorth);
    expect(allowed.clientIds).toEqual([clientNorth]);
  });
});
