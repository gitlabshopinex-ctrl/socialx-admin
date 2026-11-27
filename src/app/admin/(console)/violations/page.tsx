"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatDate, relativeTime, useResource } from "@/admin/api";
import {
  Badge, Button, Card, EmptyState, ErrorState, PageHeader, PaginationControls,
  Skeleton, StatCard, TableSkeleton, useToast,
} from "@/admin/ui";
import { Avatar, IdChip, Tabs } from "@/admin/components/ui-pro";
import { AccountEnforcementModal, AccountUnblockModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import {
  IconAlert, IconBan, IconEye, IconHistory, IconLock, IconRefresh, IconSearch,
  IconShield, IconShieldAlert, IconUserCheck, IconUsers, IconFlag, IconActivity,
} from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import {
  violatingAccountsListSchema,
  VIOLATION_CATEGORIES,
  type ViolatingAccountsList,
} from "@/contracts/violations";

function statusBadge(status: string) {
  if (status === "active") return <Badge tone="success">active</Badge>;
  if (status === "blocked") return <Badge tone="danger">blocked</Badge>;
  if (status === "suspended") return <Badge tone="warning">suspended</Badge>;
  if (status === "banned") return <Badge tone="danger">banned</Badge>;
  return <Badge tone="neutral">{status}</Badge>;
}

function categoryLabel(key: string) {
  const c = VIOLATION_CATEGORIES.find((v) => v.key === key);
  return c ? c.label : key;
}

const CATEGORY_FILTERS = [
  { value: "all", label: "All Categories" },
  ...VIOLATION_CATEGORIES.map((c) => ({ value: c.key, label: c.label })),
];

const BAN_STATUS_FILTERS = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "blocked", label: "Blocked" },
  { value: "suspended", label: "Suspended" },
  { value: "banned", label: "Permanently Banned" },
  { value: "warning", label: "Warning Issued" },
];

export default function ViolationsPage() {
  const session = useSession();
  const toast = useToast();
  const canBan = session.permissions.includes("violations:ban") || session.permissions.includes("accounts:ban");
  const canWrite = session.permissions.includes("violations:write");
  const canUnblock = session.permissions.includes("violations:ban") || session.permissions.includes("accounts:unblock");

  const [q, setQ] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [category, setCategory] = useState("all");
  const [banStatus, setBanStatus] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [page, setPage] = useState(1);
  const [enforceTarget, setEnforceTarget] = useState<TargetAccountRef | null>(null);
  const [unblockTarget, setUnblockTarget] = useState<TargetAccountRef | null>(null);
  const [enforceMode, setEnforceMode] = useState<"block" | "suspend" | "ban" | "features">("block");

  useEffect(() => {
    const t = setTimeout(() => { setQ(searchInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const list = useResource<ViolatingAccountsList>({
    path: "/admin-api/socialx/violations/accounts",
    query: {
      page,
      pageSize: 20,
      q: q || undefined,
      category: category === "all" ? undefined : category,
      banStatus: banStatus === "all" ? undefined : banStatus,
      severity: severity === "all" ? undefined : severity,
    },
    schema: violatingAccountsListSchema,
  });

  const rows = list.data?.data ?? [];
  const summary = list.data?.summary;

  function refreshAll() {
    void list.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bad Activities & Policy Violations"
        description="SocialX অ্যাকাউন্ট যারা Community Guidelines ভঙ্গ করেছে — তাদের সম্পূর্ণ কার্যকলাপ, প্রমাণ, এবং ব্যবস্থা একসাথে।"
        actions={
          <>
            <Badge tone="danger">Verified Evidence Only</Badge>
            <Button size="sm" variant="subtle" onClick={refreshAll} disabled={list.refreshing}>
              <IconRefresh size={13} /> {list.refreshing ? "Syncing…" : "Refresh"}
            </Button>
          </>
        }
      />

      {/* KPI STRIP — violation focused */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Total Violators" value={summary?.totalViolators ?? 0} hint="Accounts with violations" loading={list.loading} icon={<IconShieldAlert size={15} />} />
        <StatCard label="অশ্লীল পোস্ট" value={summary?.obscene ?? 0} tone={(summary?.obscene ?? 0) > 0 ? "danger" : "default"} hint="Obscene posts flagged" loading={list.loading} icon={<IconEye size={15} />} />
        <StatCard label="হয়রানি / গালি" value={(summary?.harassment ?? 0)} tone={(summary?.harassment ?? 0) > 0 ? "warning" : "default"} hint='Abuse & harassment' loading={list.loading} icon={<IconFlag size={15} />} />
        <StatCard label="হুমকি / ব্ল্যাকমেইল" value={summary?.threatBlackmail ?? 0} tone={(summary?.threatBlackmail ?? 0) > 0 ? "danger" : "default"} hint="Threat & blackmail" loading={list.loading} icon={<IconAlert size={15} />} />
        <StatCard label="Active Bans" value={summary?.activeBans ?? 0} tone={(summary?.activeBans ?? 0) > 0 ? "danger" : "default"} hint={`${summary?.banned7d ?? 0} ×7d · ${summary?.banned10d ?? 0} ×10d · ${summary?.permanentlyBanned ?? 0} perm`} loading={list.loading} icon={<IconBan size={15} />} />
        <StatCard label="Warnings Issued" value={summary?.warned ?? 0} hint="History preserved" loading={list.loading} icon={<IconHistory size={15} />} />
      </div>

      <Card>
        {/* Search + Filters Header */}
        <div className="space-y-3 border-b border-socialx-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex min-w-[300px] flex-1 items-center gap-2 border border-socialx-border bg-black px-3 py-2 focus-within:border-socialx-red">
              <span className="text-zinc-600"><IconSearch size={14} /></span>
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by Username, User ID, Post ID, Comment ID, Report ID, Display Name, Email, Phone…"
                className="w-full bg-transparent text-sm text-white placeholder:text-zinc-600 focus:outline-none"
              />
              {searchInput ? <button onClick={() => setSearchInput("")} className="text-xs text-zinc-500 hover:text-white">Clear</button> : null}
            </div>
            {list.lastUpdated ? <span className="text-[11px] text-zinc-500">synced {new Date(list.lastUpdated).toLocaleTimeString()} · real evidence</span> : null}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Violation Category</p>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_FILTERS.slice(0, 8).map((f) => {
                  const active = category === f.value;
                  return (
                    <button key={f.value} onClick={() => { setCategory(f.value); setPage(1); }}
                      className={`border px-2.5 py-1 text-[11px] font-medium transition ${active ? "border-socialx-red bg-socialx-red text-white sx-on-accent" : "border-socialx-border bg-socialx-surface text-zinc-400 hover:text-white"}`}>
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Ban Status Filter</p>
              <div className="flex flex-wrap gap-1.5">
                {BAN_STATUS_FILTERS.map((f) => {
                  const active = banStatus === f.value;
                  return (
                    <button key={f.value} onClick={() => { setBanStatus(f.value); setPage(1); }}
                      className={`border px-2.5 py-1 text-[11px] font-medium transition ${active ? "border-socialx-red bg-socialx-red text-white sx-on-accent" : "border-socialx-border bg-socialx-surface text-zinc-400 hover:text-white"}`}>
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Also Filter By</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { value: "all", label: "Any Severity" },
                  { value: "critical", label: "Critical" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                ].map((f) => (
                  <button key={f.value} onClick={() => { setSeverity(f.value); setPage(1); }}
                    className={`border px-2.5 py-1 text-[11px] font-medium transition ${severity === f.value ? "border-socialx-red bg-socialx-red text-white sx-on-accent" : "border-socialx-border bg-socialx-surface text-zinc-400 hover:text-white"}`}>
                    {f.label}
                  </button>
                ))}
                <button onClick={() => { setCategory("all"); setBanStatus("all"); setSeverity("all"); setSearchInput(""); }} className="border border-socialx-border px-2.5 py-1 text-[11px] text-zinc-500 hover:text-white">Reset</button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-[11px] text-zinc-500">
            <span>Quick:</span>
            <button onClick={() => { setCategory("obscene_post"); setPage(1); }} className="hover:text-socialx-red">অশ্লীল পোস্ট</button>·
            <button onClick={() => { setCategory("banned_video"); setPage(1); }} className="hover:text-socialx-red">নিষিদ্ধ ভিডিও</button>·
            <button onClick={() => { setCategory("abuse"); setPage(1); }} className="hover:text-socialx-red">গালিগালাজ</button>·
            <button onClick={() => { setCategory("threat"); setPage(1); }} className="hover:text-socialx-red">হুমকি</button>·
            <button onClick={() => { setCategory("blackmail"); setPage(1); }} className="hover:text-socialx-red">ব্ল্যাকমেইল</button>·
            <button onClick={() => { setCategory("harassment"); setPage(1); }} className="hover:text-socialx-red">হয়রানি</button>·
            <button onClick={() => { setCategory("fraud"); setPage(1); }} className="hover:text-socialx-red">প্রতারণা</button>·
            <button onClick={() => { setCategory("fake_account"); setPage(1); }} className="hover:text-socialx-red">Fake Account</button>
          </div>
        </div>

        {list.error ? <ErrorState error={list.error} onRetry={() => list.refresh()} /> : null}

        {list.loading ? <TableSkeleton rows={6} cols={6} /> : rows.length === 0 && !list.error ? (
          <EmptyState title="No violating accounts found" message="No SocialX accounts matched your search or filter criteria." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1160px] text-left text-sm">
              <thead>
                <tr className="border-b border-socialx-border bg-socialx-surface text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">User ID</th>
                  <th className="px-4 py-3">Violation Category</th>
                  <th className="px-4 py-3">Total Violations</th>
                  <th className="px-4 py-3">Prev Warnings / Bans</th>
                  <th className="px-4 py-3">Current Status</th>
                  <th className="px-4 py-3">Last Activity</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-socialx-border">
                {rows.map((acc) => (
                  <tr key={acc.id} className="transition hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={acc.displayName} src={acc.avatarUrl} size={36} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{acc.displayName}</p>
                          <p className="truncate text-xs text-zinc-500">@{acc.username}</p>
                          <p className="text-[10px] text-zinc-600">{acc.createdAt ? `Joined ${formatDate(acc.createdAt)}` : ""}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><IdChip value={acc.id} label="user id" /></td>
                    <td className="px-4 py-3">
                      <Badge tone={acc.violationCategory === "obscene_post" || acc.violationCategory === "banned_video" ? "danger" : "warning"}>
                        {categoryLabel(acc.violationCategory)}
                      </Badge>
                      {acc.violationCount > 1 ? <p className="mt-1 text-[10px] text-zinc-500">+{acc.violationCount - 1} more categories</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-sm font-semibold ${acc.violationCount >= 3 ? "text-socialx-red" : acc.violationCount >= 2 ? "text-amber-400" : "text-white"}`}>{acc.violationCount}</span>
                      <span className="ml-1 text-xs text-zinc-500">violations</span>
                      {acc.violationCount >= 3 ? <span className="ml-1 inline-flex border border-amber-500/40 bg-amber-500/10 px-1 py-0.5 text-[10px] text-amber-400">Repeated</span> : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs text-zinc-300">{acc.warningCount} warning(s)</p>
                      <p className="text-[11px] text-zinc-500">{acc.banCount} prior ban(s)</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        {statusBadge(acc.status)}
                        {acc.currentBanUntil ? <span className="text-[10px] text-zinc-500">until {formatDate(acc.currentBanUntil)}</span> : acc.currentBanType ? <span className="text-[10px] text-amber-400">{acc.currentBanType}</span> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs text-zinc-300">{acc.lastViolationDate ? formatDate(acc.lastViolationDate) : "—"}</p>
                      <p className="text-[11px] text-zinc-500">{acc.lastViolationDate ? relativeTime(acc.lastViolationDate) : ""}</p>
                      {acc.lastViolationCategory ? <p className="text-[10px] text-zinc-600">{categoryLabel(acc.lastViolationCategory)}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-col gap-1.5">
                        <Link href={`/admin/violations/${acc.id}`} className="inline-flex items-center justify-center gap-1 border border-socialx-red bg-socialx-red px-3 py-1.5 text-xs font-semibold text-white sx-on-accent hover:bg-socialx-red-dark">
                          <IconEye size={12} /> View Evidence
                        </Link>
                        {acc.status !== "deleted" && canBan ? (
                          <button
                            onClick={() => setEnforceTarget({ id: acc.id, username: acc.username, displayName: acc.displayName, avatarUrl: acc.avatarUrl, status: acc.status } as any)}
                            className="border border-socialx-border px-3 py-1 text-[11px] text-zinc-400 hover:border-socialx-red hover:text-white"
                          >
                            Ban / Suspend
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationControls pagination={list.pagination} onPage={setPage} />
      </Card>

      <AccountEnforcementModal
        target={enforceTarget}
        initialMode="block"
        onClose={() => setEnforceTarget(null)}
        onSuccess={refreshAll}
      />
    </div>
  );
}
