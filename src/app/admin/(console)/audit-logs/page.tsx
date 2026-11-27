"use client";

import { useState } from "react";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { auditPage, type AuditLog } from "@/contracts/api";
import { z } from "zod";

const AdminAuditRowSchema = z.object({
  id: z.string(),
  adminEmail: z.string().nullable().optional(),
  adminRole: z.string().nullable().optional(),
  action: z.string(),
  method: z.string(),
  resource: z.string(),
  socialxEndpoint: z.string().nullable().optional(),
  httpStatus: z.number().nullable().optional(),
  targetType: z.string().nullable().optional(),
  targetId: z.string().nullable().optional(),
  durationMs: z.number().nullable().optional(),
  ip: z.string().nullable().optional(),
  createdAt: z.string(),
  payload: z.unknown().nullable().optional(),
});

const adminAuditPage = z.object({
  data: z.array(AdminAuditRowSchema),
  pagination: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNext: z.boolean(),
    hasPrevious: z.boolean(),
  }),
});

type AdminAuditRow = z.infer<typeof AdminAuditRowSchema>;

function SocialxTrail({ session }: { session: ReturnType<typeof useSession> }) {
  const actions: ResourceAction<AuditLog>[] = [];
  return (
    <ResourceView<AuditLog>
      session={session}
      title="SocialX backend audit trail"
      description="Written by the SocialX API for every accepted mutation, independent of this console."
      endpoint="/admin-api/socialx/audit-logs"
      schema={auditPage}
      searchPlaceholder="Search action or summary…"
      pageSize={25}
      columns={[
        { key: "action", label: "Action", render: (log) => <span className="font-mono text-xs text-socialx-red">{log.action}</span> },
        {
          key: "actor",
          label: "Administrator",
          render: (log) => (
            <div>
              <p className="text-xs text-zinc-300">{log.actorEmail ?? log.actorId}</p>
              <p className="text-[11px] text-zinc-500">{log.actorRole ?? "—"}</p>
            </div>
          ),
        },
        { key: "summary", label: "Summary", render: (log) => <span className="text-xs text-zinc-300">{log.summary}</span> },
        {
          key: "path",
          label: "Endpoint",
          render: (log) => (
            <span className="font-mono text-[11px] text-zinc-500">
              {log.method} {log.path}
            </span>
          ),
        },
        {
          key: "target",
          label: "Target",
          render: (log) => <span className="text-[11px] text-zinc-500">{log.targetType ? `${log.targetType}:${(log.targetId ?? "").slice(0, 8)}` : "—"}</span>,
        },
        { key: "ip", label: "IP", render: (log) => <span className="text-[11px] text-zinc-600">{log.ip ?? "—"}</span> },
        { key: "createdAt", label: "When", render: (log) => <span className="text-[11px] text-zinc-500">{formatDate(log.createdAt)}</span> },
      ]}
      actions={actions}
      emptyMessage="The SocialX backend has not recorded any administrative mutation yet."
      rowKey={(log) => log.id}
    />
  );
}

function AdminTrail({ session }: { session: ReturnType<typeof useSession> }) {
  return (
    <ResourceView<AdminAuditRow>
      session={session}
      title="Admin Console audit trail"
      description="Every request this console made, including SocialX endpoint, HTTP status and latency."
      endpoint="/admin-api/audit"
      schema={adminAuditPage}
      searchPlaceholder="Search action or administrator email…"
      pageSize={25}
      columns={[
        { key: "action", label: "Action", render: (log) => <span className="font-mono text-xs text-zinc-200">{log.action}</span> },
        { key: "adminEmail", label: "Administrator", render: (log) => <span className="text-xs text-zinc-400">{log.adminEmail ?? "—"}</span> },
        {
          key: "resource",
          label: "Resource",
          render: (log) => (
            <div>
              <span className="font-mono text-[11px] text-zinc-400">{log.method} {log.resource}</span>
              {log.socialxEndpoint ? <p className="text-[11px] text-zinc-600">→ socialx: {log.socialxEndpoint}</p> : null}
            </div>
          ),
        },
        {
          key: "httpStatus",
          label: "Status",
          render: (log) => (
            <Badge tone={!log.httpStatus ? "neutral" : log.httpStatus < 300 ? "success" : log.httpStatus < 400 ? "info" : "danger"}>
              {log.httpStatus ?? "—"}
            </Badge>
          ),
        },
        {
          key: "durationMs",
          label: "Latency",
          render: (log) => <span className="text-[11px] text-zinc-500">{log.durationMs ? `${log.durationMs} ms` : "—"}</span>,
        },
        { key: "createdAt", label: "When", render: (log) => <span className="text-[11px] text-zinc-500">{formatDate(log.createdAt)}</span> },
      ]}
      emptyMessage="No administrative requests recorded yet."
      rowKey={(log) => log.id}
    />
  );
}

export default function AuditLogsPage() {
  const session = useSession();
  const [tab, setTab] = useState<"socialx" | "console">("console");

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        {(["console", "socialx"] as const).map((value) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={`rounded-md border px-4 py-2 text-sm transition ${
              tab === value
                ? "border-socialx-red bg-socialx-red/10 text-white"
                : "border-socialx-border text-zinc-400 hover:text-white"
            }`}
          >
            {value === "console" ? "Admin Console audit" : "SocialX backend audit"}
          </button>
        ))}
      </div>
      {tab === "console" ? <AdminTrail session={session} /> : <SocialxTrail session={session} />}
    </div>
  );
}
