"use client";

import { useState } from "react";
import { AdminApiError, adminFetch, formatDate, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Modal, PageHeader, Select, TableSkeleton, useToast } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { ADMIN_ROLES, ROLE_LABELS, type AdminRole } from "@/contracts/rbac";
import { z } from "zod";

const AdminAccountSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(ADMIN_ROLES),
  status: z.string(),
  lastLoginAt: z.string().nullable().optional(),
  createdAt: z.string(),
  permissions: z.array(z.string()),
});

const AdminAccountsSchema = z.object({
  admins: z.array(AdminAccountSchema),
  policy: z.object({
    roles: z.record(z.string(), z.array(z.string())),
    rateLimit: z.object({ windowSeconds: z.number(), maxRequests: z.number() }),
  }),
});

type AdminAccount = z.infer<typeof AdminAccountSchema>;

export default function AdministratorsPage() {
  const session = useSession();
  const toast = useToast();
  const resource = useResource<z.infer<typeof AdminAccountsSchema>>({
    path: "/admin-api/admins",
    schema: AdminAccountsSchema,
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ admin: AdminAccount; action: "disable" | "reset" | "role"; role?: AdminRole } | null>(null);
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "support" as AdminRole });

  const isSuperAdmin = session.role === "super_admin";
  const admins = resource.data?.admins ?? [];

  async function create() {
    setBusy(true);
    try {
      await adminFetch("/admin-api/admins", { method: "POST", body: form });
      toast.push({ tone: "success", title: "Administrator created", description: `${form.email} can now sign in to this console.` });
      setCreateOpen(false);
      setForm({ email: "", name: "", password: "", role: "support" });
      await resource.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "Could not create administrator", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!pending) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (pending.action === "disable") body.status = pending.admin.status === "disabled" ? "active" : "disabled";
      if (pending.action === "reset") body.password = Math.random().toString(36).slice(2) + Math.random().toString(36).toUpperCase().slice(2, 8) + "!Aa1";
      if (pending.action === "role") body.role = pending.role;
      await adminFetch(`/admin-api/admins/${pending.admin.id}`, { method: "PATCH", body });
      toast.push({ tone: "success", title: "Administrator updated", description: "Their active sessions were revoked." });
      setPending(null);
      await resource.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "Update rejected", description: error instanceof AdminApiError ? error.message : "Unknown error" });
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administrators"
        description="Identities for this control center only. They are stored separately from SocialX accounts."
        actions={
          isSuperAdmin ? (
            <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
              New administrator
            </Button>
          ) : (
            <Badge tone="warning">read only · Super Admin required</Badge>
          )
        }
      />

      {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

      <Card>
        {resource.loading ? (
          <TableSkeleton rows={4} cols={4} />
        ) : admins.length === 0 ? (
          <EmptyState message="No administrator accounts found." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                  <th className="px-4 py-3 font-medium">Administrator</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Last login</th>
                  <th className="px-4 py-3 font-medium">Permissions</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-socialx-border">
                {admins.map((admin) => (
                  <tr key={admin.id}>
                    <td className="px-4 py-3">
                      <p className="text-sm text-white">{admin.name}</p>
                      <p className="text-xs text-zinc-500">{admin.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={admin.role === "super_admin" ? "danger" : "info"}>{ROLE_LABELS[admin.role]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={admin.status === "active" ? "success" : "neutral"}>{admin.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500">{formatDate(admin.lastLoginAt ?? null)}</td>
                    <td className="px-4 py-3 text-xs text-zinc-500">{admin.permissions.length} permissions</td>
                    <td className="px-4 py-3 text-right">
                      {isSuperAdmin ? (
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Select
                            value={admin.role}
                            onChange={(role) => setPending({ admin, action: "role", role: role as AdminRole })}
                            options={ADMIN_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
                            className="py-1 text-xs"
                          />
                          <Button size="sm" variant="subtle" onClick={() => setPending({ admin, action: "reset" })}>
                            Reset password
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setPending({ admin, action: "disable" })}>
                            {admin.status === "disabled" ? "Enable" : "Disable"}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {resource.data ? (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-white">Enforced role matrix (returned by SocialX)</h2>
          <p className="mt-1 text-xs text-zinc-500">
            SocialX reported its own enforcement matrix at {resource.data.policy.rateLimit.maxRequests} requests per{" "}
            {resource.data.policy.rateLimit.windowSeconds}s per administrator. This console only mirrors it for UI
            purposes.
          </p>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {ADMIN_ROLES.map((role) => (
              <div key={role} className="rounded-lg border border-socialx-border bg-black/40 p-4">
                <p className="text-sm font-medium text-white">{ROLE_LABELS[role]}</p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {(resource.data?.policy.roles[role] ?? []).length} permissions enforced server-side
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {(resource.data?.policy.roles[role] ?? []).slice(0, 12).map((permission) => (
                    <span key={permission} className="rounded bg-zinc-900 px-2 py-1 text-[10px] text-zinc-400">
                      {permission}
                    </span>
                  ))}
                  {(resource.data?.policy.roles[role] ?? []).length > 12 ? (
                    <span className="text-[10px] text-zinc-600">+{(resource.data?.policy.roles[role] ?? []).length - 12} more</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Modal open={createOpen} title="Create administrator" onClose={() => setCreateOpen(false)}>
        <div className="space-y-4">
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Full name</span>
            <Input value={form.name} onChange={(value) => setForm((c) => ({ ...c, name: value }))} className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Email</span>
            <Input value={form.email} onChange={(value) => setForm((c) => ({ ...c, email: value }))} type="email" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Temporary password (min 10 chars)</span>
            <Input value={form.password} onChange={(value) => setForm((c) => ({ ...c, password: value }))} type="password" className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Role</span>
            <Select
              value={form.role}
              onChange={(role) => setForm((c) => ({ ...c, role: role as AdminRole }))}
              options={ADMIN_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
              className="mt-1 w-full"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="subtle" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy || form.email.length < 5 || form.name.length < 2 || form.password.length < 10}
              onClick={() => void create()}
            >
              {busy ? "Creating…" : "Create administrator"}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(pending)}
        busy={busy}
        tone={pending?.action === "disable" ? "danger" : "default"}
        title={
          pending?.action === "disable"
            ? `${pending.admin.status === "disabled" ? "Re-enable" : "Disable"} ${pending.admin.email}?`
            : pending?.action === "reset"
              ? `Reset the password for ${pending.admin.email}?`
              : `Change role of ${pending?.admin.email}?`
        }
        body={
          pending?.action === "reset"
            ? "A temporary password is generated by the console and all active sessions are revoked."
            : pending?.action === "disable"
              ? "The administrator will be signed out immediately and cannot log back in until re-enabled."
              : "The permission set enforced by SocialX changes immediately for this administrator."
        }
        confirmLabel="Apply"
        onCancel={() => setPending(null)}
        onConfirm={() => void apply()}
      />
    </div>
  );
}
