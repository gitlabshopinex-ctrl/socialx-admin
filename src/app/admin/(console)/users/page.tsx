"use client";

import { useState } from "react";
import Link from "next/link";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate, formatBytes } from "@/admin/api";
import { Badge, Button } from "@/admin/ui";
import { Avatar } from "@/admin/components/ui-pro";
import { AccountEnforcementModal, AccountUnblockModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import { IconBan, IconUserCheck } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { usersPage, type SocialxUser } from "@/contracts/api";

function StatusBadge({ user }: { user: SocialxUser }) {
  if (user.status === "active") return <Badge tone="success">active</Badge>;
  if (user.status === "suspended") return <Badge tone="warning">suspended</Badge>;
  return <Badge tone="danger">{user.status}</Badge>;
}

export default function UsersPage() {
  const session = useSession();
  const [blockTarget, setBlockTarget] = useState<TargetAccountRef | null>(null);
  const [unblockTarget, setUnblockTarget] = useState<TargetAccountRef | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canBlock = session.permissions.includes("accounts:block");
  const canUnblock = session.permissions.includes("accounts:unblock");

  const actions: ResourceAction<SocialxUser>[] = [
    {
      id: "suspend",
      label: "Suspend",
      tone: "danger",
      permission: "users:suspend",
      confirm: (user) => ({
        title: `Suspend @${user.username}?`,
        body: "SocialX will suspend the account, archive its published posts and notify the user with the reason you provide.",
        impact: `Affects ${user.postsCount} posts and ${user.followersCount} followers.`,
        confirmLabel: "Suspend via SocialX API",
        fields: [
          { key: "reason", label: "Reason (sent to the user)", type: "textarea", required: true, placeholder: "Repeated violations of the community guidelines" },
          { key: "days", label: "Duration in days (empty = indefinite)", type: "number" },
        ],
      }),
      request: (user, values) => ({
        method: "POST",
        path: `/admin-api/socialx/users/${user.id}/suspend`,
        body: { reason: values.reason ?? "Platform policy violation", days: values.days ? Number(values.days) : undefined },
      }),
      successMessage: (user) => `SocialX suspended @${user.username}`,
    },
    {
      id: "unsuspend",
      label: "Restore",
      permission: "users:unsuspend",
      confirm: (user) => ({
        title: `Lift suspension for @${user.username}?`,
        body: "SocialX will reactivate the account and restore archived posts.",
        confirmLabel: "Restore account",
      }),
      request: (user) => ({ method: "POST", path: `/admin-api/socialx/users/${user.id}/unsuspend` }),
      successMessage: (user) => `SocialX restored @${user.username}`,
    },
    {
      id: "verify",
      label: "Verification",
      permission: "users:verify",
      confirm: (user) => ({
        title: `Update verification for @${user.username}`,
        body: "Grant or revoke the SocialX verification badge. This changes the badge shown across the entire SocialX app.",
        fields: [
          { key: "verified", label: "Action", type: "select", required: true, options: [
            { value: "true", label: "Grant badge" },
            { value: "false", label: "Revoke badge" },
          ] },
          { key: "tier", label: "Tier", type: "select", options: [
            { value: "blue", label: "Blue" },
            { value: "gold", label: "Gold" },
          ] },
        ],
        confirmLabel: "Apply badge",
      }),
      request: (user, values) => ({
        method: "POST",
        path: `/admin-api/socialx/users/${user.id}/verification`,
        body: { verified: values.verified === "true", tier: values.tier || "blue" },
      }),
      successMessage: (user) => `Verification updated for @${user.username}`,
    },
    {
      id: "message",
      label: "Message",
      permission: "users:message",
      confirm: () => ({
        title: "Send an official platform message",
        body: "Delivered through the SocialX notification service.",
        confirmLabel: "Send message",
        fields: [
          { key: "subject", label: "Subject", required: true },
          { key: "message", label: "Message", type: "textarea", required: true },
        ],
      }),
      request: (user, values) => ({
        method: "POST",
        path: `/admin-api/socialx/users/${user.id}/message`,
        body: { subject: values.subject ?? "Message from SocialX", message: values.message ?? "" },
      }),
      successMessage: () => "SocialX delivered the message",
    },
    {
      id: "delete",
      label: "Delete",
      tone: "danger",
      permission: "users:delete",
      confirm: (user) => ({
        title: `Permanently delete @${user.username}?`,
        body: "This performs GDPR erasure on SocialX: the account is marked deleted, stories are purged and the profile becomes unrecoverable.",
        impact: "Irreversible. All SocialX content owned by this account is removed.",
        confirmLabel: "Delete account",
        fields: [{ key: "confirm", label: 'Type "DELETE" to confirm', required: true }],
      }),
      request: (user, values) => {
        if (values.confirm !== "DELETE") {
          throw new Error('Type DELETE exactly to confirm the SocialX erasure request.');
        }
        return { method: "DELETE", path: `/admin-api/socialx/users/${user.id}` };
      },
      successMessage: (user) => `SocialX deleted @${user.username}`,
    },
  ];

  return (
    <>
    <ResourceView<SocialxUser>
      key={refreshKey}
      session={session}
      title="Users"
      description="Directory of SocialX accounts. Block, suspend, ban, feature-restrict, verify, and delete actions are executed by the SocialX backend."
      endpoint="/admin-api/socialx/users"
      schema={usersPage}
      searchPlaceholder="Search username, display name, email, phone, or user ID…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "blocked", label: "Blocked" },
            { value: "suspended", label: "Suspended" },
            { value: "banned", label: "Banned" },
            { value: "deleted", label: "Deleted" },
          ],
        },
        {
          key: "verified",
          label: "verified",
          options: [
            { value: "all", label: "All" },
            { value: "true", label: "Verified" },
            { value: "false", label: "Unverified" },
          ],
        },
      ]}
      columns={[
        {
          key: "user",
          label: "Account",
          render: (user) => (
            <Link href={`/admin/users/${user.id}`} className="flex items-center gap-3 transition hover:opacity-80">
              <Avatar name={user.displayName} src={user.avatarUrl} size={32} />
              <div>
                <p className="text-sm text-white">
                  {user.displayName}
                  {user.verified ? <span className="ml-1 text-socialx-red">✔</span> : null}
                </p>
                <p className="text-xs text-zinc-500">@{user.username}</p>
              </div>
            </Link>
          ),
        },
        { key: "email", label: "Email", render: (user) => <span className="text-xs text-zinc-400">{user.email}</span> },
        { key: "status", label: "Status", render: (user) => <StatusBadge user={user} /> },
        {
          key: "audience",
          label: "Audience",
          render: (user) => (
            <span className="text-xs text-zinc-400">
              {user.followersCount.toLocaleString()} followers · {user.postsCount} posts
            </span>
          ),
        },
        { key: "storageBytes", label: "Storage", render: (user) => <span className="text-xs text-zinc-400">{formatBytes(user.storageBytes)}</span> },
        { key: "createdAt", label: "Joined", render: (user) => <span className="text-xs text-zinc-500">{formatDate(user.createdAt)}</span> },
        {
          key: "suspension",
          label: "Suspension",
          render: (user) =>
            user.status === "suspended" ? (
              <span className="text-xs text-amber-300">
                {user.suspensionReason ?? "no reason recorded"}
                {user.suspendedUntil ? ` · until ${formatDate(user.suspendedUntil)}` : " · indefinite"}
              </span>
            ) : (
              <span className="text-xs text-zinc-600">—</span>
            ),
        },
        {
          key: "chatHistory",
          label: "Account & Chat",
          render: (user) => {
            const isRestricted =
              user.status === "blocked" ||
              user.status === "suspended" ||
              user.status === "banned" ||
              (user.restrictedFeatures?.length ?? 0) > 0;
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {canBlock && user.status !== "deleted" ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setBlockTarget(user)}
                  >
                    <IconBan size={12} /> Block Account
                  </Button>
                ) : null}
                {canUnblock && isRestricted && user.status !== "deleted" ? (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => setUnblockTarget(user)}
                  >
                    <IconUserCheck size={12} /> Unblock
                  </Button>
                ) : null}
                <Link
                  href={`/admin/users/${user.id}?tab=chat`}
                  className="whitespace-nowrap border border-socialx-border px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-socialx-red hover:text-white"
                >
                  Chat history
                </Link>
              </div>
            );
          },
        },
      ]}
      actions={actions}
      emptyMessage="No SocialX users matched this search."
      rowKey={(user) => user.id}
    />
    <AccountEnforcementModal
      target={blockTarget}
      initialMode="block"
      onClose={() => setBlockTarget(null)}
      onSuccess={() => setRefreshKey((k) => k + 1)}
    />
    <AccountUnblockModal
      target={unblockTarget}
      onClose={() => setUnblockTarget(null)}
      onSuccess={() => setRefreshKey((k) => k + 1)}
    />
    </>
  );
}
