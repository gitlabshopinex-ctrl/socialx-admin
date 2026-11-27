"use client";

import { useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { Badge, Button, Card, ConfirmDialog, useToast } from "@/admin/ui";
import { Avatar, IdChip, KeyValue, Section, SidePanel, StatusDot } from "@/admin/components/ui-pro";
import { IconLock, IconShield } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { chatAccountsPage, type ChatAccount } from "@/contracts/chat";
import { z } from "zod";

const AccountDetailSchema = z.object({
  account: z.object({
    id: z.string(), username: z.string(), displayName: z.string(),
    accountStatus: z.string(), chatEnabled: z.boolean(), chatStatus: z.string(),
    conversationCount: z.number(), messageCount: z.number(), reportCount: z.number(),
    lastMessageAt: z.string().nullable().optional(), createdAt: z.string(),
    activeRestriction: z.unknown().nullable().optional(),
  }),
  restrictions: z.array(z.object({
    id: z.string(), kind: z.string(), reason: z.string(), status: z.string(),
    adminEmail: z.string().nullable().optional(), durationHours: z.number().nullable().optional(),
    expiresAt: z.string().nullable().optional(), createdAt: z.string(),
  })),
  reports: z.array(z.object({
    id: z.string(), reason: z.string(), category: z.string(), status: z.string(), createdAt: z.string(),
  })),
  moderationHistory: z.array(z.object({
    id: z.string(), action: z.string(), summary: z.string(),
    actorEmail: z.string().nullable().optional(), createdAt: z.string(),
  })),
});
type AccountDetail = z.infer<typeof AccountDetailSchema>;

function ChatStatusBadge({ account }: { account: ChatAccount }) {
  if (!account.chatEnabled || account.chatStatus === "disabled") return <Badge tone="danger">disabled</Badge>;
  if (account.chatStatus === "restricted") return <Badge tone="warning">restricted</Badge>;
  return <Badge tone="success">active</Badge>;
}

export default function ChatAccountsPage() {
  const session = useSession();
  const toast = useToast();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingRestrict, setPendingRestrict] = useState<ChatAccount | null>(null);

  const detail = useResource<AccountDetail>({
    path: detailId ? `/admin-api/socialx/chat/accounts/${detailId}` : "/admin-api/socialx/chat/accounts",
    schema: AccountDetailSchema,
    enabled: Boolean(detailId),
  });

  const actions: ResourceAction<ChatAccount>[] = [
    {
      id: "toggle",
      label: "Messaging",
      permission: "chat:accounts:write",
      confirm: (account) => ({
        title: `${account.chatEnabled ? "Disable" : "Enable"} messaging for @${account.username}?`,
        body: account.chatEnabled
          ? "SocialX will block this account from sending messages. Existing conversations stay intact."
          : "SocialX will restore this account's ability to send messages and lift active restrictions.",
        impact: account.chatEnabled ? `Affects ${account.conversationCount} conversations.` : undefined,
        confirmLabel: account.chatEnabled ? "Disable messaging" : "Enable messaging",
        fields: [{ key: "reason", label: "Reason (recorded in the audit log)", type: "textarea", required: true }],
      }),
      request: (account, values) => ({
        method: "POST",
        path: `/admin-api/socialx/chat/accounts/${account.id}/messaging`,
        body: { enabled: !account.chatEnabled, reason: values.reason ?? "Administrative action" },
      }),
      successMessage: (account) => `Messaging ${account.chatEnabled ? "disabled" : "enabled"} for @${account.username}`,
    },
    {
      id: "unrestrict",
      label: "Lift restrictions",
      permission: "chat:restrict",
      confirm: (account) => ({
        title: `Restore messaging access for @${account.username}?`,
        body: "SocialX will lift every active chat restriction on this account.",
        confirmLabel: "Restore access",
      }),
      request: (account) => ({ method: "POST", path: `/admin-api/socialx/chat/accounts/${account.id}/unrestrict` }),
      successMessage: (account) => `Restrictions lifted for @${account.username}`,
    },
  ];

  async function applyRestriction(values: Record<string, string>) {
    if (!pendingRestrict) return;
    setBusy(true);
    try {
      await adminFetch(`/admin-api/socialx/chat/accounts/${pendingRestrict.id}/restrict`, {
        method: "POST",
        body: {
          kind: values.kind || "restricted",
          reason: values.reason,
          hours: values.hours ? Number(values.hours) : undefined,
          rateLimitPerMinute: values.rate ? Number(values.rate) : undefined,
        },
      });
      toast.push({ tone: "success", title: "Restriction applied", description: `SocialX restricted @${pendingRestrict.username}.` });
      setPendingRestrict(null);
      void detail.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "SocialX rejected the restriction", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ResourceView<ChatAccount>
        session={session}
        title="Chat Accounts"
        description="Accounts with chat functionality. Restrictions and messaging toggles are enforced by the SocialX backend."
        endpoint="/admin-api/socialx/chat/accounts"
        schema={chatAccountsPage}
        searchPlaceholder="Search username, display name or user id…"
        filters={[
          {
            key: "filter",
            label: "view",
            options: [
              { value: "all", label: "All accounts" },
              { value: "enabled", label: "Chat enabled" },
              { value: "disabled", label: "Chat disabled" },
              { value: "restricted", label: "Restricted" },
              { value: "reported", label: "With reports" },
              { value: "active", label: "With conversations" },
            ],
          },
        ]}
        columns={[
          {
            key: "user",
            label: "Account",
            render: (account) => (
              <button onClick={() => setDetailId(account.id)} className="flex items-center gap-3 text-left transition hover:opacity-80">
                <Avatar name={account.displayName} src={account.avatarUrl} size={34} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-white">{account.displayName}</span>
                  <span className="block truncate text-xs text-zinc-500">@{account.username}</span>
                </span>
              </button>
            ),
          },
          { key: "id", label: "User ID", render: (account) => <IdChip value={account.id} label="user id" /> },
          { key: "chatStatus", label: "Chat status", render: (account) => <ChatStatusBadge account={account} /> },
          {
            key: "conversationCount",
            label: "Conversations",
            render: (account) => <span className="text-xs tabular-nums text-zinc-300">{account.conversationCount}</span>,
          },
          {
            key: "messageCount",
            label: "Messages",
            render: (account) => <span className="text-xs tabular-nums text-zinc-300">{account.messageCount}</span>,
          },
          {
            key: "reportCount",
            label: "Reports",
            render: (account) => account.reportCount > 0 ? <Badge tone="warning">{account.reportCount}</Badge> : <span className="text-xs text-zinc-600">0</span>,
          },
          {
            key: "lastMessageAt",
            label: "Last activity",
            render: (account) => <span className="text-xs text-zinc-500">{relativeTime(account.lastMessageAt)}</span>,
          },
          {
            key: "restriction",
            label: "Restriction",
            render: (account) => account.activeRestriction ? (
              <span className="text-xs text-amber-300">
                {account.activeRestriction.kind}
                {account.activeRestriction.expiresAt ? ` · until ${formatDate(account.activeRestriction.expiresAt)}` : " · indefinite"}
              </span>
            ) : <span className="text-xs text-zinc-600">none</span>,
          },
        ]}
        actions={actions}
        extraToolbar={
          session.permissions.includes("chat:restrict") ? (
            <span className="hidden items-center gap-1.5 text-[11px] text-zinc-600 xl:flex">
              <IconLock size={12} /> Open an account to apply a timed restriction
            </span>
          ) : null
        }
        emptyMessage="No chat accounts match this search."
        rowKey={(account) => account.id}
      />

      <SidePanel
        open={Boolean(detailId)}
        title={detail.data ? detail.data.account.displayName : "Chat account"}
        subtitle={detail.data ? `@${detail.data.account.username}` : undefined}
        onClose={() => setDetailId(null)}
      >
        {detail.loading ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 rounded shimmer" />)}</div>
        ) : detail.data ? (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <Avatar name={detail.data.account.displayName} size={52} />
              <div className="min-w-0">
                <p className="text-base font-semibold text-white">{detail.data.account.displayName}</p>
                <p className="text-xs text-zinc-500">@{detail.data.account.username}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <StatusDot tone={detail.data.account.chatStatus === "active" ? "success" : "danger"} label={detail.data.account.chatStatus} />
                  <span className="text-zinc-700">·</span>
                  <span className="text-xs text-zinc-500">account {detail.data.account.accountStatus}</span>
                </div>
              </div>
            </div>

            <Card className="p-4">
              <KeyValue items={[
                { label: "User ID", value: <span className="font-mono text-xs">{detail.data.account.id}</span> },
                { label: "Messaging", value: detail.data.account.chatEnabled ? "Enabled" : "Disabled" },
                { label: "Conversations", value: detail.data.account.conversationCount },
                { label: "Messages sent", value: detail.data.account.messageCount },
                { label: "Reports against", value: detail.data.account.reportCount },
                { label: "Last message", value: formatDate(detail.data.account.lastMessageAt) },
                { label: "Account created", value: formatDate(detail.data.account.createdAt) },
              ]} />
            </Card>

            <div className="flex flex-wrap gap-2">
              <Link
                href={`/admin/users/${detail.data.account.id}?tab=chat`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-socialx-red px-3 py-1.5 text-xs font-medium text-white transition hover:bg-socialx-red-dark"
              >
                Open full Chat History →
              </Link>
              {session.permissions.includes("chat:restrict") ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setPendingRestrict({
                    ...detail.data!.account,
                    avatarUrl: null,
                    activeRestriction: null,
                  } as ChatAccount)}
                >
                  <IconLock size={13} /> Apply timed restriction
                </Button>
              ) : null}
            </div>

            <Section title="Restriction history">
              {detail.data.restrictions.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-zinc-600">No restrictions recorded.</p>
              ) : (
                <ul className="divide-y divide-socialx-border">
                  {detail.data.restrictions.map((restriction) => (
                    <li key={restriction.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <Badge tone={restriction.status === "active" ? "danger" : "neutral"}>{restriction.kind}</Badge>
                        <span className="text-[11px] text-zinc-600">{formatDate(restriction.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-300">{restriction.reason}</p>
                      <p className="mt-1 text-[11px] text-zinc-600">
                        {restriction.adminEmail ?? "system"} · {restriction.status}
                        {restriction.durationHours ? ` · ${restriction.durationHours}h` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Associated reports" hint="Report metadata only. Open Reported Messages to review content.">
              {detail.data.reports.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-zinc-600">No reports against this account.</p>
              ) : (
                <ul className="divide-y divide-socialx-border">
                  {detail.data.reports.map((report) => (
                    <li key={report.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <span className="min-w-0 truncate text-xs text-zinc-300">{report.reason}</span>
                      <Badge tone={report.status === "resolved" ? "success" : "warning"}>{report.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Chat moderation history">
              {detail.data.moderationHistory.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-zinc-600">No moderation actions recorded.</p>
              ) : (
                <ul className="divide-y divide-socialx-border">
                  {detail.data.moderationHistory.map((entry) => (
                    <li key={entry.id} className="px-5 py-2.5">
                      <p className="text-xs text-zinc-300">{entry.summary}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-600">{entry.actorEmail} · {formatDate(entry.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <p className="flex items-start gap-2 rounded-lg border border-socialx-border bg-black/40 px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500">
              <IconShield size={13} />
              Credentials, tokens and private message content are never shown here.
            </p>
          </div>
        ) : null}
      </SidePanel>

      <ConfirmDialog
        open={Boolean(pendingRestrict)}
        busy={busy}
        tone="danger"
        title={`Restrict messaging for @${pendingRestrict?.username}?`}
        body="SocialX will apply the restriction immediately. A reason is mandatory and recorded with your administrator id."
        impact="The account will be unable to send messages normally while restricted."
        confirmLabel="Apply restriction"
        fields={[
          { key: "kind", label: "Restriction type", type: "select", required: true, options: [
            { value: "restricted", label: "Restricted (limited messaging)" },
            { value: "disabled", label: "Disabled (no messaging)" },
            { value: "rate_limited", label: "Rate limited" },
          ] },
          { key: "reason", label: "Reason", type: "textarea", required: true },
          { key: "hours", label: "Duration in hours (empty = indefinite)", type: "number" },
          { key: "rate", label: "Messages per minute (rate limited only)", type: "number" },
        ]}
        onCancel={() => setPendingRestrict(null)}
        onConfirm={(values) => void applyRestriction(values)}
      />
    </>
  );
}
