"use client";

import { useState } from "react";
import { formatDate } from "@/admin/api";
import { ResourceView } from "@/admin/resource-view";
import { Badge, PageHeader } from "@/admin/ui";
import { IdChip, Tabs } from "@/admin/components/ui-pro";
import { IconShield } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { auditPage, type AuditLog } from "@/contracts/api";
import { chatContentAccessPage, type ChatContentAccess } from "@/contracts/chat";

function ContentAccessTrail({ session }: { session: ReturnType<typeof useSession> }) {
  return (
    <ResourceView<ChatContentAccess>
      session={session}
      title="Private content access log"
      description="Immutable record of every administrator who opened private message content, with their justification."
      endpoint="/admin-api/socialx/chat/content-access"
      schema={chatContentAccessPage}
      searchPlaceholder="Search administrator, justification or conversation id…"
      pageSize={25}
      columns={[
        {
          key: "admin",
          label: "Administrator",
          render: (entry) => (
            <div>
              <p className="text-xs text-zinc-200">{entry.adminEmail ?? entry.adminId}</p>
              <p className="text-[11px] text-zinc-600">{entry.adminRole ?? "—"}</p>
            </div>
          ),
        },
        {
          key: "justification",
          label: "Justification",
          render: (entry) => <span className="block max-w-sm text-xs leading-relaxed text-zinc-300">{entry.justification}</span>,
        },
        {
          key: "accessType",
          label: "Scope",
          render: (entry) => (
            <div>
              <Badge tone={entry.accessType === "conversation_history" ? "danger" : entry.accessType === "message_search" ? "warning" : "info"}>
                {(entry.accessType ?? "reported_review").replace(/_/g, " ")}
              </Badge>
              {entry.accessedRange ? <p className="mt-1 max-w-[200px] truncate text-[10px] text-zinc-500">{entry.accessedRange}</p> : null}
            </div>
          ),
        },
        {
          key: "conversationId",
          label: "Conversation",
          render: (entry) => entry.conversationId ? <IdChip value={entry.conversationId} label="conversation id" /> : <span className="text-xs text-zinc-600">—</span>,
        },
        {
          key: "messageId",
          label: "Message",
          render: (entry) => entry.messageId ? <IdChip value={entry.messageId} label="message id" /> : <span className="text-xs text-zinc-600">range</span>,
        },
        { key: "reportId", label: "Report", render: (entry) => entry.reportId ? <IdChip value={entry.reportId} label="report id" /> : <span className="text-xs text-zinc-600">—</span> },
        {
          key: "contextMessages",
          label: "Messages",
          render: (entry) => <span className="text-xs tabular-nums text-zinc-400">{entry.contextMessages}</span>,
        },
        {
          key: "attachmentsIncluded",
          label: "Attachment",
          render: (entry) => entry.attachmentsIncluded ? <Badge tone="warning">included</Badge> : <span className="text-xs text-zinc-600">no</span>,
        },
        { key: "createdAt", label: "Accessed", render: (entry) => <span className="text-xs text-zinc-500">{formatDate(entry.createdAt)}</span> },
      ]}
      emptyMessage="No administrator has opened private message content."
      rowKey={(entry) => entry.id}
    />
  );
}

function ChatActionTrail({ session }: { session: ReturnType<typeof useSession> }) {
  return (
    <ResourceView<AuditLog>
      session={session}
      title="Chat administrative audit trail"
      description="Every chat mutation accepted by the SocialX backend, recorded independently of this console."
      endpoint="/admin-api/socialx/chat/audit-logs"
      schema={auditPage}
      searchPlaceholder="Search action, summary or administrator…"
      pageSize={25}
      columns={[
        { key: "action", label: "Action", render: (log) => <span className="font-mono text-xs text-socialx-red">{log.action}</span> },
        {
          key: "actor",
          label: "Administrator",
          render: (log) => (
            <div>
              <p className="text-xs text-zinc-300">{log.actorEmail ?? log.actorId}</p>
              <p className="text-[11px] text-zinc-600">{log.actorRole ?? "—"}</p>
            </div>
          ),
        },
        { key: "summary", label: "Summary", render: (log) => <span className="block max-w-sm text-xs text-zinc-300">{log.summary}</span> },
        {
          key: "path",
          label: "Endpoint",
          render: (log) => <span className="font-mono text-[11px] text-zinc-500">{log.method} {log.path.replace("/socialx-api/v1", "")}</span>,
        },
        {
          key: "target",
          label: "Target",
          render: (log) => log.targetType ? (
            <div>
              <p className="text-[11px] text-zinc-500">{log.targetType}</p>
              {log.targetId ? <IdChip value={log.targetId} label="target id" /> : null}
            </div>
          ) : <span className="text-xs text-zinc-600">—</span>,
        },
        { key: "ip", label: "IP", render: (log) => <span className="text-[11px] text-zinc-600">{log.ip ?? "—"}</span> },
        { key: "createdAt", label: "When", render: (log) => <span className="text-xs text-zinc-500">{formatDate(log.createdAt)}</span> },
      ]}
      emptyMessage="No chat administrative actions recorded yet."
      rowKey={(log) => log.id}
    />
  );
}

export default function ChatAuditPage() {
  const session = useSession();
  const [tab, setTab] = useState<"actions" | "content">("actions");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Chat Audit Logs"
        description="Accountability for chat administration, including every access to private message content."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "actions", label: "Administrative actions" },
            { value: "content", label: "Private content access" },
          ]}
        />
        <span className="flex items-center gap-1.5 text-[11px] text-zinc-600">
          <IconShield size={12} /> Recorded server-side by SocialX
        </span>
      </div>

      {tab === "actions" ? <ChatActionTrail session={session} /> : <ContentAccessTrail session={session} />}
    </div>
  );
}
