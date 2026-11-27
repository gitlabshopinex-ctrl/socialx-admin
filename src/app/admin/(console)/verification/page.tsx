"use client";

import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { verificationPage, type SocialxVerificationRequest } from "@/contracts/api";

export default function VerificationPage() {
  const session = useSession();

  const actions: ResourceAction<SocialxVerificationRequest>[] = [
    {
      id: "approve",
      label: "Approve",
      tone: "primary",
      permission: "verification:decide",
      confirm: (request) => ({
        title: `Verify @${request.user.username}?`,
        body: `SocialX will apply the ${request.requestedTier} badge to the profile and notify the account.`,
        impact: `${request.user.followersCount.toLocaleString()} followers will see the badge change immediately.`,
        confirmLabel: "Approve verification",
      }),
      request: (request) => ({
        method: "POST",
        path: `/admin-api/socialx/verification-requests/${request.id}/decide`,
        body: { approve: true },
      }),
      successMessage: (request) => `SocialX verified @${request.user.username}`,
    },
    {
      id: "reject",
      label: "Reject",
      tone: "danger",
      permission: "verification:decide",
      confirm: () => ({
        title: "Reject verification request?",
        body: "SocialX will reject the request and keep the profile unverified.",
        confirmLabel: "Reject request",
        fields: [{ key: "note", label: "Reason sent to the applicant", type: "textarea", required: true }],
      }),
      request: (request, values) => ({
        method: "POST",
        path: `/admin-api/socialx/verification-requests/${request.id}/decide`,
        body: { approve: false, note: values.note },
      }),
      successMessage: () => "SocialX rejected the request",
    },
  ];

  return (
    <ResourceView<SocialxVerificationRequest>
      session={session}
      title="Verification requests"
      description="Identity verification requests submitted by SocialX creators. Approval updates the live profile badge."
      endpoint="/admin-api/socialx/verification-requests"
      schema={verificationPage}
      searchPlaceholder="Search applicants…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "pending", label: "Pending" },
            { value: "approved", label: "Approved" },
            { value: "rejected", label: "Rejected" },
          ],
        },
      ]}
      columns={[
        {
          key: "user",
          label: "Applicant",
          render: (request) => (
            <div>
              <p className="text-sm text-white">{request.user.displayName}</p>
              <p className="text-xs text-zinc-500">@{request.user.username}</p>
            </div>
          ),
        },
        {
          key: "requestedTier",
          label: "Requested",
          render: (request) => <Badge tone={request.requestedTier === "gold" ? "warning" : "info"}>{request.requestedTier}</Badge>,
        },
        {
          key: "followersCount",
          label: "Followers",
          render: (request) => <span className="text-xs text-zinc-300">{request.user.followersCount.toLocaleString()}</span>,
        },
        {
          key: "status",
          label: "Status",
          render: (request) => (
            <Badge tone={request.status === "pending" ? "warning" : request.status === "approved" ? "success" : "danger"}>
              {request.status}
            </Badge>
          ),
        },
        { key: "note", label: "Applicant note", render: (request) => <span className="text-xs text-zinc-500">{request.note ?? "—"}</span> },
        { key: "createdAt", label: "Submitted", render: (request) => <span className="text-xs text-zinc-500">{formatDate(request.createdAt)}</span> },
        {
          key: "reviewedBy",
          label: "Reviewed by",
          render: (request) => <span className="text-xs text-zinc-500">{request.reviewedBy ?? "—"}</span>,
        },
      ]}
      actions={actions}
      emptyMessage="No verification requests to review."
      rowKey={(request) => request.id}
    />
  );
}
