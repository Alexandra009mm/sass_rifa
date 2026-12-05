"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Building2, Loader2, MailPlus, Power, Search, Users } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import type { ClientListItem } from "@/modules/clients/client.service";
import { slugSchema } from "@/shared/validation/common";
import { colombianPhoneInputSchema } from "@/shared/validation/phone";

const createClientSchema = z.object({
  name: z.string().trim().min(2, "Ingresa el nombre del cliente.").max(120),
  slug: slugSchema,
  contactEmail: z.string().trim().email("Ingresa un correo válido.").max(254),
  contactPhone: colombianPhoneInputSchema.optional().or(z.literal("")),
});

const inviteOperatorSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresa el nombre del operador.").max(120),
  email: z.string().trim().email("Ingresa un correo válido.").max(254),
});

type CreateClientValues = z.infer<typeof createClientSchema>;
type InviteOperatorValues = z.infer<typeof inviteOperatorSchema>;

interface ClientsManagerProps {
  initialClients: ClientListItem[];
}

function slugifyClientName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function ClientsManager({ initialClients }: ClientsManagerProps) {
  const router = useRouter();
  const [clients, setClients] = useState<ClientListItem[]>(initialClients);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const [inviteTarget, setInviteTarget] = useState<ClientListItem | null>(null);
  const [toggleTarget, setToggleTarget] = useState<ClientListItem | null>(null);
  const [toggling, setToggling] = useState(false);
  const [detailClient, setDetailClient] = useState<{
    client: ClientListItem;
    memberships: Array<{
      id: string;
      fullName: string;
      role: string;
      isActive: boolean;
    }>;
    assignedRaffles: Array<{ id: string; slug: string; title: string; status: string }>;
  } | null>(null);

  const createForm = useForm<CreateClientValues>({
    resolver: zodResolver(createClientSchema),
    defaultValues: { name: "", slug: "", contactEmail: "", contactPhone: "" },
  });

  const inviteForm = useForm<InviteOperatorValues>({
    resolver: zodResolver(inviteOperatorSchema),
    defaultValues: { fullName: "", email: "" },
  });

  async function refreshClients() {
    const res = await fetch("/api/v1/admin/clients?page=1&pageSize=100", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { data: { items: ClientListItem[] } };
      setClients(json.data.items);
    }
  }

  async function onCreateClient(values: CreateClientValues) {
    setFeedback(null);
    const res = await fetch("/api/v1/admin/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });

    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setFeedback({ type: "error", text: json.error?.message ?? "No se pudo crear el cliente." });
      return;
    }

    createForm.reset();
    setShowCreateForm(false);
    setFeedback({ type: "success", text: "Cliente creado correctamente." });
    await refreshClients();
    router.refresh();
  }

  async function onInviteOperator(values: InviteOperatorValues) {
    if (!inviteTarget) {
      return;
    }
    setFeedback(null);

    const res = await fetch(`/api/v1/admin/clients/${inviteTarget.id}/invite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });

    const json = (await res.json()) as {
      data?: { invitationSent?: boolean };
      error?: { message?: string };
    };
    if (!res.ok) {
      setFeedback({
        type: "error",
        text: json.error?.message ?? "No se pudo enviar la invitación.",
      });
      return;
    }

    inviteForm.reset();
    setFeedback({
      type: "success",
      text: json.data?.invitationSent
        ? `Invitación enviada a ${values.email}. Debe abrir el correo y crear su contraseña.`
        : `La cuenta ${values.email} ya existía. Se activó su membresía; debe iniciar sesión con su contraseña actual.`,
    });
    setInviteTarget(null);
    await refreshClients();
  }

  async function confirmToggleStatus() {
    if (!toggleTarget) {
      return;
    }
    setToggling(true);
    setFeedback(null);

    try {
      const nextStatus = toggleTarget.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      const res = await fetch(`/api/v1/admin/clients/${toggleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo cambiar el estado del cliente.",
        });
        return;
      }

      setFeedback({
        type: "success",
        text:
          nextStatus === "INACTIVE"
            ? `Cliente "${toggleTarget.name}" desactivado. Sus operadores perdieron acceso.`
            : `Cliente "${toggleTarget.name}" reactivado correctamente.`,
      });
      setToggleTarget(null);
      await refreshClients();
    } finally {
      setToggling(false);
    }
  }

  async function openClientDetail(client: ClientListItem) {
    const res = await fetch(`/api/v1/admin/clients/${client.id}`, { cache: "no-store" });
    if (!res.ok) {
      return;
    }
    const json = (await res.json()) as {
      data: {
        memberships: Array<{ id: string; fullName: string; role: string; isActive: boolean }>;
        assignedRaffles: Array<{ id: string; slug: string; title: string; status: string }>;
      };
    };
    setDetailClient({
      client,
      memberships: json.data.memberships,
      assignedRaffles: json.data.assignedRaffles,
    });
  }

  async function toggleMembership(membershipId: string, currentActive: boolean) {
    const res = await fetch(`/api/v1/admin/memberships/${membershipId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !currentActive }),
    });
    if (res.ok && detailClient) {
      await openClientDetail(detailClient.client);
      await refreshClients();
    }
  }

  const filtered = clients.filter((c) => {
    const matchesStatus = statusFilter === "ALL" || c.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      c.contactEmail.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-5">
      {feedback ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-[#27471f]/30 bg-[#e4efda] text-[#27471f]"
              : "border-[#8c1d18]/30 bg-[#fbe4e2] text-[#8c1d18]"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-brand-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, slug o correo..."
              aria-label="Buscar clientes"
              className="min-h-11 w-full rounded-xl border border-brand-border-strong bg-brand-surface pr-3 pl-10 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
            aria-label="Filtrar clientes por estado"
            className="min-h-11 rounded-xl border border-brand-border-strong bg-brand-surface px-3 text-sm font-medium"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVE">Activos</option>
            <option value="INACTIVE">Inactivos</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest"
        >
          {showCreateForm ? "Cerrar formulario" : "Registrar cliente"}
        </button>
      </div>

      {showCreateForm ? (
        <form
          onSubmit={createForm.handleSubmit(onCreateClient)}
          className="space-y-4 rounded-2xl border border-brand-olive/50 bg-brand-surface p-5"
        >
          <h2 className="text-base font-bold text-brand-ink">Nuevo cliente</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="client-name" className="block text-sm font-semibold">
                Nombre comercial
              </label>
              <input
                id="client-name"
                type="text"
                {...createForm.register("name", {
                  onChange: (e) => {
                    if (!createForm.getFieldState("slug").isDirty) {
                      createForm.setValue("slug", slugifyClientName(e.target.value));
                    }
                  },
                })}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
                placeholder="Ej. Eventos del Norte SAS"
              />
              {createForm.formState.errors.name ? (
                <p className="mt-1 text-xs text-[#8c1d18]">
                  {createForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="client-slug" className="block text-sm font-semibold">
                Identificador único (slug)
              </label>
              <input
                id="client-slug"
                type="text"
                {...createForm.register("slug")}
                className="font-mono mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
                placeholder="eventos-del-norte"
              />
              {createForm.formState.errors.slug ? (
                <p className="mt-1 text-xs text-[#8c1d18]">
                  {createForm.formState.errors.slug.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="client-email" className="block text-sm font-semibold">
                Correo de contacto
              </label>
              <input
                id="client-email"
                type="email"
                {...createForm.register("contactEmail")}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
                placeholder="contacto@cliente.co"
              />
              {createForm.formState.errors.contactEmail ? (
                <p className="mt-1 text-xs text-[#8c1d18]">
                  {createForm.formState.errors.contactEmail.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="client-phone" className="block text-sm font-semibold">
                Celular (opcional)
              </label>
              <input
                id="client-phone"
                type="tel"
                {...createForm.register("contactPhone")}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong px-3.5 text-sm"
                placeholder="3001234567"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={createForm.formState.isSubmitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest disabled:opacity-60"
            >
              {createForm.formState.isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Guardar cliente
            </button>
          </div>
        </form>
      ) : null}

      {inviteTarget ? (
        <form
          onSubmit={inviteForm.handleSubmit(onInviteOperator)}
          className="space-y-4 rounded-2xl border border-brand-olive/60 bg-brand-sage-soft/45 p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-brand-ink">
              Invitar operador para {inviteTarget.name}
            </h2>
            <button
              type="button"
              onClick={() => setInviteTarget(null)}
              className="text-xs font-semibold text-brand-forest underline"
            >
              Cancelar
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="inv-name" className="block text-sm font-semibold">
                Nombre completo
              </label>
              <input
                id="inv-name"
                type="text"
                {...inviteForm.register("fullName")}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 text-sm"
              />
              {inviteForm.formState.errors.fullName ? (
                <p className="mt-1 text-xs text-[#8c1d18]">
                  {inviteForm.formState.errors.fullName.message}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="inv-email" className="block text-sm font-semibold">
                Correo electrónico
              </label>
              <input
                id="inv-email"
                type="email"
                {...inviteForm.register("email")}
                className="mt-1 min-h-11 w-full rounded-xl border border-brand-border-strong bg-white px-3.5 text-sm"
              />
              {inviteForm.formState.errors.email ? (
                <p className="mt-1 text-xs text-[#8c1d18]">
                  {inviteForm.formState.errors.email.message}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="submit"
            disabled={inviteForm.formState.isSubmitting}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-ink px-5 py-2 text-sm font-semibold text-brand-cream hover:bg-brand-forest disabled:opacity-60"
          >
            {inviteForm.formState.isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <MailPlus className="h-4 w-4" aria-hidden="true" />
            )}
            Enviar invitación
          </button>
        </form>
      ) : null}

      {detailClient ? (
        <section className="space-y-4 rounded-2xl border border-brand-border-strong bg-brand-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border pb-3">
            <div>
              <h2 className="text-base font-bold text-brand-ink">
                Detalle de {detailClient.client.name}
              </h2>
              <p className="text-xs text-brand-muted">{detailClient.client.contactEmail}</p>
            </div>
            <button
              type="button"
              onClick={() => setDetailClient(null)}
              className="text-xs font-semibold text-brand-forest underline"
            >
              Cerrar detalle
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-sm font-bold text-brand-ink">Operadores asignados</h3>
              {detailClient.memberships.length === 0 ? (
                <p className="mt-2 text-xs text-brand-muted">Sin operadores invitados.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {detailClient.memberships.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-brand-border px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-brand-ink">{m.fullName}</p>
                        <p className="text-brand-muted">{m.isActive ? "Activo" : "Revocado"}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleMembership(m.id, m.isActive)}
                        className="rounded-full border border-brand-border-strong px-3 py-1 font-semibold hover:bg-brand-sage-soft/50"
                      >
                        {m.isActive ? "Revocar" : "Reactivar"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-brand-ink">Rifas asignadas</h3>
              {detailClient.assignedRaffles.length === 0 ? (
                <p className="mt-2 text-xs text-brand-muted">Sin rifas asignadas.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {detailClient.assignedRaffles.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-brand-border px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-brand-ink">{r.title}</span>
                      <span className="font-mono text-brand-muted">{r.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No se encontraron clientes"
          description="Registra el primer cliente o ajusta los filtros de búsqueda."
        />
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {filtered.map((client) => (
              <article
                key={client.id}
                className="space-y-3 rounded-2xl border border-brand-border bg-brand-surface p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-brand-ink">{client.name}</h3>
                    <p className="font-mono truncate text-xs text-brand-muted">{client.slug}</p>
                    <p className="truncate text-xs text-brand-muted">{client.contactEmail}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      client.status === "ACTIVE"
                        ? "bg-[#e4efda] text-[#27471f]"
                        : "bg-[#fbe4e2] text-[#8c1d18]"
                    }`}
                  >
                    {client.status === "ACTIVE" ? "Activo" : "Inactivo"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-brand-muted">
                  <span>{client.raffleCount} rifas</span>
                  <span>·</span>
                  <span>{client.activeOperatorCount} operadores</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void openClientDetail(client)}
                    className="min-h-10 rounded-full border border-brand-border-strong px-3 py-1.5 text-xs font-semibold"
                  >
                    Detalle
                  </button>
                  <button
                    type="button"
                    disabled={client.status !== "ACTIVE"}
                    onClick={() => setInviteTarget(client)}
                    className="min-h-10 rounded-full border border-brand-border-strong px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    Invitar operador
                  </button>
                  <button
                    type="button"
                    onClick={() => setToggleTarget(client)}
                    className="min-h-10 rounded-full border border-brand-border-strong px-3 py-1.5 text-xs font-semibold"
                  >
                    {client.status === "ACTIVE" ? "Desactivar" : "Activar"}
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-brand-border bg-brand-surface md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-brand-border bg-brand-cream/70 text-xs uppercase text-brand-forest">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Rifas</th>
                  <th className="px-4 py-3">Operadores</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {filtered.map((client) => (
                  <tr key={client.id} className="hover:bg-brand-cream/35">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-ink">{client.name}</p>
                      <p className="font-mono text-xs text-brand-muted">{client.slug}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-muted">{client.contactEmail}</td>
                    <td className="tabular-nums px-4 py-3">{client.raffleCount}</td>
                    <td className="tabular-nums px-4 py-3">{client.activeOperatorCount}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          client.status === "ACTIVE"
                            ? "bg-[#e4efda] text-[#27471f]"
                            : "bg-[#fbe4e2] text-[#8c1d18]"
                        }`}
                      >
                        {client.status === "ACTIVE" ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void openClientDetail(client)}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                        >
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          Detalle
                        </button>
                        <button
                          type="button"
                          disabled={client.status !== "ACTIVE"}
                          onClick={() => setInviteTarget(client)}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50 disabled:opacity-50"
                        >
                          <MailPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          Invitar
                        </button>
                        <button
                          type="button"
                          onClick={() => setToggleTarget(client)}
                          className="inline-flex items-center gap-1 rounded-full border border-brand-border-strong px-3 py-1 text-xs font-semibold hover:bg-brand-sage-soft/50"
                        >
                          <Power className="h-3.5 w-3.5" aria-hidden="true" />
                          {client.status === "ACTIVE" ? "Desactivar" : "Activar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.status === "ACTIVE"
            ? "¿Desactivar este cliente?"
            : "¿Reactivar este cliente?"
        }
        description={
          toggleTarget?.status === "ACTIVE"
            ? `Los operadores de "${toggleTarget.name}" perderán acceso inmediato a su panel hasta que lo reactives.`
            : `Los operadores activos de "${toggleTarget?.name}" recuperarán acceso a sus rifas.`
        }
        confirmLabel={toggleTarget?.status === "ACTIVE" ? "Sí, desactivar" : "Sí, reactivar"}
        destructive={toggleTarget?.status === "ACTIVE"}
        loading={toggling}
        onConfirm={confirmToggleStatus}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
