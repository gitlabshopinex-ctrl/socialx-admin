"use client";

import Link from "next/link";
import { formatDate, relativeTime } from "@/admin/api";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { Badge } from "@/admin/ui";
import { Avatar, AvatarStack, IdChip } from "@/admin/components/ui-pro";
import { useSession } from "@/admin/components/session-context";
import { chatConversationsPage, type ChatConversation } from "@/contracts/chat";

export default function GroupChatsPage() {
  const session = useSession();

  const actions: ResourceAction<ChatConversation>[] = [
    {
      id: "status",
      label: "Disable / enable",
      tone: "danger",
      permission: "chat:groups:write",
      confirm: (group) => ({
        title: `${group.status === "disabled" ? "Re-enable" : "Disable"} “${group.name ?? "group"}”?`,
        body: group.status === "disabled"
          ? "SocialX will restore this group so members can message again."
          : "SocialX will disable this group. Members will no longer be able to send messages in it.",
        impact: `Affects ${group.memberCount} members.`,
        confirmLabel: group.status === "disabled" ? "Re-enable group" : "Disable group",
        fields: [{ key: "reason", label: "Reason (recorded in the audit log)", type: "textarea", required: true }],
      }),
      request: (group, values) => ({
        method: "POST",
        path: `/admin-api/socialx/chat/groups/${group.id}/status`,
        body: { enabled: group.status === "disabled", reason: values.reason ?? "Administrative action" },
      }),
      successMessage: (group) => `Group ${group.status === "disabled" ? "re-enabled" : "disabled"} by SocialX`,
    },
  ];

  return (
    <ResourceView<ChatConversation>
      session={session}
      title="Group Chats"
      description="Group metadata and safety controls. Group message content is only reachable through a reported-message review."
      endpoint="/admin-api/socialx/chat/groups"
      schema={chatConversationsPage}
      searchPlaceholder="Search group name, id or member username…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "disabled", label: "Disabled" },
          ],
        },
        {
          key: "reported",
          label: "reports",
          options: [
            { value: "all", label: "All" },
            { value: "true", label: "Reported only" },
          ],
        },
        {
          key: "sort",
          label: "sort",
          options: [
            { value: "activity", label: "Recent activity" },
            { value: "reports", label: "Most reports" },
            { value: "messages", label: "Most messages" },
            { value: "created", label: "Newest" },
          ],
        },
      ]}
      columns={[
        {
          key: "group",
          label: "Group",
          render: (group) => (
            <Link href={`/admin/chat/conversations/${group.id}`} className="flex items-center gap-3 transition hover:opacity-80">
              <Avatar name={group.name ?? "Group"} src={group.avatarUrl} size={36} square />
              <span className="min-w-0">
                <span className="block truncate text-sm text-white">{group.name ?? "Unnamed group"}</span>
                <span className="block text-[11px] text-zinc-500">
                  created by {group.creator ? `@${group.creator.username}` : "unknown"}
                </span>
              </span>
            </Link>
          ),
        },
        { key: "id", label: "Group ID", render: (group) => <IdChip value={group.id} label="group id" /> },
        {
          key: "members",
          label: "Members",
          render: (group) => (
            <div className="flex items-center gap-2">
              <AvatarStack people={group.participants} max={3} />
              <span className="text-xs tabular-nums text-zinc-400">{group.memberCount}</span>
            </div>
          ),
        },
        { key: "messageCount", label: "Messages", render: (g) => <span className="text-xs tabular-nums text-zinc-300">{g.messageCount}</span> },
        {
          key: "reportCount",
          label: "Reports",
          render: (g) => g.reportCount > 0 ? <Badge tone="warning">{g.reportCount}</Badge> : <span className="text-xs text-zinc-600">0</span>,
        },
        {
          key: "status",
          label: "Status",
          render: (g) => <Badge tone={g.status === "active" ? "success" : "danger"}>{g.status}</Badge>,
        },
        { key: "lastActivityAt", label: "Last activity", render: (g) => <span className="text-xs text-zinc-500">{relativeTime(g.lastActivityAt)}</span> },
        { key: "createdAt", label: "Created", render: (g) => <span className="text-xs text-zinc-500">{formatDate(g.createdAt)}</span> },
        {
          key: "reports",
          label: "",
          render: (g) => (
            <div className="inline-flex gap-1.5">
              <Link
                href={`/admin/chat/conversations/${g.id}`}
                className="whitespace-nowrap rounded-lg bg-socialx-red/15 px-2.5 py-1.5 text-xs font-medium text-socialx-red transition hover:bg-socialx-red/25"
              >
                Open group
              </Link>
              {g.reportCount > 0 ? (
                <Link
                  href="/admin/chat/reports"
                  className="whitespace-nowrap rounded-lg border border-socialx-border px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-socialx-red hover:text-white"
                >
                  Reports ({g.reportCount})
                </Link>
              ) : null}
            </div>
          ),
        },
      ]}
      actions={actions}
      emptyMessage="No group chats match these filters."
      rowKey={(group) => group.id}
    />
  );
}
