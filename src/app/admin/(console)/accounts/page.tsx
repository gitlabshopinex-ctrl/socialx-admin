"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import {
  Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, PaginationControls,
  Skeleton, StatCard, TableSkeleton, useToast,
} from "@/admin/ui";
import { Avatar, IdChip, KeyValue, Section, SidePanel, StatusDot, Tabs } from "@/admin/components/ui-pro";
import {
  AccountEnforcementModal,
  AccountUnblockModal,
  type EnforcementMode,
  type TargetAccountRef,
} from "@/admin/components/account-actions-modal";
import {
  IconAlert, IconBan, IconCheck, IconHistory, IconLock, IconRefresh, IconSearch,
  IconShield, IconShieldAlert, IconUserCheck, IconUsers,
} from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import {
  AccountDetailSchema,
  accountsPage,
  AccountSummarySchema,
  type AccountDetail,
  type AccountRecord,
  type AccountSummary,
  type EnforcementAction,
} from "@/contracts/accounts";

function statusBadge(status: string) {
  if (status === "active") return <Badge tone="success">active</Badge>;
  if (status === "blocked") return <Badge tone="danger">blocked</Badge>;
  if (status === "suspended") return <Badge tone="warning">suspended</Badge>;
  if (status === "banned") return <Badge tone="danger">banned</Badge>;
  return <Badge tone="neutral">{status}</Badge>;
}

const FILTERS = [
  { value: "all", label: "All accounts" },
  { value: "active", label: "Active" },
  { value: "blocked", label: "Blocked" },
  { value: "suspended", label: "Temp Suspended" },
  { value: "banned", label: "Permanently Banned" },
  { value: "restricted", label: "Feature Restricted" },
  { value: "verified", label: "Verified" },
  { value: "reported", label: "Reported" },
];

export default function AccountControlPage() {
  const session = useSession();
  const toast = useToast();

  const canBlock = session.permissions.includes("accounts:block");
  const canUnblock = session.permissions.includes("accounts:unblock");
  const canBan = session.permissions.includes("accounts:ban");
  const canRestrictFeatures = session.permissions.includes("accounts:restrict_features");

  const [filter, setFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "enforcement" | "history">("overview");
  const [enforceTarget, setEnforceTarget] = useState<{ account: TargetAccountRef; mode: EnforcementMode } | null>(null);
  const [unblockTarget, setUnblockTarget] = useState<TargetAccountRef | null>(null);
  const [liveCheckResult, setLiveCheckResult] = useState<{ action: string; allowed: boolean; httpStatus: number; code: string; message: string } | null>(null);
  const [checkingAction, setCheckingAction] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const summary = useResource<AccountSummary>({
    path: "/admin-api/socialx/accounts/summary",
    schema: AccountSummarySchema,
    pollMs: 30000,
  });

  const list = useResource<{ data: AccountRecord[] }>({
    path: "/admin-api/socialx/accounts",
    query: {
      page,
      pageSize: 20,
      q: q || undefined,
      filter: filter === "all" ? undefined : filter,
    },
    schema: accountsPage,
  });

  const detail = useResource<AccountDetail>({
    path: detailId ? `/admin-api/socialx/accounts/${detailId}` : "/admin-api/socialx/accounts",
    schema: AccountDetailSchema,
    enabled: Boolean(detailId),
  });

  function refreshAll() {
    void summary.refresh();
    void list.refresh();
    if (detailId) void detail.refresh();
    setLiveCheckResult(null);
  }

  async function runLiveEnforcementTest(userId: string, action: EnforcementAction) {
    setCheckingAction(action);
    try {
      const res = await adminFetch<{ allowed: boolean; httpStatus: number; code: string; message: string }>(
        `/admin-api/socialx/accounts/${userId}/enforce-check`,
        { method: "POST", body: { action } },
      );
      setLiveCheckResult({ action, ...res });
    } catch (err) {
      toast.push({
        tone: "error",
        title: "Check failed",
        description: err instanceof AdminApiError ? err.message : "Could not check enforcement",
      });
    } finally {
      setCheckingAction(null);
    }
  }

  const rows = list.data?.data ?? [];
  const s = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Control"
        description="Search any SocialX account to block, temporarily suspend, permanently ban, apply granular feature restrictions, or unblock — enforced live by the SocialX backend."
        actions={
          <>
            <Link
              href="/admin/accounts/history"
              className="inline-flex items-center gap-1.5 border border-socialx-border bg-socialx-panel px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-socialx-red hover:text-white"
            >
              <IconHistory size={13} /> Block &amp; Restriction History
            </Link>
            <Button size="sm" variant="subtle" onClick={refreshAll} disabled={list.refreshing}>
              <IconRefresh size={13} /> {list.refreshing ? "Syncing…" : "Refresh"}
            </Button>
          </>
        }
      />

      {/* Live Summary KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Registered" value={s?.total ?? 0} hint={`${s?.verified ?? 0} verified`} loading={summary.loading} icon={<IconUsers size={15} />} />
        <StatCard label="Active" value={s?.active ?? 0} tone="success" hint={`${s?.activeSessions ?? 0} active sessions`} loading={summary.loading} icon={<IconUserCheck size={15} />} />
        <StatCard label="Blocked" value={s?.blocked ?? 0} tone={(s?.blocked ?? 0) > 0 ? "danger" : "default"} hint="Access & APIs blocked" loading={summary.loading} icon={<IconShieldAlert size={15} />} />
        <StatCard label="Temp Suspended" value={s?.suspended ?? 0} tone={(s?.suspended ?? 0) > 0 ? "warning" : "default"} hint="Auto-expires on backend" loading={summary.loading} icon={<IconLock size={15} />} />
        <StatCard label="Permanent Bans" value={s?.banned ?? 0} tone={(s?.banned ?? 0) > 0 ? "danger" : "default"} hint="Disabled until lifted" loading={summary.loading} icon={<IconBan size={15} />} />
        <StatCard label="Feature Restricted" value={s?.featureRestricted ?? 0} tone={(s?.featureRestricted ?? 0) > 0 ? "warning" : "default"} hint={`${s?.reported ?? 0} reported accounts`} loading={summary.loading} icon={<IconAlert size={15} />} />
      </div>

      {/* Main Accounts Registry Card */}
      <Card>
        <div className="space-y-3 border-b border-socialx-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex min-w-[260px] flex-1 items-center gap-2 border border-socialx-border bg-black px-3 py-2 focus-within:border-socialx-red">
              <span className="text-zinc-600"><IconSearch size={14} /></span>
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by username, display name, email, phone, or user ID…"
                className="w-full bg-transparent text-sm text-white placeholder:text-zinc-600 focus:outline-none"
              />
              {searchInput ? (
                <button onClick={() => setSearchInput("")} className="text-xs text-zinc-500 hover:text-white">Clear</button>
              ) : null}
            </div>
            {list.lastUpdated ? (
              <span className="text-[11px] text-zinc-500">
                synced {new Date(list.lastUpdated).toLocaleTimeString()} · real SocialX API
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  onClick={() => { setFilter(item.value); setPage(1); }}
                  className={`border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-socialx-red bg-socialx-red text-white sx-on-accent"
                      : "border-socialx-border bg-socialx-surface text-zinc-400 hover:border-zinc-600 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {list.error ? <ErrorState error={list.error} onRetry={() => list.refresh()} /> : null}

        {list.loading ? (
          <TableSkeleton rows={7} cols={6} />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState title="No accounts found" message="No SocialX accounts matched your current search or filter criteria." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead>
                <tr className="border-b border-socialx-border bg-socialx-surface text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">User ID</th>
                  <th className="px-4 py-3">Email / Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Current Restrictions</th>
                  <th className="px-4 py-3">Sessions / Activity</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-socialx-border">
                {rows.map((account) => {
                  const isRestricted =
                    account.status === "blocked" ||
                    account.status === "suspended" ||
                    account.status === "banned" ||
                    account.restrictedFeatures.length > 0;
                  return (
                    <tr key={account.id} className="transition hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <button
                          onClick={() => { setDetailId(account.id); setDetailTab("overview"); setLiveCheckResult(null); }}
                          className="flex items-center gap-3 text-left transition hover:opacity-80"
                        >
                          <Avatar name={account.displayName} src={account.avatarUrl} size={34} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-medium text-white">
                              <span className="truncate">{account.displayName}</span>
                              {account.verified ? (
                                <Badge tone={account.verifiedTier === "gold" ? "warning" : "info"}>
                                  {account.verifiedTier ?? "verified"}
                                </Badge>
                              ) : null}
                            </p>
                            <p className="text-xs text-zinc-500">@{account.username}</p>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <IdChip value={account.id} label="user id" />
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-zinc-300">{account.email}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{account.phone ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {statusBadge(account.status)}
                          {account.reportsCount > 0 ? (
                            <span className="text-[10px] text-amber-300">{account.reportsCount} report(s)</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[230px]">
                        {account.status !== "active" ? (
                          <div className="space-y-1">
                            <p className="line-clamp-2 text-xs text-red-200">
                              {account.activeRestriction?.reason ?? account.suspensionReason ?? "Restricted"}
                            </p>
                            <p className="text-[10px] text-zinc-500">
                              {account.status === "banned" || account.activeRestriction?.isPermanent
                                ? "Permanent"
                                : account.suspendedUntil
                                  ? `Expires ${formatDate(account.suspendedUntil)}`
                                  : "Active"}
                            </p>
                          </div>
                        ) : account.restrictedFeatures.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {account.restrictedFeatures.map((f) => (
                              <Badge key={f} tone="warning">{f.replace(/_/g, " ")}</Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-600">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-zinc-300">{account.activeSessionsCount} active session(s)</p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">active {relativeTime(account.lastActiveAt)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">{formatDate(account.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="subtle"
                            onClick={() => { setDetailId(account.id); setDetailTab("overview"); setLiveCheckResult(null); }}
                          >
                            Inspect
                          </Button>
                          {isRestricted && canUnblock && account.status !== "deleted" ? (
                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => setUnblockTarget(account)}
                            >
                              <IconUserCheck size={12} /> Unblock
                            </Button>
                          ) : null}
                          {canBlock && account.status !== "deleted" ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => setEnforceTarget({ account, mode: "block" })}
                            >
                              <IconBan size={12} /> Block Account
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationControls pagination={list.pagination} onPage={setPage} />
      </Card>

      {/* ==================== ACCOUNT DETAIL SIDE DRAWER ==================== */}
      <SidePanel
        open={Boolean(detailId)}
        title={detail.data ? `${detail.data.account.displayName} (@${detail.data.account.username})` : "Account Control Detail"}
        subtitle={detail.data ? `${detail.data.account.email} · ${detail.data.account.phone ?? "no phone"}` : undefined}
        onClose={() => { setDetailId(null); setLiveCheckResult(null); }}
      >
        {detail.loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
          </div>
        ) : detail.error ? (
          <ErrorState error={detail.error} onRetry={() => detail.refresh()} />
        ) : detail.data ? (
          <div className="space-y-5">
            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border border-socialx-border bg-socialx-panel p-4">
              <div className="flex items-center gap-3">
                <Avatar name={detail.data.account.displayName} src={detail.data.account.avatarUrl} size={44} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(detail.data.account.status)}
                    <Badge tone="neutral">session v{detail.data.account.sessionVersion}</Badge>
                    <IdChip value={detail.data.account.id} label="user id" />
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {detail.data.account.followersCount.toLocaleString()} followers · {detail.data.account.postsCount} posts · {detail.data.removedModerationPostsCount} mod-removed posts
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {canBlock && detail.data.account.status !== "deleted" ? (
                  <Button size="sm" variant="primary" onClick={() => setEnforceTarget({ account: detail.data!.account, mode: "block" })}>
                    <IconBan size={13} /> Block
                  </Button>
                ) : null}
                {canBlock && detail.data.account.status !== "deleted" ? (
                  <Button size="sm" variant="subtle" onClick={() => setEnforceTarget({ account: detail.data!.account, mode: "suspend" })}>
                    Temp Suspend
                  </Button>
                ) : null}
                {canRestrictFeatures && detail.data.account.status !== "deleted" ? (
                  <Button size="sm" variant="subtle" onClick={() => setEnforceTarget({ account: detail.data!.account, mode: "features" })}>
                    Restrict Features
                  </Button>
                ) : null}
                {canBan && detail.data.account.status !== "deleted" ? (
                  <Button size="sm" variant="danger" onClick={() => setEnforceTarget({ account: detail.data!.account, mode: "ban" })}>
                    Permanent Ban
                  </Button>
                ) : null}
                {canUnblock &&
                  (detail.data.account.status !== "active" || detail.data.account.restrictedFeatures.length > 0) &&
                  detail.data.account.status !== "deleted" ? (
                  <Button size="sm" variant="default" onClick={() => setUnblockTarget(detail.data!.account)}>
                    <IconUserCheck size={13} /> Unblock Account
                  </Button>
                ) : null}
                <Link
                  href={`/admin/users/${detail.data.account.id}`}
                  className="inline-flex items-center border border-socialx-border px-2.5 py-1.5 text-xs text-zinc-300 hover:border-socialx-red hover:text-white"
                >
                  Full Profile →
                </Link>
              </div>
            </div>

            {detail.data.account.restrictionMessage ? (
              <div className="border border-socialx-red/40 bg-socialx-red/[0.08] p-3.5 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-socialx-red">
                  User-Facing SocialX Restriction Notice
                </p>
                <p className="mt-1 text-zinc-200">{detail.data.account.restrictionMessage}</p>
              </div>
            ) : null}

            <Tabs
              value={detailTab}
              onChange={setDetailTab}
              tabs={[
                { value: "overview", label: "Overview & Sessions", count: detail.data.sessions.length },
                { value: "enforcement", label: "Live API Enforcement" },
                { value: "history", label: "Restriction History", count: detail.data.history.length },
              ]}
            />

            {detailTab === "overview" ? (
              <div className="space-y-4">
                <Card className="p-4">
                  <KeyValue
                    items={[
                      { label: "User ID", value: <span className="font-mono text-xs">{detail.data.account.id}</span> },
                      { label: "Email", value: detail.data.account.email },
                      { label: "Phone", value: detail.data.account.phone ?? "—" },
                      { label: "Verification", value: detail.data.account.verified ? `Verified (${detail.data.account.verifiedTier ?? "blue"})` : "Not verified" },
                      { label: "Chat Status", value: detail.data.account.chatStatus },
                      { label: "Restricted Features", value: detail.data.account.restrictedFeatures.length > 0 ? detail.data.account.restrictedFeatures.join(", ") : "None" },
                      { label: "Last Active", value: formatDate(detail.data.account.lastActiveAt) },
                      { label: "Account Created", value: formatDate(detail.data.account.createdAt) },
                    ]}
                  />
                </Card>

                <Section title={`SocialX User Sessions (${detail.data.sessions.length})`} description="Invalidated immediately upon block, suspension, or ban">
                  {detail.data.sessions.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-zinc-500">No recorded sessions.</p>
                  ) : (
                    <ul className="divide-y divide-socialx-border">
                      {detail.data.sessions.map((sess) => (
                        <li key={sess.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                          <div>
                            <p className="font-medium text-zinc-200">{sess.device}</p>
                            <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                              {sess.ip ?? "—"} · last seen {relativeTime(sess.lastActiveAt)}
                            </p>
                          </div>
                          <div className="text-right">
                            <StatusDot tone={sess.status === "active" ? "success" : "danger"} label={sess.status} />
                            {sess.revokedReason ? (
                              <p className="mt-0.5 text-[10px] text-zinc-500">{sess.revokedReason}</p>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              </div>
            ) : detailTab === "enforcement" ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2 border border-socialx-border bg-black/30 px-4 py-3 text-xs text-zinc-400">
                  <IconShield size={14} className="mt-0.5 shrink-0 text-socialx-red" />
                  <p>
                    Real server-side enforcement policy currently applied by the SocialX API for @{detail.data.account.username}.
                    Click <strong className="text-white">Verify</strong> on any action to test the live enforcement endpoint.
                  </p>
                </div>

                {liveCheckResult ? (
                  <div className={`border p-3.5 text-xs ${liveCheckResult.allowed ? "border-emerald-500/40 bg-emerald-500/10" : "border-socialx-red/50 bg-socialx-red/10"}`}>
                    <p className="font-mono text-[11px] font-semibold">
                      POST /socialx-api/v1/accounts/{detail.data.account.id.slice(0, 8)}/enforce-check ({liveCheckResult.action}) → HTTP {liveCheckResult.httpStatus} ({liveCheckResult.code})
                    </p>
                    <p className="mt-1 text-zinc-200">{liveCheckResult.message}</p>
                  </div>
                ) : null}

                <Section title="Platform Action Enforcement Matrix">
                  <ul className="divide-y divide-socialx-border">
                    {detail.data.enforcementMatrix.map((item) => (
                      <li key={item.action} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-mono font-medium text-zinc-200">{item.action.replace(/_/g, " ")}</p>
                          <p className="mt-0.5 truncate text-[11px] text-zinc-500">{item.message}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge tone={item.allowed ? "success" : "danger"}>
                            {item.allowed ? (
                              <span className="inline-flex items-center gap-1"><IconCheck size={10} /> 200 Allowed</span>
                            ) : (
                              <span className="inline-flex items-center gap-1"><IconBan size={10} /> {item.httpStatus} Blocked</span>
                            )}
                          </Badge>
                          <Button
                            size="sm"
                            variant="subtle"
                            disabled={checkingAction === item.action}
                            onClick={() => void runLiveEnforcementTest(detail.data!.account.id, item.action as EnforcementAction)}
                          >
                            {checkingAction === item.action ? "…" : "Verify"}
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Section>
              </div>
            ) : (
              <Section title="Account Restriction History">
                {detail.data.history.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-zinc-500">No restriction history recorded for this account.</p>
                ) : (
                  <ul className="divide-y divide-socialx-border">
                    {detail.data.history.map((h) => (
                      <li key={h.id} className="space-y-1.5 px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone={h.actionType === "unblock" || h.actionType === "expired" ? "success" : "danger"}>
                              {h.actionType.replace(/_/g, " ")}
                            </Badge>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {h.previousStatus} → {h.newStatus}
                            </span>
                            <Badge tone={h.status === "active" ? "danger" : "neutral"}>{h.status}</Badge>
                          </div>
                          <span className="text-[11px] text-zinc-500">{formatDate(h.createdAt)}</span>
                        </div>
                        <p className="text-zinc-200">{h.reason}</p>
                        {h.internalNote ? (
                          <p className="text-[11px] italic text-zinc-500">Internal note: {h.internalNote}</p>
                        ) : null}
                        <p className="text-[11px] text-zinc-500">
                          Admin: {h.adminEmail ?? h.adminId} ({h.adminRole ?? "admin"})
                          {h.durationHours ? ` · Duration: ${h.durationHours}h` : h.isPermanent ? " · Permanent" : ""}
                          {h.expiresAt ? ` · Expires: ${formatDate(h.expiresAt)}` : ""}
                          {h.sessionsInvalidated > 0 ? ` · ${h.sessionsInvalidated} session(s) revoked` : ""}
                        </p>
                        {h.unblockedAt ? (
                          <p className="text-[11px] text-emerald-400">
                            Unblocked by {h.unblockedBy} at {formatDate(h.unblockedAt)} — {h.unblockReason}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}
          </div>
        ) : null}
      </SidePanel>

      {/* Block / Suspend / Ban / Restrict Modal */}
      <AccountEnforcementModal
        target={enforceTarget?.account ?? null}
        initialMode={enforceTarget?.mode ?? "block"}
        onClose={() => setEnforceTarget(null)}
        onSuccess={refreshAll}
      />

      {/* Unblock Modal */}
      <AccountUnblockModal
        target={unblockTarget}
        onClose={() => setUnblockTarget(null)}
        onSuccess={refreshAll}
      />
    </div>
  );
}

void Input;
