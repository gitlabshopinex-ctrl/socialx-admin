"use client";

import { useState } from "react";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge, Button } from "@/admin/ui";
import { AccountEnforcementModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import { IconBan } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { reportsPage, type SocialxReport } from "@/contracts/api";

export default function ReportsPage() {
  const session = useSession();
  const [blockTarget, setBlockTarget] = useState<TargetAccountRef | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canBlock = session.permissions.includes("accounts:block");

  const actions: ResourceAction<SocialxReport>[] = [
    {
      id: "review",
      label: "Claim",
      permission: "reports:resolve",
      confirm: () => ({
        title: "Assign this report to yourself?",
        body: "SocialX will mark the report as in review and record you as the handling administrator.",
        confirmLabel: "Claim report",
      }),
      request: (report) => ({ method: "POST", path: `/admin-api/socialx/reports/${report.id}/resolve`, body: { action: "review" } }),
      successMessage: () => "SocialX assigned the report to you",
    },
    {
      id: "resolve",
      label: "Resolve",
      tone: "primary",
      permission: "reports:resolve",
      confirm: () => ({
        title: "Resolve report?",
        body: "SocialX will close the report as resolved with your resolution note.",
        confirmLabel: "Resolve report",
        fields: [{ key: "note", label: "Resolution note", type: "textarea", required: true }],
      }),
      request: (report, values) => ({
        method: "POST",
        path: `/admin-api/socialx/reports/${report.id}/resolve`,
        body: { action: "resolve", note: values.note },
      }),
      successMessage: () => "SocialX resolved the report",
    },
    {
      id: "dismiss",
      label: "Dismiss",
      permission: "reports:resolve",
      confirm: () => ({
        title: "Dismiss report?",
        body: "SocialX will close the report without action against the reported content.",
        confirmLabel: "Dismiss report",
        fields: [{ key: "note", label: "Note (optional)", type: "textarea" }],
      }),
      request: (report, values) => ({
        method: "POST",
        path: `/admin-api/socialx/reports/${report.id}/resolve`,
        body: { action: "dismiss", note: values.note },
      }),
      successMessage: () => "SocialX dismissed the report",
    },
    {
      id: "escalate",
      label: "Escalate",
      tone: "danger",
      permission: "reports:resolve",
      confirm: () => ({
        title: "Escalate report?",
        body: "SocialX will flag the report as escalated for a Super Admin decision.",
        confirmLabel: "Escalate",
        fields: [{ key: "note", label: "Escalation note", type: "textarea", required: true }],
      }),
      request: (report, values) => ({
        method: "POST",
        path: `/admin-api/socialx/reports/${report.id}/resolve`,
        body: { action: "escalate", note: values.note },
      }),
      successMessage: () => "SocialX escalated the report",
    },
  ];

  return (
    <>
    <ResourceView<SocialxReport>
      key={refreshKey}
      session={session}
      title="Reports"
      description="Abuse reports raised inside the SocialX app. Resolutions are recorded by SocialX and mirrored in the audit trail."
      endpoint="/admin-api/socialx/reports"
      schema={reportsPage}
      searchPlaceholder="Search reason or details…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "open", label: "Open" },
            { value: "in_review", label: "In review" },
            { value: "escalated", label: "Escalated" },
            { value: "resolved", label: "Resolved" },
            { value: "dismissed", label: "Dismissed" },
          ],
        },
        {
          key: "priority",
          label: "priority",
          options: [
            { value: "all", label: "All" },
            { value: "critical", label: "Critical" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
          ],
        },
        {
          key: "targetType",
          label: "target",
          options: [
            { value: "all", label: "All" },
            { value: "post", label: "Post" },
            { value: "comment", label: "Comment" },
            { value: "user", label: "User" },
            { value: "story", label: "Story" },
          ],
        },
      ]}
      columns={[
        {
          key: "reason",
          label: "Report",
          render: (report) => (
            <div className="max-w-sm">
              <p className="text-sm text-white">{report.reason}</p>
              <p className="mt-1 text-xs text-zinc-500">{report.details ?? "no additional detail"}</p>
            </div>
          ),
        },
        {
          key: "targetType",
          label: "Target",
          render: (report) => (
            <div>
              <Badge tone="neutral">{report.targetType}</Badge>
              <p className="mt-1 max-w-[180px] truncate text-xs text-zinc-500">{report.targetLabel ?? report.targetId.slice(0, 8)}</p>
            </div>
          ),
        },
        {
          key: "priority",
          label: "Priority",
          render: (report) => (
            <Badge tone={report.priority === "critical" ? "danger" : report.priority === "high" ? "warning" : "neutral"}>
              {report.priority}
            </Badge>
          ),
        },
        {
          key: "status",
          label: "Status",
          render: (report) => (
            <Badge tone={report.status === "resolved" ? "success" : report.status === "open" ? "warning" : "info"}>
              {report.status.replace("_", " ")}
            </Badge>
          ),
        },
        {
          key: "reporter",
          label: "Reporter",
          render: (report) => <span className="text-xs text-zinc-400">{report.reporter ? `@${report.reporter.username}` : "system"}</span>,
        },
        { key: "createdAt", label: "Filed", render: (report) => <span className="text-xs text-zinc-500">{formatDate(report.createdAt)}</span> },
        {
          key: "block",
          label: "Account",
          render: (report) =>
            canBlock && report.targetType === "user" ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  setBlockTarget({
                    id: report.targetId,
                    username: report.targetLabel ?? report.targetId.slice(0, 8),
                  })
                }
              >
                <IconBan size={12} /> Block Account
              </Button>
            ) : canBlock && report.reporter ? (
              <Button
                size="sm"
                variant="subtle"
                onClick={() =>
                  setBlockTarget({
                    id: report.reporter!.id,
                    username: report.reporter!.username,
                    displayName: report.reporter!.displayName,
                  })
                }
              >
                <IconBan size={12} /> Block User
              </Button>
            ) : (
              <span className="text-xs text-zinc-600">—</span>
            ),
        },
      ]}
      actions={actions}
      emptyMessage="No reports match this filter."
      rowKey={(report) => report.id}
    />
    <AccountEnforcementModal
      target={blockTarget}
      initialMode="block"
      onClose={() => setBlockTarget(null)}
      onSuccess={() => setRefreshKey((k) => k + 1)}
    />
    </>
  );
}
