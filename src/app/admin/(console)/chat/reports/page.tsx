"use client";

import { useState } from "react";
import { adminFetch, AdminApiError, formatDate, formatBytes, relativeTime } from "@/admin/api";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, useToast } from "@/admin/ui";
import { Avatar, IdChip, KeyValue, Section, SidePanel } from "@/admin/components/ui-pro";
import { AccountEnforcementModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import { IconBan, IconEye, IconLock, IconShield, IconTrash } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { chatReportsPage, ReviewedMessageSchema, type ChatMessageReport, type ReviewedMessage } from "@/contracts/chat";

function statusTone(status: string) {
  if (status === "resolved") return "success" as const;
  if (status === "dismissed") return "neutral" as const;
  if (status === "escalated") return "danger" as const;
  if (status === "under_review") return "info" as const;
  return "warning" as const;
}

export default function ReportedMessagesPage() {
  const session = useSession();
  const toast = useToast();
  const canReview = session.permissions.includes("chat:content:review");

  const [target, setTarget] = useState<ChatMessageReport | null>(null);
  const [justification, setJustification] = useState("");
  const [reviewed, setReviewed] = useState<ReviewedMessage | null>(null);
  const [reviewError, setReviewError] = useState<AdminApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<ChatMessageReport | null>(null);
  const [pendingRestrict, setPendingRestrict] = useState<ChatMessageReport | null>(null);
  const [blockAccountTarget, setBlockAccountTarget] = useState<TargetAccountRef | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canBlock = session.permissions.includes("accounts:block");

  function openReview(report: ChatMessageReport) {
    setTarget(report);
    setJustification("");
    setReviewed(null);
    setReviewError(null);
  }

  async function submitReview() {
    if (!target) return;
    setBusy(true);
    setReviewError(null);
    try {
      const search = new URLSearchParams({ reportId: target.id, justification });
      const result = await adminFetch<ReviewedMessage>(
        `/admin-api/socialx/chat/messages/${target.messageId}/review?${search.toString()}`,
      );
      const parsed = ReviewedMessageSchema.safeParse(result);
      if (!parsed.success) throw new AdminApiError(502, "invalid_response", "SocialX returned an unexpected review payload");
      setReviewed(parsed.data as ReviewedMessage);
      toast.push({ tone: "success", title: "Content access recorded", description: "Your justification was written to the SocialX audit log." });
    } catch (error) {
      setReviewError(error instanceof AdminApiError ? error : new AdminApiError(500, "unknown", "Review failed"));
    } finally {
      setBusy(false);
    }
  }

  async function removeMessage(values: Record<string, string>) {
    if (!pendingRemove) return;
    setBusy(true);
    try {
      await adminFetch(`/admin-api/socialx/chat/messages/${pendingRemove.messageId}/remove`, {
        method: "POST",
        body: { reason: values.reason, reportId: pendingRemove.id },
      });
      toast.push({ tone: "success", title: "Message removed", description: "SocialX preserved the moderation record." });
      setPendingRemove(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      toast.push({ tone: "error", title: "SocialX rejected the removal", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  async function restrictSender(values: Record<string, string>) {
    if (!pendingRestrict?.reportedUser) return;
    setBusy(true);
    try {
      await adminFetch(`/admin-api/socialx/chat/accounts/${pendingRestrict.reportedUser.id}/restrict`, {
        method: "POST",
        body: {
          kind: values.kind || "restricted",
          reason: values.reason,
          hours: values.hours ? Number(values.hours) : undefined,
        },
      });
      toast.push({ tone: "success", title: "Sender restricted", description: `@${pendingRestrict.reportedUser.username} restricted by SocialX.` });
      setPendingRestrict(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      toast.push({ tone: "error", title: "Restriction rejected", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  const actions: ResourceAction<ChatMessageReport>[] = [
    {
      id: "claim",
      label: "Claim",
      permission: "chat:reports:resolve",
      confirm: () => ({ title: "Take ownership of this report?", body: "SocialX marks it under review and records you as the handling moderator.", confirmLabel: "Claim report" }),
      request: (report) => ({ method: "POST", path: `/admin-api/socialx/chat/reports/${report.id}/decide`, body: { action: "review" } }),
      successMessage: () => "Report assigned to you",
    },
    {
      id: "resolve",
      label: "Resolve",
      tone: "primary",
      permission: "chat:reports:resolve",
      confirm: () => ({
        title: "Resolve this report?",
        body: "SocialX closes the report with your resolution note.",
        confirmLabel: "Resolve report",
        fields: [{ key: "note", label: "Resolution note", type: "textarea", required: true }],
      }),
      request: (report, values) => ({ method: "POST", path: `/admin-api/socialx/chat/reports/${report.id}/decide`, body: { action: "resolve", note: values.note } }),
      successMessage: () => "Report resolved",
    },
    {
      id: "dismiss",
      label: "Dismiss",
      permission: "chat:reports:resolve",
      confirm: () => ({
        title: "Dismiss this report?",
        body: "No action will be taken against the reported message.",
        confirmLabel: "Dismiss report",
        fields: [{ key: "note", label: "Note (optional)", type: "textarea" }],
      }),
      request: (report, values) => ({ method: "POST", path: `/admin-api/socialx/chat/reports/${report.id}/decide`, body: { action: "dismiss", note: values.note } }),
      successMessage: () => "Report dismissed",
    },
    {
      id: "escalate",
      label: "Escalate",
      tone: "danger",
      permission: "chat:reports:resolve",
      confirm: () => ({
        title: "Escalate this report?",
        body: "Flags the report for a senior administrator decision.",
        confirmLabel: "Escalate",
        fields: [{ key: "note", label: "Escalation note", type: "textarea", required: true }],
      }),
      request: (report, values) => ({ method: "POST", path: `/admin-api/socialx/chat/reports/${report.id}/decide`, body: { action: "escalate", note: values.note } }),
      successMessage: () => "Report escalated",
    },
    {
      id: "note",
      label: "Add note",
      permission: "chat:reports:resolve",
      confirm: () => ({
        title: "Add internal moderation note",
        body: "Visible to administrators only. Never shown to the reporting user.",
        confirmLabel: "Save note",
        fields: [{ key: "note", label: "Internal note", type: "textarea", required: true }],
      }),
      request: (report, values) => ({ method: "POST", path: `/admin-api/socialx/chat/reports/${report.id}/note`, body: { note: values.note } }),
      successMessage: () => "Internal note saved",
    },
  ];

  return (
    <>
      <ResourceView<ChatMessageReport>
        key={refreshKey}
        session={session}
        title="Reported Messages"
        description="Messages reported by SocialX users. Content stays hidden until you open a justified review."
        endpoint="/admin-api/socialx/chat/reports"
        schema={chatReportsPage}
        searchPlaceholder="Search reason, report id or conversation id…"
        filters={[
          { key: "status", label: "status", options: [
            { value: "all", label: "All" },
            { value: "pending", label: "Pending" },
            { value: "under_review", label: "Under review" },
            { value: "resolved", label: "Resolved" },
            { value: "dismissed", label: "Dismissed" },
            { value: "escalated", label: "Escalated" },
          ] },
          { key: "category", label: "category", options: [
            { value: "all", label: "All" },
            { value: "spam", label: "Spam" },
            { value: "abuse", label: "Abuse" },
            { value: "harassment", label: "Harassment" },
            { value: "malicious_link", label: "Malicious link" },
            { value: "threat", label: "Threat" },
            { value: "scam", label: "Scam" },
          ] },
          { key: "priority", label: "priority", options: [
            { value: "all", label: "All" },
            { value: "critical", label: "Critical" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
          ] },
        ]}
        columns={[
          {
            key: "reason",
            label: "Report",
            render: (report) => (
              <div className="max-w-xs">
                <p className="truncate text-sm text-white">{report.reason}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <IdChip value={report.id} label="report id" />
                  <span>{report.category.replace(/_/g, " ")}</span>
                </p>
              </div>
            ),
          },
          {
            key: "sender",
            label: "Reported sender",
            render: (report) => report.reportedUser ? (
              <div className="flex items-center gap-2">
                <Avatar name={report.reportedUser.displayName} size={26} />
                <div className="min-w-0">
                  <p className="truncate text-xs text-zinc-200">@{report.reportedUser.username}</p>
                  <p className="text-[10px] text-zinc-600">chat {report.reportedUser.chatStatus}</p>
                </div>
              </div>
            ) : <span className="text-xs text-zinc-600">unknown</span>,
          },
          {
            key: "reporter",
            label: "Reporter",
            render: (report) => <span className="text-xs text-zinc-400">{report.reporter ? `@${report.reporter.username}` : "system"}</span>,
          },
          { key: "priority", label: "Priority", render: (r) => <Badge tone={r.priority === "critical" ? "danger" : r.priority === "high" ? "warning" : "neutral"}>{r.priority}</Badge> },
          { key: "status", label: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status.replace("_", " ")}</Badge> },
          {
            key: "message",
            label: "Message",
            render: (report) => (
              <div className="flex flex-wrap items-center gap-1">
                <Badge tone={report.messageStatus === "removed" ? "danger" : "neutral"}>{report.messageStatus}</Badge>
                {report.containsLink ? <Badge tone="warning">link</Badge> : null}
                {report.hasAttachment ? <Badge tone="info">file</Badge> : null}
              </div>
            ),
          },
          { key: "createdAt", label: "Reported", render: (r) => <span className="text-xs text-zinc-500">{relativeTime(r.createdAt)}</span> },
          {
            key: "review",
            label: "Inspect / Block",
            render: (report) => (
              <div className="flex flex-wrap items-center gap-1.5">
                {canReview ? (
                  <Button size="sm" variant="subtle" onClick={() => openReview(report)}>
                    <IconEye size={13} /> Review
                  </Button>
                ) : (
                  <span className="text-[11px] text-zinc-600">no access</span>
                )}
                {canBlock && report.reportedUser ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      setBlockAccountTarget({
                        id: report.reportedUser!.id,
                        username: report.reportedUser!.username,
                        displayName: report.reportedUser!.displayName,
                      })
                    }
                  >
                    <IconBan size={12} /> Block Account
                  </Button>
                ) : null}
              </div>
            ),
          },
        ]}
        actions={actions}
        emptyMessage="No message reports match these filters."
        rowKey={(report) => report.id}
      />

      {/* ---------------- restricted review panel ---------------- */}
      <SidePanel
        open={Boolean(target)}
        title="Reported message review"
        subtitle={target ? `${target.category.replace(/_/g, " ")} · report ${target.id.slice(0, 8)}` : undefined}
        onClose={() => { setTarget(null); setReviewed(null); }}
      >
        {!reviewed ? (
          <div className="space-y-5">
            <div className="flex items-start gap-2 rounded-lg border border-socialx-red/30 bg-socialx-red/[0.06] px-4 py-3 text-xs leading-relaxed text-red-200">
              <span className="mt-0.5 shrink-0"><IconLock size={14} /></span>
              <p>
                Private message content is protected. To continue you must record why this access is necessary.
                Your administrator id, this report, the conversation, the message and your justification are written
                to an immutable audit record before any content is returned.
              </p>
            </div>

            {target ? (
              <Card className="p-4">
                <KeyValue items={[
                  { label: "Report reason", value: target.reason },
                  { label: "Category", value: target.category.replace(/_/g, " ") },
                  { label: "Priority", value: target.priority },
                  { label: "Status", value: target.status.replace("_", " ") },
                  { label: "Reported sender", value: target.reportedUser ? `@${target.reportedUser.username}` : "unknown" },
                  { label: "Reporter", value: target.reporter ? `@${target.reporter.username}` : "system" },
                  { label: "Message sent", value: formatDate(target.messageCreatedAt) },
                  { label: "Report filed", value: formatDate(target.createdAt) },
                ]} />
                {target.details ? <p className="mt-3 rounded-md border border-socialx-border bg-black/40 px-3 py-2 text-xs text-zinc-400">{target.details}</p> : null}
              </Card>
            ) : null}

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Justification (minimum 20 characters)
              </span>
              <textarea
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
                rows={4}
                placeholder="e.g. Investigating a reported phishing link to determine whether the sender account requires restriction."
                className="mt-1.5 w-full rounded-lg border border-socialx-border bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-socialx-red focus:outline-none"
              />
              <span className={`mt-1 block text-[11px] ${justification.trim().length >= 20 ? "text-emerald-400" : "text-zinc-600"}`}>
                {justification.trim().length}/20 characters
              </span>
            </label>

            {reviewError ? <ErrorState error={reviewError} /> : null}

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={busy || justification.trim().length < 20} onClick={() => void submitReview()}>
                <IconEye size={14} /> {busy ? "Requesting access…" : "Open reported content"}
              </Button>
              {session.permissions.includes("chat:moderate") && target ? (
                <Button variant="danger" onClick={() => setPendingRemove(target)}>
                  <IconTrash size={14} /> Remove message
                </Button>
              ) : null}
              {session.permissions.includes("chat:restrict") && target?.reportedUser ? (
                <Button variant="subtle" onClick={() => setPendingRestrict(target)}>
                  <IconLock size={14} /> Restrict sender
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-[11px] leading-relaxed text-emerald-200">
              <span className="mt-0.5 shrink-0"><IconShield size={13} /></span>
              <p>{reviewed.accessNotice}</p>
            </div>

            <Section title="Reported message">
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <Avatar name={reviewed.message.sender.displayName} size={32} />
                  <div className="min-w-0">
                    <p className="text-sm text-white">@{reviewed.message.sender.username}</p>
                    <p className="text-[11px] text-zinc-500">
                      account {reviewed.message.sender.accountStatus} · chat {reviewed.message.sender.chatStatus}
                    </p>
                  </div>
                  <span className="ml-auto text-[11px] text-zinc-500">{formatDate(reviewed.message.createdAt)}</span>
                </div>
                <div className="rounded-lg border border-socialx-red/25 bg-socialx-red/[0.05] px-4 py-3">
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-100">{reviewed.message.body}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">{reviewed.message.kind}</Badge>
                  <Badge tone={reviewed.message.status === "removed" ? "danger" : "neutral"}>{reviewed.message.status}</Badge>
                  {reviewed.message.containsLink ? <Badge tone="warning">contains link</Badge> : null}
                  <Badge tone={reviewed.message.spamScore >= 70 ? "danger" : "neutral"}>spam score {reviewed.message.spamScore}</Badge>
                </div>
                {reviewed.message.attachment ? (
                  <div className="rounded-lg border border-socialx-border bg-black/40 px-3 py-2.5">
                    <p className="text-[11px] uppercase tracking-wide text-zinc-500">Attachment (authorised)</p>
                    <a href={reviewed.message.attachment.url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-xs text-socialx-red hover:underline">
                      {reviewed.message.attachment.url}
                    </a>
                    <p className="mt-1 text-[11px] text-zinc-600">
                      {reviewed.message.attachment.mimeType ?? "unknown type"} · {formatBytes(reviewed.message.attachment.sizeBytes ?? 0)}
                    </p>
                  </div>
                ) : null}
              </div>
            </Section>

            <Section title="Minimum surrounding context" hint="Only a small window around the reported message is returned.">
              {reviewed.context.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-zinc-600">No additional context returned.</p>
              ) : (
                <ul className="space-y-2 px-5 py-4">
                  {reviewed.context.map((entry) => (
                    <li key={entry.id} className="rounded-lg border border-socialx-border bg-black/30 px-3 py-2">
                      <p className="text-[11px] text-zinc-500">@{entry.senderUsername} · {formatDate(entry.createdAt)}</p>
                      <p className="mt-1 break-words text-xs text-zinc-300">{entry.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <div className="flex flex-wrap gap-2">
              {session.permissions.includes("chat:moderate") ? (
                <Button variant="danger" onClick={() => setPendingRemove(target)}>
                  <IconTrash size={14} /> Remove message
                </Button>
              ) : null}
              {session.permissions.includes("chat:restrict") && target?.reportedUser ? (
                <Button variant="subtle" onClick={() => setPendingRestrict(target)}>
                  <IconLock size={14} /> Restrict sender
                </Button>
              ) : null}
              <Button variant="subtle" onClick={() => { setReviewed(null); setJustification(""); }}>
                Close content
              </Button>
            </div>
          </div>
        )}
      </SidePanel>

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        busy={busy}
        tone="danger"
        title="Remove this reported message?"
        body="SocialX will remove the message from the conversation and retain the moderation record for the platform retention policy."
        impact="The message becomes unavailable to participants. This action is tied to the report and fully audited."
        confirmLabel="Remove message"
        fields={[{ key: "reason", label: "Removal reason", type: "textarea", required: true }]}
        onCancel={() => setPendingRemove(null)}
        onConfirm={(values) => void removeMessage(values)}
      />

      <ConfirmDialog
        open={Boolean(pendingRestrict)}
        busy={busy}
        tone="danger"
        title={`Restrict @${pendingRestrict?.reportedUser?.username}?`}
        body="SocialX will limit this account's ability to send messages."
        confirmLabel="Apply restriction"
        fields={[
          { key: "kind", label: "Restriction type", type: "select", required: true, options: [
            { value: "restricted", label: "Restricted" },
            { value: "disabled", label: "Disabled" },
            { value: "rate_limited", label: "Rate limited" },
          ] },
          { key: "reason", label: "Reason", type: "textarea", required: true },
          { key: "hours", label: "Duration in hours (empty = indefinite)", type: "number" },
        ]}
        onCancel={() => setPendingRestrict(null)}
        onConfirm={(values) => void restrictSender(values)}
      />

      <AccountEnforcementModal
        target={blockAccountTarget}
        initialMode="block"
        onClose={() => setBlockAccountTarget(null)}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />
    </>
  );
}

void Input;
