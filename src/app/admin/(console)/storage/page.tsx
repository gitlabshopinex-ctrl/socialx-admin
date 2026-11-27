"use client";

import { useState } from "react";
import { adminFetch, formatBytes, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, PageHeader, Skeleton, StatCard, useToast } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { StorageSummarySchema, type StorageSummary } from "@/contracts/api";

export default function StoragePage() {
  const session = useSession();
  const toast = useToast();
  const [confirmRecalc, setConfirmRecalc] = useState(false);
  const [busy, setBusy] = useState(false);
  const resource = useResource<StorageSummary>({
    path: "/admin-api/socialx/storage",
    schema: StorageSummarySchema,
    pollMs: 30000,
  });
  const summary = resource.data;
  const maxKindBytes = Math.max(1, ...(summary?.byKind ?? []).map((entry) => entry.bytes));
  const usage = summary ? Math.min(100, (summary.totalBytes / summary.quotaBytes) * 100) : 0;

  async function recalculate() {
    setBusy(true);
    try {
      const result = await adminFetch<{ summary: string }>("/admin-api/socialx/storage/recalculate", { method: "POST" });
      toast.push({ tone: "success", title: "SocialX recalculated storage", description: result.summary });
      setConfirmRecalc(false);
      await resource.refresh();
    } catch (error) {
      toast.push({ tone: "error", title: "Recalculate rejected", description: error instanceof Error ? error.message : "Unknown error" });
      setConfirmRecalc(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Storage"
        description="Object storage consumed by the SocialX platform, reported by the SocialX API."
        actions={
          <Button
            size="sm"
            variant="subtle"
            onClick={() => setConfirmRecalc(true)}
            disabled={!session.permissions.includes("settings:write") || busy}
          >
            Recalculate per-user usage
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total stored" value={formatBytes(summary?.totalBytes ?? 0)} loading={resource.loading} />
        <StatCard label="Quota" value={formatBytes(summary?.quotaBytes ?? 0)} hint={`${usage.toFixed(2)}% consumed`} loading={resource.loading} />
        <StatCard label="Removed (pending purge)" value={formatBytes(summary?.removedBytes ?? 0)} tone="warning" loading={resource.loading} />
        <StatCard label="Objects" value={(summary?.byKind ?? []).reduce((total, entry) => total + entry.objects, 0)} loading={resource.loading} />
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Quota consumption</h2>
          <Badge tone={usage > 80 ? "danger" : "info"}>{usage.toFixed(2)}%</Badge>
        </div>
        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-zinc-900">
          <div className="h-full rounded-full bg-gradient-to-r from-socialx-red/60 to-socialx-red" style={{ width: `${Math.max(2, usage)}%` }} />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">By media kind</h2>
          </div>
          <ul className="divide-y divide-socialx-border">
            {resource.loading
              ? Array.from({ length: 4 }).map((_, index) => (
                  <li key={index} className="px-5 py-4">
                    <Skeleton className="h-6 w-full" />
                  </li>
                ))
              : (summary?.byKind ?? []).map((entry) => (
                  <li key={entry.kind} className="px-5 py-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-zinc-300">{entry.kind}</span>
                      <span className="text-xs text-zinc-500">
                        {formatBytes(entry.bytes)} · {entry.objects.toLocaleString()} objects
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                      <div className="h-full rounded-full bg-socialx-red/70" style={{ width: `${(entry.bytes / maxKindBytes) * 100}%` }} />
                    </div>
                  </li>
                ))}
          </ul>
        </Card>

        <Card>
          <div className="border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">Top consumers</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                <th className="px-5 py-2 font-medium">Account</th>
                <th className="px-5 py-2 font-medium">Storage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-socialx-border">
              {resource.loading
                ? Array.from({ length: 5 }).map((_, index) => (
                    <tr key={index}>
                      <td className="px-5 py-3">
                        <Skeleton className="h-4 w-32" />
                      </td>
                      <td className="px-5 py-3">
                        <Skeleton className="h-4 w-16" />
                      </td>
                    </tr>
                  ))
                : (summary?.topConsumers ?? []).map((consumer) => (
                    <tr key={consumer.id}>
                      <td className="px-5 py-3">
                        <p className="text-sm text-white">{consumer.displayName}</p>
                        <p className="text-xs text-zinc-500">@{consumer.username}</p>
                      </td>
                      <td className="px-5 py-3 text-xs text-zinc-300">{formatBytes(consumer.bytes)}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmRecalc}
        busy={busy}
        tone="default"
        title="Recalculate storage on SocialX?"
        body="SocialX will recompute every account's storage usage from its media table and reset deleted accounts to zero."
        confirmLabel="Run recalculation"
        onCancel={() => setConfirmRecalc(false)}
        onConfirm={() => void recalculate()}
      />
    </div>
  );
}
