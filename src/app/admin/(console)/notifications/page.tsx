"use client";

import { useState } from "react";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { adminFetch, formatDate } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, Input, Modal, useToast } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { notificationsPage, type SocialxNotification } from "@/contracts/api";
import { relativeTime } from "@/admin/api";

const AUDIENCES = [
  { value: "all", label: "Every SocialX user" },
  { value: "verified", label: "Verified accounts only" },
  { value: "creators", label: "Creator accounts only" },
  { value: "suspended", label: "Suspended accounts" },
  { value: "user", label: "Single user (by id)" },
];

export default function NotificationsPage() {
  const session = useSession();
  const toast = useToast();
  const [composerOpen, setComposerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    audience: "all",
    userId: "",
    title: "",
    body: "",
    kind: "announcement",
    severity: "info",
  });
  const [confirmSend, setConfirmSend] = useState(false);

  const actions: ResourceAction<SocialxNotification>[] = [
    {
      id: "retract",
      label: "Retract",
      tone: "danger",
      permission: "notifications:send",
      confirm: (notification) => ({
        title: "Retract this notification?",
        body: `SocialX will delete "${notification.title}" from the notification store of every recipient.`,
        impact: `${notification.deliveredCount.toLocaleString()} recipients affected.`,
        confirmLabel: "Retract",
      }),
      request: (notification) => ({ method: "DELETE", path: `/admin-api/socialx/notifications/${notification.id}` }),
      successMessage: () => "SocialX retracted the notification",
    },
  ];

  async function send() {
    setBusy(true);
    try {
      const result = await adminFetch<{ recipients: number }>("/admin-api/socialx/notifications/broadcast", {
        method: "POST",
        body: {
          audience: form.audience,
          userId: form.audience === "user" ? form.userId : undefined,
          title: form.title,
          body: form.body,
          kind: form.kind,
          severity: form.severity,
        },
      });
      toast.push({
        tone: "success",
        title: "Announcement delivered",
        description: `SocialX reports ${result.recipients} recipients.`,
      });
      setComposerOpen(false);
      setConfirmSend(false);
      setForm({ audience: "all", userId: "", title: "", body: "", kind: "announcement", severity: "info" });
    } catch (error) {
      toast.push({
        tone: "error",
        title: "SocialX rejected the broadcast",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <ResourceView<SocialxNotification>
        session={session}
        title="Notifications"
        description="Announcements and system messages dispatched through the SocialX notification service."
        endpoint="/admin-api/socialx/notifications"
        schema={notificationsPage}
        searchPlaceholder="Search title or body…"
        filters={[
          {
            key: "kind",
            label: "kind",
            options: [
              { value: "all", label: "All" },
              { value: "announcement", label: "Announcements" },
              { value: "system", label: "System" },
              { value: "moderation", label: "Moderation" },
              { value: "warning", label: "Warnings" },
            ],
          },
        ]}
        columns={[
          {
            key: "title",
            label: "Notification",
            render: (notification) => (
              <div className="max-w-md">
                <p className="text-sm text-white">{notification.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{notification.body}</p>
              </div>
            ),
          },
          { key: "audience", label: "Audience", render: (n) => <Badge tone="info">{n.audience}</Badge> },
          {
            key: "severity",
            label: "Severity",
            render: (n) => <Badge tone={n.severity === "critical" ? "danger" : n.severity === "warning" ? "warning" : "neutral"}>{n.severity}</Badge>,
          },
          {
            key: "deliveredCount",
            label: "Delivered",
            render: (n) => <span className="text-xs text-zinc-300">{n.deliveredCount.toLocaleString()}</span>,
          },
          { key: "sentBy", label: "Sent by", render: (n) => <span className="text-xs text-zinc-500">{n.sentBy ?? "system"}</span> },
          { key: "createdAt", label: "Sent", render: (n) => <span className="text-xs text-zinc-500">{relativeTime(n.createdAt)}</span> },
        ]}
        actions={actions}
        extraToolbar={
          <Button size="sm" variant="primary" onClick={() => setComposerOpen(true)} disabled={!session.permissions.includes("notifications:send")}>
            New announcement
          </Button>
        }
        emptyMessage="No notifications have been sent through SocialX yet."
        rowKey={(n) => n.id}
      />

      <Modal open={composerOpen} title="Compose SocialX announcement" onClose={() => setComposerOpen(false)}>
        <div className="space-y-4">
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Audience</span>
            <select
              value={form.audience}
              onChange={(event) => setForm((current) => ({ ...current, audience: event.target.value }))}
              className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white focus:border-socialx-red focus:outline-none"
            >
              {AUDIENCES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {form.audience === "user" ? (
            <label className="block">
              <span className="text-xs uppercase tracking-wide text-zinc-500">SocialX user id</span>
              <Input value={form.userId} onChange={(value) => setForm((c) => ({ ...c, userId: value }))} placeholder="uuid" className="mt-1" />
            </label>
          ) : null}
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Title</span>
            <Input value={form.title} onChange={(value) => setForm((c) => ({ ...c, title: value }))} className="mt-1" />
          </label>
          <label className="block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">Body</span>
            <textarea
              value={form.body}
              rows={4}
              onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
              className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white focus:border-socialx-red focus:outline-none"
            />
          </label>
          <div className="flex gap-3">
            <label className="flex-1">
              <span className="text-xs uppercase tracking-wide text-zinc-500">Kind</span>
              <select
                value={form.kind}
                onChange={(event) => setForm((c) => ({ ...c, kind: event.target.value }))}
                className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white"
              >
                {["announcement", "system", "moderation", "warning"].map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex-1">
              <span className="text-xs uppercase tracking-wide text-zinc-500">Severity</span>
              <select
                value={form.severity}
                onChange={(event) => setForm((c) => ({ ...c, severity: event.target.value }))}
                className="mt-1 w-full rounded-md border border-socialx-border bg-black px-3 py-2 text-sm text-white"
              >
                {["info", "warning", "critical"].map((severity) => (
                  <option key={severity} value={severity}>
                    {severity}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="subtle" onClick={() => setComposerOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={form.title.length < 2 || form.body.length < 2 || busy}
              onClick={() => setConfirmSend(true)}
            >
              Review &amp; send
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSend}
        busy={busy}
        tone="default"
        title="Send through the SocialX notification API?"
        body={`"${form.title}" will be delivered to the ${form.audience} audience inside the SocialX app.`}
        impact="This affects many SocialX users at once and cannot be undone without retracting each notification."
        confirmLabel="Send announcement"
        onCancel={() => setConfirmSend(false)}
        onConfirm={() => void send()}
      />

      <p className="text-xs text-zinc-600">
        Delivery timestamps come from SocialX ({formatDate(new Date().toISOString())} on this console).
      </p>
    </div>
  );
}
