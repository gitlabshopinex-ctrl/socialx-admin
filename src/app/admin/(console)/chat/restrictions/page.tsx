"use client";

import { useState } from "react";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import { ResourceView, type BulkAction, type ResourceAction } from "@/admin/resource-view";
import { Badge, Button, Card, ConfirmDialog, PageHeader, StatCard, useToast } from "@/admin/ui";
import { Avatar, IdChip } from "@/admin/components/ui-pro";
import { IconLock, IconShield } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { chatRestrictionsPage, ChatSettingsSchema, type ChatRestriction, type ChatSettings } from "@/contracts/chat";

export default function ChatRestrictionsPage() {
  const session = useSession();
  const toast = useToast();
  const [pendingGlobal, setPendingGlobal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(0);

  const settings = useResource<ChatSettings>({
    path: "/admin-api/socialx/chat/settings",
    schema: ChatSettingsSchema,
  });

  const canWrite = session.permissions.includes("chat:settings:write");
  const canRestrict = session.permissions.includes("chat:restrict");

  async function toggleGlobal(values: Record<string, string>) {
    setBusy(true);
    try {
      const enabled = !settings.data?.messagingEnabled;
      await adminFetch("/admin-api/socialx/chat/restrictions/global", {
        method: "POST",
        body: { enabled, reason: values.reason },
      });
      toast.push({
        tone: "success",
        title: enabled ? "Messaging enabled platform-wide" : "Messaging disabled platform-wide",
        description: "SocialX confirmed and persisted the change.",
      });
      setPendingGlobal(false);
      await settings.refresh();
      setKey((current) => current + 1);
    } catch (error) {
      toast.push({ tone: "error", title: "SocialX rejected the change", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  const actions: ResourceAction<ChatRestriction>[] = [
    {
      id: "lift",
      label: "Lift",
      permission: "chat:restrict",
      confirm: (restriction) => ({
        title: `Lift restriction for ${restriction.user ? `@${restriction.user.username}` : "this scope"}?`,
        body: "SocialX will remove every active chat restriction on this account and restore messaging access.",
        confirmLabel: "Lift restriction",
      }),
      request: (restriction) => ({
        method: "POST",
        path: `/admin-api/socialx/chat/accounts/${restriction.user?.id ?? ""}/unrestrict`,
      }),
      successMessage: () => "Restriction lifted by SocialX",
    },
  ];

  const bulk: BulkAction[] = [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chat Restrictions"
        description="Centralised messaging controls. Every restriction records a reason, administrator, duration and status."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Global messaging"
          value={settings.data?.messagingEnabled ? "Enabled" : "Disabled"}
          tone={settings.data?.messagingEnabled ? "success" : "danger"}
          hint={settings.data?.updatedBy ? `Last changed by ${settings.data.updatedBy}` : "Platform-wide switch"}
          loading={settings.loading}
          icon={<IconShield size={16} />}
        />
        <StatCard
          label="Message rate limit"
          value={`${settings.data?.messageRateLimitPerMinute ?? 0}/min`}
          hint="Enforced by the SocialX backend"
          loading={settings.loading}
          icon={<IconLock size={16} />}
        />
        <StatCard
          label="Spam protection"
          value={settings.data?.spamProtectionEnabled ? "On" : "Off"}
          tone={settings.data?.spamProtectionEnabled ? "success" : "warning"}
          hint={`Threshold ${settings.data?.spamThreshold ?? 0}`}
          loading={settings.loading}
        />
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="text-sm font-semibold text-white">Platform-wide messaging kill switch</p>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-500">
            Disabling messaging makes SocialX refuse chat content operations for every account. Restriction and
            settings controls stay available so the platform can be restored during an incident.
          </p>
        </div>
        <Button
          variant={settings.data?.messagingEnabled ? "danger" : "primary"}
          disabled={!canWrite || settings.loading}
          onClick={() => setPendingGlobal(true)}
        >
          <IconLock size={14} />
          {settings.data?.messagingEnabled ? "Disable messaging globally" : "Enable messaging globally"}
        </Button>
      </Card>

      {!canRestrict ? (
        <p className="rounded-lg border border-socialx-border bg-socialx-panel px-4 py-3 text-xs text-zinc-500">
          Your role can view account metadata but cannot manage restrictions. Ask a Moderator, Admin or Super Admin.
        </p>
      ) : null}

      <ResourceView<ChatRestriction>
        key={key}
        session={session}
        title="Restriction history"
        description="Account-level and global restrictions with full accountability."
        endpoint="/admin-api/socialx/chat/restrictions"
        schema={chatRestrictionsPage}
        searchPlaceholder="Search reason or username…"
        filters={[
          { key: "status", label: "status", options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "lifted", label: "Lifted" },
            { value: "expired", label: "Expired" },
          ] },
          { key: "scope", label: "scope", options: [
            { value: "all", label: "All" },
            { value: "user", label: "Account" },
            { value: "global", label: "Global" },
          ] },
        ]}
        columns={[
          {
            key: "target",
            label: "Target",
            render: (restriction) => restriction.scope === "global" ? (
              <Badge tone="danger">Platform-wide</Badge>
            ) : restriction.user ? (
              <div className="flex items-center gap-2">
                <Avatar name={restriction.user.displayName} size={26} />
                <span className="text-xs text-zinc-200">@{restriction.user.username}</span>
              </div>
            ) : <span className="text-xs text-zinc-600">unknown</span>,
          },
          { key: "kind", label: "Type", render: (r) => <Badge tone={r.kind === "disabled" ? "danger" : "warning"}>{r.kind.replace("_", " ")}</Badge> },
          { key: "reason", label: "Reason", render: (r) => <span className="block max-w-xs text-xs text-zinc-300">{r.reason}</span> },
          {
            key: "admin",
            label: "Applied by",
            render: (r) => (
              <div>
                <p className="text-xs text-zinc-300">{r.adminEmail ?? "system"}</p>
                <IdChip value={r.adminId} label="admin id" />
              </div>
            ),
          },
          {
            key: "duration",
            label: "Duration",
            render: (r) => (
              <span className="text-xs text-zinc-400">
                {r.durationHours ? `${r.durationHours}h` : "Indefinite"}
                {r.rateLimitPerMinute ? ` · ${r.rateLimitPerMinute}/min` : ""}
              </span>
            ),
          },
          { key: "expiresAt", label: "Expires", render: (r) => <span className="text-xs text-zinc-500">{r.expiresAt ? formatDate(r.expiresAt) : "—"}</span> },
          {
            key: "status",
            label: "Status",
            render: (r) => <Badge tone={r.status === "active" ? "danger" : r.status === "lifted" ? "neutral" : "warning"}>{r.status}</Badge>,
          },
          { key: "createdAt", label: "Applied", render: (r) => <span className="text-xs text-zinc-500">{relativeTime(r.createdAt)}</span> },
        ]}
        actions={actions}
        bulkActions={bulk}
        emptyMessage="No chat restrictions recorded."
        rowKey={(restriction) => restriction.id}
      />

      <ConfirmDialog
        open={pendingGlobal}
        busy={busy}
        tone="danger"
        title={settings.data?.messagingEnabled ? "Disable messaging for every SocialX user?" : "Re-enable messaging platform-wide?"}
        body={
          settings.data?.messagingEnabled
            ? "SocialX will refuse chat content operations for all accounts until messaging is re-enabled."
            : "SocialX will resume normal messaging for all accounts."
        }
        impact="This affects the entire SocialX user base immediately."
        confirmLabel={settings.data?.messagingEnabled ? "Disable messaging" : "Enable messaging"}
        fields={[{ key: "reason", label: "Reason (recorded with your administrator id)", type: "textarea", required: true }]}
        onCancel={() => setPendingGlobal(false)}
        onConfirm={(values) => void toggleGlobal(values)}
      />
    </div>
  );
}
