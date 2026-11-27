"use client";

import { adminFetch, formatBytes, useResource } from "@/admin/api";
import { Badge, Button, Card, PageHeader, Skeleton, StatCard, useToast } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { StatsOverviewSchema, type StatsOverview } from "@/contracts/api";
import { useRouter } from "next/navigation";

export default function DashboardPage() {
  const session = useSession();
  const router = useRouter();
  const toast = useToast();
  const resource = useResource<StatsOverview>({
    path: "/admin-api/socialx/stats/overview",
    schema: StatsOverviewSchema,
    pollMs: 20000,
  });
  const stats = resource.data;

  const maxSignups = Math.max(1, ...(stats?.signupSeries ?? []).map((point) => point.count));

  async function quickAction(path: string, body: Record<string, unknown>, label: string) {
    try {
      await adminFetch(path, { method: "POST", body });
      toast.push({ tone: "success", title: label, description: "SocialX confirmed the operation." });
      await resource.refresh();
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Action rejected by SocialX",
        description: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform dashboard"
        description="Live figures read from the SocialX platform API. Nothing on this page is cached or mocked."
        actions={
          <>
            <Button size="sm" variant="subtle" onClick={() => router.push("/admin/api-docs")}>
              API contract
            </Button>
            <Button size="sm" onClick={() => resource.refresh()} disabled={resource.refreshing}>
              {resource.refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        }
      />

      {stats?.health.emergencyLockdown ? (
        <div className="rounded-lg border border-socialx-red bg-socialx-red/10 px-5 py-4">
          <p className="text-sm font-semibold text-socialx-red">Emergency lockdown engaged</p>
          <p className="mt-1 text-xs text-zinc-300">
            The SocialX backend is refusing every mutating administrative action except lifting the lockdown.
          </p>
          <Button
            className="mt-3"
            size="sm"
            variant="danger"
            onClick={() => quickAction("/admin-api/socialx/settings/emergency", { enabled: false, reason: "Lifted from dashboard" }, "Lockdown lifted")}
          >
            Lift lockdown
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={stats?.totals.users ?? 0} hint={`${stats?.growth.signupsLast24h ?? 0} sign-ups in 24h`} loading={resource.loading} />
        <StatCard label="Active users" value={stats?.totals.activeUsers ?? 0} hint={`${stats?.totals.suspendedUsers ?? 0} suspended`} loading={resource.loading} />
        <StatCard label="Posts" value={stats?.totals.posts ?? 0} hint={`${stats?.growth.postsLast24h ?? 0} created in 24h`} loading={resource.loading} />
        <StatCard label="Open reports" value={stats?.totals.openReports ?? 0} tone={((stats?.totals.criticalReports ?? 0) > 0 ? "danger" : "default")} hint={`${stats?.totals.criticalReports ?? 0} critical`} loading={resource.loading} />
        <StatCard label="Pending review" value={stats?.totals.pendingReview ?? 0} tone="warning" hint={`${stats?.totals.removedContent ?? 0} removed`} loading={resource.loading} />
        <StatCard label="Comments" value={stats?.totals.comments ?? 0} loading={resource.loading} />
        <StatCard label="Stories live" value={stats?.totals.stories ?? 0} loading={resource.loading} />
        <StatCard label="Storage used" value={formatBytes(stats?.content.bytesStored ?? 0)} hint={`${stats?.content.photos ?? 0} photos · ${stats?.content.videos ?? 0} videos · ${stats?.content.shorts ?? 0} shorts`} loading={resource.loading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">Sign-ups (14 days)</h2>
            <Badge tone="info">from SocialX API</Badge>
          </div>
          <div className="flex h-52 items-end gap-2 px-5 py-5">
            {resource.loading
              ? Array.from({ length: 12 }).map((_, index) => <Skeleton key={index} className="h-40 flex-1" />)
              : (stats?.signupSeries ?? []).map((point) => (
                  <div key={point.day} className="group flex flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] text-zinc-500 opacity-0 transition group-hover:opacity-100">{point.count}</span>
                    <div
                      className="w-full rounded-t bg-gradient-to-t from-socialx-red/30 to-socialx-red transition-all"
                      style={{ height: `${Math.max(4, (point.count / maxSignups) * 100)}%` }}
                    />
                    <span className="text-[9px] text-zinc-600">{point.day.slice(5)}</span>
                  </div>
                ))}
          </div>
        </Card>

        <Card>
          <div className="border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">Platform health</h2>
          </div>
          <dl className="space-y-3 px-5 py-4 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-zinc-500">Maintenance mode</dt>
              <dd>
                <Badge tone={stats?.health.maintenanceMode ? "warning" : "success"}>
                  {stats?.health.maintenanceMode ? "ON" : "off"}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-500">Emergency lockdown</dt>
              <dd>
                <Badge tone={stats?.health.emergencyLockdown ? "danger" : "success"}>
                  {stats?.health.emergencyLockdown ? "ENGAGED" : "off"}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-500">API version</dt>
              <dd className="font-mono text-xs text-zinc-300">{stats?.health.apiVersion ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-500">Backend uptime</dt>
              <dd className="text-xs text-zinc-300">{Math.floor((stats?.health.uptimeSeconds ?? 0) / 60)} min</dd>
            </div>
            <div>
              <dt className="pb-2 text-zinc-500">Disabled features</dt>
              <dd className="flex flex-wrap gap-1">
                {(stats?.health.disabledFeatures ?? []).length === 0 ? (
                  <span className="text-xs text-zinc-600">All features enabled</span>
                ) : (
                  (stats?.health.disabledFeatures ?? []).map((feature) => (
                    <Badge key={feature} tone="danger">
                      {feature}
                    </Badge>
                  ))
                )}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">Report pipeline</h2>
          </div>
          <ul className="divide-y divide-socialx-border text-sm">
            {(stats?.reportSeries ?? []).map((entry) => (
              <li key={entry.status} className="flex items-center justify-between px-5 py-3">
                <span className="text-zinc-400">{entry.status.replace("_", " ")}</span>
                <span className="font-mono text-zinc-200">{entry.count}</span>
              </li>
            ))}
            {resource.loading ? <li className="px-5 py-6"><Skeleton className="h-6 w-full" /></li> : null}
          </ul>
        </Card>

        <Card>
          <div className="border-b border-socialx-border px-5 py-3">
            <h2 className="text-sm font-semibold text-white">Highest risk content</h2>
          </div>
          <ul className="divide-y divide-socialx-border text-sm">
            {(stats?.topFlagged ?? []).map((post) => (
              <li key={post.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <span className="truncate text-zinc-300">{post.caption || "(no caption)"}</span>
                <Badge tone={post.moderationScore > 70 ? "danger" : "warning"}>score {post.moderationScore}</Badge>
              </li>
            ))}
            {resource.loading ? <li className="px-5 py-6"><Skeleton className="h-6 w-full" /></li> : null}
          </ul>
        </Card>
      </div>

      <p className="text-xs text-zinc-600">
        Signed in as {session.email} · {session.permissions.length} SocialX permissions granted to your role.
      </p>
    </div>
  );
}
