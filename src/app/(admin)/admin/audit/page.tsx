import { PageHeader } from "@/components/ui/page-header";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { listAuditLogsForAdmin } from "@/modules/reporting/reporting.service";
import { formatBogotaDateTime } from "@/shared/validation/colombia";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const actor = await requireSuperAdmin();
  const { items, total } = await listAuditLogsForAdmin(actor, { page: 1, pageSize: 50 });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Seguridad y cumplimiento"
        title="Registro de auditoría"
        description={`Bitácora inmutable de operaciones administrativas y financieras (${total} registros).`}
      />

      <div className="grid gap-3 md:hidden">
        {items.map((log) => (
          <article
            key={log.id}
            className="space-y-2 rounded-2xl border border-brand-border bg-brand-surface p-4 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono rounded-md bg-brand-cream px-2 py-0.5 font-bold">
                {log.action}
              </span>
              <span className="text-brand-muted">{formatBogotaDateTime(log.createdAt)}</span>
            </div>
            <p className="text-brand-muted">
              Actor: <strong className="text-brand-ink">{log.actorRole}</strong> · Entidad:{" "}
              {log.entityType}
            </p>
            <p className="font-mono truncate text-[11px] text-brand-muted">
              Correlación: {log.correlationId}
            </p>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-brand-border bg-brand-surface md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-brand-border bg-brand-cream/70 uppercase text-brand-forest">
            <tr>
              <th className="px-4 py-3">Fecha (Colombia)</th>
              <th className="px-4 py-3">Acción</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Entidad</th>
              <th className="px-4 py-3">Correlación</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-border">
            {items.map((log) => (
              <tr key={log.id} className="hover:bg-brand-cream/35">
                <td className="px-4 py-3 whitespace-nowrap text-brand-muted">
                  {formatBogotaDateTime(log.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono rounded-md bg-brand-cream px-2 py-0.5 font-bold text-brand-ink">
                    {log.action}
                  </span>
                </td>
                <td className="px-4 py-3 font-medium text-brand-ink">{log.actorRole}</td>
                <td className="px-4 py-3 text-brand-muted">
                  {log.entityType} ({log.entityId.slice(0, 8)}...)
                </td>
                <td className="font-mono px-4 py-3 text-brand-muted">{log.correlationId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
