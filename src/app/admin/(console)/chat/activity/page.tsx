"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/admin/api";
import { ResourceView } from "@/admin/resource-view";
import { Badge } from "@/admin/ui";
import { DateRangePicker, IdChip } from "@/admin/components/ui-pro";
import { useSession } from "@/admin/components/session-context";
import { chatActivityPage, type ChatActivity } from "@/contracts/chat";

const EVENT_LABELS: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info" }> = {
  "conversation.created": { label: "Conversation created", tone: "info" },
  "group.created": { label: "Group created", tone: "info" },
  "message.sent": { label: "Message sent", tone: "neutral" },
  "message.failed": { label: "Delivery failed", tone: "danger" },
  "message.reported": { label: "Message reported", tone: "warning" },
  "message.moderated": { label: "Message moderated", tone: "danger" },
  "message.report_reviewed": { label: "Report reviewed", tone: "info" },
  "message.content_accessed": { label: "Content accessed by admin", tone: "danger" },
  "account.restricted": { label: "Account restricted", tone: "danger" },
  "account.restriction_lifted": { label: "Restriction lifted", tone: "success" },
  "account.messaging_enabled": { label: "Messaging enabled", tone: "success" },
  "account.messaging_disabled": { label: "Messaging disabled", tone: "danger" },
  "group.disabled": { label: "Group disabled", tone: "danger" },
  "group.enabled": { label: "Group enabled", tone: "success" },
  "global.messaging_disabled": { label: "Global messaging disabled", tone: "danger" },
  "global.messaging_enabled": { label: "Global messaging enabled", tone: "success" },
  "settings.updated": { label: "Chat settings updated", tone: "info" },
};

export default function ChatActivityPage() {
  const session = useSession();
  const [range, setRange] = useState({ range: "30d", from: "", to: "" });

  return (
    <ResourceView<ChatActivity>
      session={session}
      title="Chat Activity"
      description="Platform chat events with identifiers and timestamps. Message contents are never included in activity logs."
      endpoint="/admin-api/socialx/chat/activity"
      schema={chatActivityPage}
      searchPlaceholder="Search event, conversation id or message id…"
      pageSize={25}
      defaultQuery={{
        range: range.range,
        from: range.range === "custom" ? range.from : undefined,
        to: range.range === "custom" ? range.to : undefined,
      }}
      filters={[
        {
          key: "event",
          label: "event",
          options: [
            { value: "all", label: "All events" },
            { value: "conversation.created", label: "Conversation created" },
            { value: "group.created", label: "Group created" },
            { value: "message.sent", label: "Message sent" },
            { value: "message.failed", label: "Delivery failed" },
            { value: "message.reported", label: "Message reported" },
            { value: "message.moderated", label: "Message moderated" },
            { value: "message.content_accessed", label: "Admin content access" },
            { value: "account.restricted", label: "Account restricted" },
            { value: "group.disabled", label: "Group disabled" },
          ],
        },
      ]}
      extraToolbar={
        <DateRangePicker
          value={range.range}
          from={range.from}
          to={range.to}
          onChange={(next) => setRange({ range: next.range, from: next.from ?? "", to: next.to ?? "" })}
        />
      }
      columns={[
        {
          key: "event",
          label: "Event",
          render: (entry) => {
            const meta = EVENT_LABELS[entry.event];
            return (
              <div>
                <Badge tone={meta?.tone ?? "neutral"}>{meta?.label ?? entry.event}</Badge>
                <p className="mt-1 font-mono text-[10px] text-zinc-600">{entry.event}</p>
              </div>
            );
          },
        },
        {
          key: "conversationId",
          label: "Conversation",
          render: (entry) => entry.conversationId ? (
            <Link href={`/admin/chat/conversations/${entry.conversationId}`} className="transition hover:opacity-80">
              <IdChip value={entry.conversationId} label="conversation id" />
            </Link>
          ) : <span className="text-xs text-zinc-600">—</span>,
        },
        {
          key: "messageId",
          label: "Message",
          render: (entry) => entry.messageId ? <IdChip value={entry.messageId} label="message id" /> : <span className="text-xs text-zinc-600">—</span>,
        },
        {
          key: "user",
          label: "Account",
          render: (entry) => entry.username ? <span className="text-xs text-zinc-300">@{entry.username}</span> : <span className="text-xs text-zinc-600">—</span>,
        },
        {
          key: "actorId",
          label: "Actor",
          render: (entry) => <span className="text-xs text-zinc-500">{entry.actorId ?? "system"}</span>,
        },
        { key: "createdAt", label: "When", render: (entry) => <span className="text-xs text-zinc-500">{formatDate(entry.createdAt)}</span> },
      ]}
      emptyMessage="No chat activity in this range."
      rowKey={(entry) => entry.id}
    />
  );
}
