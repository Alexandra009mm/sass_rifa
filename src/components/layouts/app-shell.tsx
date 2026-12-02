"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";

export interface NavItem {
  href: string;
  label: string;
}

interface AppShellProps {
  brandTitle: string;
  userLabel: string;
  roleLabel: string;
  navItems: NavItem[];
  variant: "admin" | "operator";
  children: React.ReactNode;
}

export function AppShell({
  brandTitle,
  userLabel,
  roleLabel,
  navItems,
  variant,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const headerBg =
    variant === "admin"
      ? "bg-brand-sage border-brand-olive/45"
      : "bg-brand-sage-soft border-brand-border";

  function isActive(href: string) {
    if (href === "/admin" || href === "/dashboard") {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-screen bg-brand-cream text-brand-ink">
      <header className={`border-b px-4 py-3 sm:px-6 ${headerBg}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
              aria-label={mobileOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-brand-border-strong bg-brand-surface text-brand-ink lg:hidden"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <Link
              href={variant === "admin" ? "/admin" : "/dashboard"}
              className="flex items-center gap-3"
            >
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-ink text-sm font-bold text-brand-cream">
                S
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-brand-ink">{brandTitle}</p>
                <p className="truncate text-xs text-brand-forest">
                  {userLabel} · {roleLabel}
                </p>
              </div>
            </Link>
          </div>
          <LogoutButton />
        </div>
      </header>

      {mobileOpen ? (
        <nav
          id="mobile-navigation"
          aria-label="Navegación móvil"
          className="border-b border-brand-border bg-brand-surface px-4 py-3 lg:hidden"
        >
          <ul className="space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex min-h-11 items-center rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-brand-ink text-brand-cream"
                        : "text-brand-ink hover:bg-brand-sage-soft/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Navegación principal">
          <nav className="sticky top-6 rounded-2xl border border-brand-border bg-brand-surface p-2.5">
            <ul className="space-y-1">
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`flex min-h-11 items-center rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                        active
                          ? "bg-brand-ink text-brand-cream"
                          : "text-brand-ink hover:bg-brand-sage-soft/60"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
