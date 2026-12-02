interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  emphasis?: boolean;
}

export function StatCard({ label, value, hint, emphasis = false }: StatCardProps) {
  return (
    <article
      className={`rounded-2xl border p-4 sm:p-5 ${
        emphasis
          ? "border-brand-olive/60 bg-brand-sage-soft/65"
          : "border-brand-border bg-brand-surface"
      }`}
    >
      <p className="text-xs font-semibold tracking-wide text-brand-forest uppercase">{label}</p>
      <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-brand-ink sm:text-3xl">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-brand-muted">{hint}</p> : null}
    </article>
  );
}
