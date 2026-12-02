"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function RaffleSubnav({ raffleId }: { raffleId: string }) {
  const pathname = usePathname();
  const base = `/dashboard/raffles/${raffleId}`;

  const tabs = [
    { href: base, label: "Inicio" },
    { href: `${base}/reservations`, label: "Reservas" },
    { href: `${base}/payments`, label: "Pagos" },
    { href: `${base}/promotion`, label: "Promoción" },
  ];

  return (
    <nav
      aria-label="Secciones de la rifa"
      className="flex flex-wrap gap-2 rounded-2xl border border-brand-border bg-brand-surface p-2"
    >
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex min-h-10 items-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              active
                ? "bg-brand-ink text-brand-cream"
                : "text-brand-ink hover:bg-brand-sage-soft/60"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
