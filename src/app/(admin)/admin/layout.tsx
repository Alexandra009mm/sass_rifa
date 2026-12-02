import { redirect } from "next/navigation";
import { getAuthenticatedIdentity } from "@/modules/auth/auth.service";
import { AppShell, type NavItem } from "@/components/layouts/app-shell";

export const dynamic = "force-dynamic";

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: "/admin", label: "Inicio" },
  { href: "/admin/clients", label: "Clientes" },
  { href: "/admin/raffles", label: "Rifas" },
  { href: "/admin/audit", label: "Auditoría" },
];

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const identity = await getAuthenticatedIdentity();
  if (!identity) {
    redirect("/login?next=/admin");
  }

  if (!identity.isActive) {
    redirect("/login");
  }

  if (identity.platformRole !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  if (identity.aalLevel !== "aal2") {
    redirect("/mfa");
  }

  return (
    <AppShell
      brandTitle="Sortia Administración"
      userLabel={identity.fullName}
      roleLabel="SUPER_ADMIN"
      navItems={ADMIN_NAV_ITEMS}
      variant="admin"
    >
      {children}
    </AppShell>
  );
}
