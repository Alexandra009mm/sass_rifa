import { redirect } from "next/navigation";
import { getAuthenticatedIdentity } from "@/modules/auth/auth.service";
import { LogoutButton } from "@/components/auth/logout-button";
import { AppShell, type NavItem } from "@/components/layouts/app-shell";

export const dynamic = "force-dynamic";

const OPERATOR_NAV_ITEMS: NavItem[] = [{ href: "/dashboard", label: "Inicio" }];

export default async function OperatorLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const identity = await getAuthenticatedIdentity();
  if (!identity) {
    redirect("/login?next=/dashboard");
  }

  if (identity.platformRole === "SUPER_ADMIN") {
    redirect(identity.aalLevel === "aal2" ? "/admin" : "/mfa");
  }

  if (!identity.isActive || identity.activeMemberships.length === 0) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-brand-cream px-4">
        <div className="max-w-md rounded-2xl border border-brand-border bg-brand-surface p-6 text-center">
          <h1 className="text-lg font-bold text-brand-ink">Cuenta sin acceso operativo</h1>
          <p className="mt-2 text-sm text-brand-muted">
            Tu membresía o cliente no se encuentra activo en este momento. Comunícate con la
            administración de Sortia.
          </p>
          <div className="mt-5 flex justify-center">
            <LogoutButton />
          </div>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      brandTitle="Panel de Operador"
      userLabel={identity.fullName}
      roleLabel={identity.activeMemberships[0]?.clientName ?? "Operador"}
      navItems={OPERATOR_NAV_ITEMS}
      variant="operator"
    >
      {children}
    </AppShell>
  );
}
