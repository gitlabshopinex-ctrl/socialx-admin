"use client";

import Link from "next/link";
import { formatDate } from "@/admin/api";
import { ResourceView } from "@/admin/resource-view";
import { Badge } from "@/admin/ui";
import { Avatar, IdChip } from "@/admin/components/ui-pro";
import { IconChevron } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { accountHistoryPage, type AccountRestrictionHistory } from "@/contracts/accounts";

function actionTone(type: string) {
  if (type === "unblock" || type === "expired") return "success" as const;
  if (type === "feature_restriction" || type === "temporary_suspension") return "warning" as const;
  return "danger" as const;
}

export default function AccountRestrictionHistoryPage() {
  const session = useSession();

  return (
    <div className="space-y-4">
      <Link href="/admin/accounts" className="inline-flex items-center gap-1.5 text-xs text-zinc-500 transition hover:text-white">
        <span className="rotate-180"><IconChevron size={12} /></span> Back to All Accounts
      </Link>

      <ResourceView<AccountRestrictionHistory>
        session={session}
        title="Block & Restriction History"
        description="Complete SocialX audit history of every account block, temporary suspension, permanent ban, feature restriction, automatic expiration, and unblock."
        endpoint="/admin-api/socialx/accounts/restrictions/history"
        schema={accountHistoryPage}
        searchPlaceholder="Search username, user ID, reason, or admin email…"
        pageSize={25}
        filters={[
          {
            key: "actionType",
            label: "action",
            options: [
              { value: "all", label: "All actions" },
              { value: "block", label: "Block" },
              { value: "temporary_suspension", label: "Temporary suspension" },
              { value: "permanent_ban", label: "Permanent ban" },
              { value: "feature_restriction", label: "Feature restriction" },
              { value: "unblock", label: "Unblock" },
              { value: "expired", label: "Auto-expired" },
            ],
          },
          {
            key: "status",
            label: "status",
            options: [
              { value: "all", label: "All" },
              { value: "active", label: "Active" },
              { value: "lifted", label: "Lifted" },
              { value: "expired", label: "Expired" },
            ],
          },
        ]}
        columns={[
          {
            key: "user",
            label: "User",
            render: (h) => (
              <Link href={`/admin/users/${h.userId}`} className="flex items-center gap-2.5 transition hover:opacity-80">
                <Avatar name={h.user?.displayName ?? h.userId} src={h.user?.avatarUrl} size={28} />
                <div>
                  <p className="text-xs font-medium text-white">@{h.user?.username ?? "unknown"}</p>
                  <IdChip value={h.userId} label="user id" />
                </div>
              </Link>
            ),
          },
          {
            key: "actionType",
            label: "Action & Transition",
            render: (h) => (
              <div className="space-y-1">
                <Badge tone={actionTone(h.actionType)}>{h.actionType.replace(/_/g, " ")}</Badge>
                <p className="font-mono text-[10px] text-zinc-500">
                  {h.previousStatus} → {h.newStatus}
                </p>
              </div>
            ),
          },
          {
            key: "reason",
            label: "Reason & Notes",
            render: (h) => (
              <div className="max-w-xs space-y-1">
                <p className="text-xs text-zinc-200">{h.reason}</p>
                {h.internalNote ? <p className="text-[11px] italic text-zinc-500">Note: {h.internalNote}</p> : null}
                {h.restrictedFeatures.length > 0 && h.actionType === "feature_restriction" ? (
                  <div className="flex flex-wrap gap-1">
                    {h.restrictedFeatures.map((f) => (
                      <Badge key={f} tone="warning">{f.replace(/_/g, " ")}</Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            ),
          },
          {
            key: "duration",
            label: "Duration / Expiry",
            render: (h) => (
              <div className="text-xs">
                <p className="text-zinc-300">
                  {h.actionType === "unblock" || h.actionType === "expired"
                    ? "—"
                    : h.isPermanent
                      ? "Permanent"
                      : h.durationHours
                        ? `${h.durationHours}h`
                        : "Indefinite"}
                </p>
                {h.expiresAt ? <p className="mt-0.5 text-[10px] text-zinc-500">exp {formatDate(h.expiresAt)}</p> : null}
                {h.sessionsInvalidated > 0 ? (
                  <p className="mt-0.5 text-[10px] text-socialx-red">{h.sessionsInvalidated} session(s) revoked</p>
                ) : null}
              </div>
            ),
          },
          {
            key: "admin",
            label: "Administrator",
            render: (h) => (
              <div>
                <p className="text-xs text-zinc-300">{h.adminEmail ?? "system"}</p>
                <IdChip value={h.adminId} label="admin id" />
              </div>
            ),
          },
          {
            key: "restoration",
            label: "Status / Unblock",
            render: (h) => (
              <div className="space-y-1 text-xs">
                <Badge tone={h.status === "active" ? "danger" : h.status === "lifted" ? "success" : "neutral"}>
                  {h.status}
                </Badge>
                {h.unblockedAt && h.actionType !== "unblock" ? (
                  <p className="text-[10px] text-emerald-400">
                    Lifted by {h.unblockedBy} ({formatDate(h.unblockedAt)})
                  </p>
                ) : null}
              </div>
            ),
          },
          {
            key: "createdAt",
            label: "Timestamp",
            render: (h) => <span className="text-xs text-zinc-500">{formatDate(h.createdAt)}</span>,
          },
        ]}
        emptyMessage="No account restriction events recorded yet."
        rowKey={(h) => h.id}
      />
    </div>
  );
}
