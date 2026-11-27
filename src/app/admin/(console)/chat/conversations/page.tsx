"use client";

import Link from "next/link";
import { formatDate, relativeTime } from "@/admin/api";
import { ResourceView } from "@/admin/resource-view";
import { Badge } from "@/admin/ui";
import { Avatar, AvatarStack, IdChip, Tooltip } from "@/admin/components/ui-pro";
import { IconGroup, IconLock, IconThreads } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { chatConversationsPage, type ChatConversation } from "@/contracts/chat";

export default function ConversationsPage() {
  const session = useSession();

  return (
    <ResourceView<ChatConversation>
      session={session}
      title="Conversations"
      description="Conversation metadata for platform safety investigations. Private message content is never listed here."
      endpoint="/admin-api/socialx/chat/conversations"
      schema={chatConversationsPage}
      searchPlaceholder="Search by username or conversation id…"
      filters={[
        {
          key: "type",
          label: "type",
          options: [
            { value: "all", label: "All" },
            { value: "individual", label: "Individual" },
            { value: "group", label: "Group" },
          ],
        },
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "disabled", label: "Disabled" },
            { value: "archived", label: "Archived" },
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
          key: "range",
          label: "created",
          options: [
            { value: "all", label: "Any time" },
            { value: "today", label: "Today" },
            { value: "7d", label: "7 days" },
            { value: "30d", label: "30 days" },
            { value: "90d", label: "90 days" },
          ],
        },
        {
          key: "sort",
          label: "sort",
          options: [
            { value: "activity", label: "Recent activity" },
            { value: "messages", label: "Most messages" },
            { value: "reports", label: "Most reports" },
            { value: "created", label: "Newest" },
          ],
        },
      ]}
      columns={[
        {
          key: "conversation",
          label: "Conversation",
          render: (conversation) => (
            <Link href={`/admin/chat/conversations/${conversation.id}`} className="flex items-center gap-3 transition hover:opacity-80">
              {conversation.type === "group" ? (
                <Avatar name={conversation.name ?? "Group"} src={conversation.avatarUrl} size={34} square />
              ) : (
                <AvatarStack people={conversation.participants} max={2} />
              )}
              <span className="min-w-0">
                <span className="block truncate text-sm text-white">
                  {conversation.type === "group"
                    ? conversation.name ?? "Unnamed group"
                    : conversation.participants.map((p) => p.displayName).join(" · ") || "Individual chat"}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                  {conversation.type === "group" ? <IconGroup size={11} /> : <IconThreads size={11} />}
                  {conversation.type}
                  {conversation.encrypted ? (
                    <Tooltip label="End-to-end encrypted — administrators cannot read this conversation">
                      <span className="ml-1 inline-flex items-center gap-1 text-emerald-400"><IconLock size={10} /> encrypted</span>
                    </Tooltip>
                  ) : null}
                </span>
              </span>
            </Link>
          ),
        },
        { key: "id", label: "Conversation ID", render: (conversation) => <IdChip value={conversation.id} label="conversation id" /> },
        {
          key: "participants",
          label: "Participants",
          render: (conversation) => (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <AvatarStack people={conversation.participants} />
                <span className="text-xs tabular-nums text-zinc-400">{conversation.memberCount}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {conversation.participants.slice(0, 3).map((p) => (
                  <span key={p.id} className="font-mono text-[10px] text-zinc-500">
                    @{p.username} ({p.id.slice(0, 6)})
                  </span>
                ))}
                {conversation.participants.length > 3 ? (
                  <span className="text-[10px] text-zinc-600">+{conversation.participants.length - 3}</span>
                ) : null}
              </div>
            </div>
          ),
        },
        { key: "messageCount", label: "Messages", render: (c) => <span className="text-xs tabular-nums text-zinc-300">{c.messageCount}</span> },
        {
          key: "reportCount",
          label: "Reports",
          render: (c) => c.reportCount > 0 ? <Badge tone="warning">{c.reportCount}</Badge> : <span className="text-xs text-zinc-600">0</span>,
        },
        {
          key: "status",
          label: "Status",
          render: (c) => <Badge tone={c.status === "active" ? "success" : c.status === "disabled" ? "danger" : "neutral"}>{c.status}</Badge>,
        },
        { key: "lastActivityAt", label: "Last activity", render: (c) => <span className="text-xs text-zinc-500">{relativeTime(c.lastActivityAt)}</span> },
        { key: "createdAt", label: "Created", render: (c) => <span className="text-xs text-zinc-500">{formatDate(c.createdAt)}</span> },
        {
          key: "open",
          label: "",
          render: (c) => (
            <div className="inline-flex gap-1.5">
              <Link
                href={`/admin/chat/all?conversation=${c.id}`}
                className="whitespace-nowrap rounded-lg bg-socialx-red/15 px-2.5 py-1.5 text-xs font-medium text-socialx-red transition hover:bg-socialx-red/25"
              >
                Open chat
              </Link>
              <Link
                href={`/admin/chat/conversations/${c.id}`}
                className="whitespace-nowrap rounded-lg border border-socialx-border px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-socialx-red hover:text-white"
              >
                Details
              </Link>
            </div>
          ),
        },
      ]}
      emptyMessage="No conversations match these filters."
      rowKey={(conversation) => conversation.id}
    />
  );
}
