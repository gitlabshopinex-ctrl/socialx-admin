"use client";

import { useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, PageHeader, TableSkeleton, useToast } from "@/admin/ui";
import { Avatar, IdChip, Paginationless } from "@/admin/components/moderation-helpers";
import { Section, Tabs } from "@/admin/components/ui-pro";
import { AccountEnforcementModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import { IconAlert, IconBan, IconGavel, IconRefresh, IconTrash } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { chatModerationPage } from "@/contracts/chat";
import { z } from "zod";
import { paginated } from "@/contracts/rbac";

const SignalSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  kind: z.string(),
  status: z.string(),
  spamScore: z.number(),
  containsLink: z.boolean(),
  deliveryError: z.string().nullable().optional(),
  createdAt: z.string(),
  sender: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  reportCount: z.number(),
  reportId: z.string().nullable().optional(),
});
const signalsPage = paginated(SignalSchema);
type Signal = z.infer<typeof SignalSchema>;

export default function MessageModerationPage() {
  const session = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<"signals" | "history">("signals");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  const [pendingRemove, setPendingRemove] = useState<Signal | null>(null);
  const [pendingRestore, setPendingRestore] = useState<Signal | null>(null);
  const [blockTarget, setBlockTarget] = useState<TargetAccountRef | null>(null);
  const [busy, setBusy] = useState(false);
  const canBlock = session.permissions.includes("accounts:block");

  const signals = useResource<{ data: Signal[] }>({
    path: "/admin-api/socialx/chat/moderation",
    query: { page, pageSize: 20, category: category === "all" ? undefined : category },
    schema: signalsPage,
    enabled: tab === "signals",
  });

  const history = useResource({
    path: "/admin-api/socialx/chat/moderation/history",
    query: { page, pageSize: 20 },
    schema: chatModerationPage,
    enabled: tab === "history",
  });

  async function act(signal: Signal, action: "remove" | "restore", values: Record<string, string>) {
    setBusy(true);
    try {
      if (action === "remove") {
        if (!signal.reportId) throw new AdminApiError(400, "report_required", "This message has no report. Removal requires a reported message.");
        await adminFetch(`/admin-api/socialx/chat/messages/${signal.id}/remove`, {
          method: "POST",
          body: { reason: values.reason, reportId: signal.reportId },
        });
      } else {
        await adminFetch(`/admin-api/socialx/chat/messages/${signal.id}/restore`, {
          method: "POST",
          body: { reason: values.reason },
        });
      }
      toast.push({ tone: "success", title: action === "remove" ? "Message removed" : "Message restored", description: "SocialX recorded the moderation decision." });
      setPendingRemove(null);
      setPendingRestore(null);
      void signals.refresh();
      void history.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "SocialX rejected the action", description: error instanceof AdminApiError ? error.message : "Unknown error" });
    } finally {
      setBusy(false);
    }
  }

  const rows = signals.data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Message Moderation"
        description="Spam, malicious-link and delivery signals derived from message metadata. Removals require a linked report."
        actions={
          <Button size="sm" variant="subtle" onClick={() => (tab === "signals" ? signals.refresh() : history.refresh())}>
            <IconRefresh size={13} /> Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={(next) => { setTab(next); setPage(1); }}
          tabs={[
            { value: "signals", label: "Detection signals" },
            { value: "history", label: "Decision history" },
          ]}
        />
        {tab === "signals" ? (
          <Tabs
            value={category}
            onChange={(next) => { setCategory(next); setPage(1); }}
            tabs={[
              { value: "all", label: "All" },
              { value: "spam", label: "Spam" },
              { value: "links", label: "Links" },
              { value: "failed", label: "Failed delivery" },
            ]}
          />
        ) : null}
      </div>

      {tab === "signals" ? (
        <Card>
          {signals.loading ? <TableSkeleton rows={6} cols={5} /> : rows.length === 0 ? (
            <p className="px-6 py-14 text-center text-sm text-zinc-500">No moderation signals in this category.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                    <th className="px-4 py-3 font-medium">Sender</th>
                    <th className="px-4 py-3 font-medium">Message</th>
                    <th className="px-4 py-3 font-medium">Signals</th>
                    <th className="px-4 py-3 font-medium">Spam score</th>
                    <th className="px-4 py-3 font-medium">Reports</th>
                    <th className="px-4 py-3 font-medium">Sent</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-socialx-border">
                  {rows.map((signal) => (
                    <tr key={signal.id} className="transition hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={signal.sender.displayName} size={26} />
                          <span className="text-xs text-zinc-200">@{signal.sender.username}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <IdChip value={signal.id} label="message id" />
                          <Badge tone="neutral">{signal.kind}</Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {signal.containsLink ? <Badge tone="warning">link</Badge> : null}
                          {signal.status === "failed" ? <Badge tone="danger">failed</Badge> : null}
                          {signal.status === "removed" ? <Badge tone="danger">removed</Badge> : null}
                          {signal.spamScore >= 70 ? <Badge tone="danger">spam</Badge> : null}
                        </div>
                        {signal.deliveryError ? <p className="mt-1 text-[11px] text-zinc-600">{signal.deliveryError}</p> : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={signal.spamScore >= 70 ? "danger" : signal.spamScore >= 40 ? "warning" : "neutral"}>{signal.spamScore}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        {signal.reportCount > 0 ? (
                          <Link href="/admin/chat/reports" className="text-xs text-socialx-red hover:underline">{signal.reportCount} report(s)</Link>
                        ) : <span className="text-xs text-zinc-600">none</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">{relativeTime(signal.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {canBlock ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setBlockTarget({
                                  id: signal.sender.id,
                                  username: signal.sender.username,
                                  displayName: signal.sender.displayName,
                                })
                              }
                            >
                              <IconBan size={12} /> Block Account
                            </Button>
                          ) : null}
                          {session.permissions.includes("chat:moderate") ? (
                            signal.status === "removed" ? (
                              <Button size="sm" variant="subtle" onClick={() => setPendingRestore(signal)}>Restore</Button>
                            ) : (
                              <Button size="sm" variant="subtle" disabled={!signal.reportId} onClick={() => setPendingRemove(signal)}>
                                <IconTrash size={12} /> Remove
                              </Button>
                            )
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginationless pagination={signals.pagination} onPage={setPage} />
        </Card>
      ) : (
        <Section title="Moderation decision history" hint="Every chat moderation decision recorded by the SocialX backend.">
          {history.loading ? <TableSkeleton rows={6} cols={4} /> : (
            <>
              <ul className="divide-y divide-socialx-border">
                {((history.data as { data?: { id: string; action: string; summary: string; actorEmail?: string | null; createdAt: string }[] } | null)?.data ?? []).map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-xs text-zinc-200">{entry.summary}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-socialx-red/80">{entry.action}</p>
                    </div>
                    <div className="text-right text-[11px] text-zinc-600">
                      <p>{entry.actorEmail ?? "system"}</p>
                      <p>{formatDate(entry.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <Paginationless pagination={history.pagination} onPage={setPage} />
            </>
          )}
        </Section>
      )}

      <div className="flex items-start gap-2 rounded-lg border border-socialx-border bg-socialx-panel px-4 py-3 text-[11px] leading-relaxed text-zinc-500">
        <span className="mt-0.5 shrink-0 text-zinc-600"><IconAlert size={13} /></span>
        <p>
          Signals are computed from message metadata only — no private content is displayed on this page.
          Removals are tied to a user report and preserve the moderation record.
        </p>
      </div>

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        busy={busy}
        tone="danger"
        title="Remove this message?"
        body="The removal is linked to the existing report for this message and recorded in the audit trail."
        confirmLabel="Remove message"
        fields={[{ key: "reason", label: "Moderation reason", type: "textarea", required: true }]}
        onCancel={() => setPendingRemove(null)}
        onConfirm={(values) => pendingRemove && void act(pendingRemove, "remove", values)}
      />
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        busy={busy}
        tone="default"
        title="Restore this message?"
        body="SocialX will make the message visible in its conversation again."
        confirmLabel="Restore message"
        fields={[{ key: "reason", label: "Reason for restoring", type: "textarea", required: true }]}
        onCancel={() => setPendingRestore(null)}
        onConfirm={(values) => pendingRestore && void act(pendingRestore, "restore", values)}
      />
      <AccountEnforcementModal
        target={blockTarget}
        initialMode="block"
        onClose={() => setBlockTarget(null)}
        onSuccess={() => { void signals.refresh(); void history.refresh(); }}
      />
    </div>
  );
}

void IconGavel;
