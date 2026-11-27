"use client";

import { Suspense, use, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { adminFetch, AdminApiError, formatBytes, formatDate, relativeTime, useResource } from "@/admin/api";
import { Badge, Button, Card, ErrorState, Input, PageHeader, Skeleton, StatCard, useToast } from "@/admin/ui";
import { Avatar, AvatarStack, IdChip, KeyValue, Section, StatusDot, Tabs } from "@/admin/components/ui-pro";
import {
  IconActivity, IconBan, IconChat, IconChevron, IconEye, IconGroup, IconLock,
  IconMessageFlag, IconRefresh, IconShield, IconThreads, IconUserCheck,
} from "@/admin/components/icons";
import {
  AccountEnforcementModal,
  AccountUnblockModal,
  type EnforcementMode,
} from "@/admin/components/account-actions-modal";
import { useSession } from "@/admin/components/session-context";
import { UserChatHistorySchema, type UserChatHistory } from "@/contracts/chat";
import { AccountDetailSchema, type AccountDetail } from "@/contracts/accounts";

function UserProfileInner({ id }: { id: string }) {
  const session = useSession();
  const toast = useToast();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "chat" ? "chat" : searchParams.get("tab") === "restrictions" ? "restrictions" : "overview";
  const [tab, setTab] = useState<"overview" | "chat" | "restrictions">(initialTab);
  const canReadFull = session.permissions.includes("chat:messages:read");
  const canBlock = session.permissions.includes("accounts:block");
  const canBan = session.permissions.includes("accounts:ban");
  const canUnblock = session.permissions.includes("accounts:unblock");
  const canRestrictFeatures = session.permissions.includes("accounts:restrict_features");

  // Audited user message history
  const [reason, setReason] = useState("User chat history review");
  const [includeMessages, setIncludeMessages] = useState(false);
  const [appliedReason, setAppliedReason] = useState("");
  const [enforceMode, setEnforceMode] = useState<EnforcementMode | null>(null);
  const [unblockOpen, setUnblockOpen] = useState(false);

  const resource = useResource<UserChatHistory>({
    path: `/admin-api/socialx/chat/users/${id}/history`,
    query: includeMessages && appliedReason ? { includeMessages: "true", reason: appliedReason } : undefined,
    schema: UserChatHistorySchema,
  });

  const accountDetail = useResource<AccountDetail>({
    path: `/admin-api/socialx/accounts/${id}`,
    schema: AccountDetailSchema,
  });

  const data = resource.data;
  const user = data?.user;
  const acct = accountDetail.data?.account;

  function refreshAll() {
    void resource.refresh();
    void accountDetail.refresh();
  }

  function loadUserMessages() {
    const trimmed = reason.trim();
    if (trimmed.length < 8) {
      toast.push({ tone: "error", title: "Reason required", description: "Enter at least 8 characters before loading message history." });
      return;
    }
    setAppliedReason(trimmed);
    setIncludeMessages(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-xs text-zinc-500 transition hover:text-white">
          <span className="rotate-180"><IconChevron size={12} /></span> Back to users
        </Link>
        <Button size="sm" variant="subtle" onClick={refreshAll} disabled={resource.refreshing}>
          <IconRefresh size={13} /> {resource.refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

      {resource.loading && !data ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : user && data ? (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <Avatar name={user.displayName} src={user.avatarUrl} size={56} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold text-white">{user.displayName}</h1>
                    {user.verified ? <Badge tone="info">verified · {user.verifiedTier ?? "blue"}</Badge> : null}
                    <Badge tone={user.status === "active" ? "success" : "danger"}>{user.status}</Badge>
                    <Badge tone={user.chatStatus === "active" ? "success" : "warning"}>chat {user.chatStatus}</Badge>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span>@{user.username}</span>
                    <span>·</span>
                    <span>{user.email}</span>
                    <span>·</span>
                    <IdChip value={user.id} label="user id" />
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canBlock && user.status !== "deleted" ? (
                  <Button size="sm" variant="primary" onClick={() => setEnforceMode("block")}>
                    <IconBan size={13} /> Block Account
                  </Button>
                ) : null}
                {canBlock && user.status !== "deleted" ? (
                  <Button size="sm" variant="subtle" onClick={() => setEnforceMode("suspend")}>
                    Temp Suspend
                  </Button>
                ) : null}
                {canRestrictFeatures && user.status !== "deleted" ? (
                  <Button size="sm" variant="subtle" onClick={() => setEnforceMode("features")}>
                    Restrict Features
                  </Button>
                ) : null}
                {canBan && user.status !== "deleted" ? (
                  <Button size="sm" variant="danger" onClick={() => setEnforceMode("ban")}>
                    Permanent Ban
                  </Button>
                ) : null}
                {canUnblock &&
                  (user.status !== "active" || (acct?.restrictedFeatures.length ?? 0) > 0) &&
                  user.status !== "deleted" ? (
                  <Button size="sm" variant="default" onClick={() => setUnblockOpen(true)}>
                    <IconUserCheck size={13} /> Unblock Account
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="mt-4 border-t border-socialx-border pt-4">
              <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: "overview", label: "Profile Overview" },
                  { value: "restrictions", label: "Account Control & Restrictions", count: accountDetail.data?.history.length },
                  { value: "chat", label: "Chat History", count: data.totals.conversations },
                ]}
              />
            </div>
          </Card>

          {tab === "restrictions" ? (
            <div className="space-y-5">
              {acct?.restrictionMessage ? (
                <div className="border border-socialx-red/40 bg-socialx-red/10 p-4 text-xs">
                  <p className="font-semibold uppercase tracking-wider text-socialx-red">Active SocialX User Notice</p>
                  <p className="mt-1 text-zinc-200">{acct.restrictionMessage}</p>
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Account Status" value={acct?.status ?? user.status} tone={(acct?.status ?? user.status) === "active" ? "success" : "danger"} />
                <StatCard label="Active Sessions" value={acct?.activeSessionsCount ?? 0} hint={`Session v${acct?.sessionVersion ?? 1}`} />
                <StatCard label="Restricted Features" value={acct?.restrictedFeatures.length ?? 0} tone={(acct?.restrictedFeatures.length ?? 0) > 0 ? "warning" : "default"} />
                <StatCard label="Mod-Removed Posts" value={accountDetail.data?.removedModerationPostsCount ?? 0} hint="Never auto-restored on unblock" />
              </div>
              <Section title="Account Block, Ban & Restriction History">
                {(accountDetail.data?.history ?? []).length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-zinc-500">No account restriction history recorded for @{user.username}.</p>
                ) : (
                  <ul className="divide-y divide-socialx-border">
                    {(accountDetail.data?.history ?? []).map((h) => (
                      <li key={h.id} className="space-y-1 px-5 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone={h.actionType === "unblock" || h.actionType === "expired" ? "success" : "danger"}>
                              {h.actionType.replace(/_/g, " ")}
                            </Badge>
                            <span className="font-mono text-[11px] text-zinc-500">{h.previousStatus} → {h.newStatus}</span>
                            <Badge tone={h.status === "active" ? "danger" : "neutral"}>{h.status}</Badge>
                          </div>
                          <span className="text-[11px] text-zinc-500">{formatDate(h.createdAt)}</span>
                        </div>
                        <p className="text-zinc-200">{h.reason}</p>
                        <p className="text-[11px] text-zinc-500">
                          Admin: {h.adminEmail ?? h.adminId}
                          {h.expiresAt ? ` · Expires ${formatDate(h.expiresAt)}` : h.isPermanent ? " · Permanent" : ""}
                          {h.sessionsInvalidated > 0 ? ` · ${h.sessionsInvalidated} session(s) invalidated` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </div>
          ) : tab === "overview" ? (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Followers" value={user.followersCount} hint={`${user.followingCount} following`} />
                <StatCard label="Posts" value={user.postsCount} hint={`Account type: ${user.accountType}`} />
                <StatCard label="Storage used" value={formatBytes(user.storageBytes)} />
                <StatCard label="Conversations" value={data.totals.conversations} hint={`${data.totals.messagesSent} sent · ${data.totals.messagesReceived} received`} icon={<IconChat size={16} />} />
              </div>

              <Card className="p-5">
                <KeyValue
                  items={[
                    { label: "User ID", value: <span className="font-mono text-xs">{user.id}</span> },
                    { label: "Email", value: user.email },
                    { label: "Country", value: user.country ?? "—" },
                    { label: "Bio", value: user.bio ?? "—" },
                    { label: "Account status", value: <StatusDot tone={user.status === "active" ? "success" : "danger"} label={user.status} /> },
                    { label: "Chat enabled", value: user.chatEnabled ? "Yes" : "No" },
                    { label: "Last active", value: formatDate(user.lastActiveAt) },
                    { label: "Last message", value: formatDate(user.lastMessageAt) },
                    { label: "Joined", value: formatDate(user.createdAt) },
                  ]}
                />
              </Card>

              <div className="flex justify-end">
                <Button variant="primary" size="sm" onClick={() => setTab("chat")}>
                  <IconChat size={14} /> Open Chat History Tab
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Chat Totals */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Total conversations" value={data.totals.conversations} hint={`${data.totals.individualConversations} individual · ${data.totals.groups} groups`} icon={<IconThreads size={16} />} />
                <StatCard label="Messages sent" value={data.totals.messagesSent} hint={`${data.totals.messagesReceived} received in threads`} icon={<IconChat size={16} />} />
                <StatCard label="Message reports" value={data.totals.reportsAgainst} tone={data.totals.reportsAgainst > 0 ? "warning" : "default"} hint={`${data.totals.reportsFiled} filed by user`} icon={<IconMessageFlag size={16} />} />
                <StatCard label="Active restrictions" value={data.totals.activeRestrictions} tone={data.totals.activeRestrictions > 0 ? "danger" : "default"} hint={`Chat status: ${user.chatStatus}`} icon={<IconLock size={16} />} />
              </div>

              {/* All Conversations Involving This User */}
              <Section title={`Conversations (${data.conversations.length})`} description="Every individual, group, and archived conversation involving this user">
                {data.conversations.length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-zinc-500">This user has no conversations.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                          <th className="px-4 py-2.5 font-medium">Conversation</th>
                          <th className="px-4 py-2.5 font-medium">Participants</th>
                          <th className="px-4 py-2.5 font-medium">Messages</th>
                          <th className="px-4 py-2.5 font-medium">Reports</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium">Last activity</th>
                          <th className="px-4 py-2.5 text-right font-medium">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-socialx-border">
                        {data.conversations.map((conv) => (
                          <tr key={conv.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={conv.name ?? conv.participants[0]?.displayName ?? "Chat"} src={conv.avatarUrl} size={30} square={conv.type === "group"} />
                                <div>
                                  <p className="text-xs font-medium text-white">
                                    {conv.type === "group"
                                      ? conv.name ?? "Unnamed group"
                                      : conv.participants.map((p) => `@${p.username}`).join(" ↔ ")}
                                  </p>
                                  <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                                    <IdChip value={conv.id} label="conversation id" />
                                    <span>{conv.type}</span>
                                    {conv.encrypted ? <Badge tone="success">E2EE</Badge> : null}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <AvatarStack people={conv.participants} max={3} />
                                <span className="text-xs text-zinc-400">{conv.memberCount}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs tabular-nums text-zinc-300">{conv.messageCount}</td>
                            <td className="px-4 py-3">{conv.reportCount > 0 ? <Badge tone="warning">{conv.reportCount}</Badge> : <span className="text-xs text-zinc-600">0</span>}</td>
                            <td className="px-4 py-3"><Badge tone={conv.status === "active" ? "success" : conv.status === "archived" ? "info" : "danger"}>{conv.status}</Badge></td>
                            <td className="px-4 py-3 text-xs text-zinc-500">{relativeTime(conv.lastActivityAt)}</td>
                            <td className="px-4 py-3 text-right">
                              <Link
                                href={`/admin/chat/all?conversation=${conv.id}`}
                                className="whitespace-nowrap rounded-lg bg-socialx-red/15 px-2.5 py-1.5 text-xs font-medium text-socialx-red hover:bg-socialx-red/25"
                              >
                                Open conversation
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>

              {/* Group Memberships */}
              <Section title={`Group Memberships (${data.groups.length})`}>
                {data.groups.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-zinc-500">This user is not in any group chats.</p>
                ) : (
                  <ul className="divide-y divide-socialx-border">
                    {data.groups.map((g) => (
                      <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={g.name ?? "Group"} src={g.avatarUrl} size={32} square />
                          <div>
                            <p className="text-xs font-medium text-white">{g.name ?? "Unnamed group"}</p>
                            <p className="mt-0.5 text-[11px] text-zinc-500">
                              Role: <span className="text-zinc-300">{g.role}</span> · Joined {formatDate(g.joinedAt)}
                              {g.leftAt ? ` · Left ${formatDate(g.leftAt)}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-500">{g.memberCount} members · {g.messageCount} msgs</span>
                          <Link
                            href={`/admin/chat/conversations/${g.id}`}
                            className="rounded-lg border border-socialx-border px-2.5 py-1 text-xs text-zinc-300 hover:border-socialx-red hover:text-white"
                          >
                            <span className="inline-flex items-center gap-1"><IconGroup size={11} /> View group</span>
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {/* Available Message History (Super Admin Audited) */}
              <Section
                title="Available Message History"
                hint="Super Admin audited access. End-to-end encrypted conversations are excluded."
                actions={
                  data.accessId ? <Badge tone="success">Audited · {data.accessId.slice(0, 6)}</Badge> : null
                }
              >
                {!canReadFull ? (
                  <p className="px-5 py-8 text-center text-xs text-zinc-500">
                    Viewing user message text requires Super Admin permission (`chat:messages:read`).
                  </p>
                ) : !includeMessages ? (
                  <div className="space-y-3 p-5">
                    <div className="flex items-start gap-2 rounded-lg border border-socialx-red/30 bg-socialx-red/[0.05] px-3.5 py-2.5 text-xs text-red-100">
                      <IconShield size={14} className="mt-0.5 shrink-0 text-socialx-red" />
                      <span>
                        Loading recent messages across @{user.username}&apos;s non-encrypted conversations records your Admin ID, reason, and timestamp in the SocialX audit log.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-[240px] flex-1">
                        <Input value={reason} onChange={setReason} placeholder="Access reason (min 8 chars)…" />
                      </div>
                      <Button variant="primary" size="sm" onClick={loadUserMessages}>
                        <IconEye size={13} /> Load Available Messages
                      </Button>
                    </div>
                  </div>
                ) : (data.recentMessages ?? []).length === 0 ? (
                  <p className="px-5 py-8 text-center text-xs text-zinc-500">No non-encrypted messages available for this user.</p>
                ) : (
                  <ul className="max-h-96 divide-y divide-socialx-border overflow-y-auto">
                    {(data.recentMessages ?? []).map((hit) => {
                      const isSent = hit.message.sender.id === user.id;
                      return (
                        <li key={hit.message.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 hover:bg-white/[0.02]">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <Badge tone={isSent ? "info" : "neutral"}>{isSent ? "sent" : "received"}</Badge>
                              <span className="font-medium text-white">@{hit.message.sender.username}</span>
                              <span className="text-zinc-600">in</span>
                              <span className="text-zinc-400">
                                {hit.conversation.type === "group" ? hit.conversation.name ?? "Group" : hit.conversation.participants.map((p) => `@${p.username}`).join(" ↔ ")}
                              </span>
                              <span className="text-zinc-600">{formatDate(hit.message.createdAt)}</span>
                            </div>
                            <p className="mt-1 break-words text-xs text-zinc-200">{hit.message.body}</p>
                          </div>
                          <Link
                            href={`/admin/chat/all?conversation=${hit.conversation.id}&message=${hit.message.id}`}
                            className="shrink-0 rounded-lg border border-socialx-border px-2.5 py-1 text-[11px] text-zinc-300 hover:border-socialx-red hover:text-white"
                          >
                            Jump to message →
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>

              {/* Reports, Restrictions & Recent Activity */}
              <div className="grid gap-4 lg:grid-cols-3">
                <Section title={`Related Reports (${data.reports.length})`}>
                  {data.reports.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-zinc-600">No chat reports involving this user.</p>
                  ) : (
                    <ul className="max-h-64 divide-y divide-socialx-border overflow-y-auto">
                      {data.reports.map((rep) => (
                        <li key={rep.id} className="px-4 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs text-zinc-200">{rep.reason}</span>
                            <Badge tone={rep.status === "resolved" ? "success" : "warning"}>{rep.status.replace("_", " ")}</Badge>
                          </div>
                          <p className="mt-0.5 text-[10px] text-zinc-600">{rep.category.replace(/_/g, " ")} · {relativeTime(rep.createdAt)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section title={`Chat Restrictions (${data.restrictions.length})`}>
                  {data.restrictions.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-zinc-600">No chat restrictions recorded.</p>
                  ) : (
                    <ul className="max-h-64 divide-y divide-socialx-border overflow-y-auto">
                      {data.restrictions.map((r) => (
                        <li key={r.id} className="px-4 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone={r.status === "active" ? "danger" : "neutral"}>{r.kind}</Badge>
                            <span className="text-[10px] text-zinc-600">{r.status} · {relativeTime(r.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-300">{r.reason}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section title={`Recent Messaging Activity (${data.recentActivity.length})`}>
                  {data.recentActivity.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-zinc-600">No recent chat activity.</p>
                  ) : (
                    <ul className="max-h-64 divide-y divide-socialx-border overflow-y-auto">
                      {data.recentActivity.map((ev) => (
                        <li key={ev.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-300">
                            <IconActivity size={11} className="text-zinc-600" /> {ev.event}
                          </span>
                          <span className="shrink-0 text-[10px] text-zinc-600">{relativeTime(ev.createdAt)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>
              </div>
            </div>
          )}
        </>
      ) : null}

      {user ? (
        <>
          <AccountEnforcementModal
            target={enforceMode ? {
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              avatarUrl: user.avatarUrl,
              status: acct?.status ?? user.status,
              restrictedFeatures: acct?.restrictedFeatures,
              activeRestriction: acct?.activeRestriction,
            } : null}
            initialMode={enforceMode ?? "block"}
            onClose={() => setEnforceMode(null)}
            onSuccess={refreshAll}
          />
          <AccountUnblockModal
            target={unblockOpen ? {
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              avatarUrl: user.avatarUrl,
              status: acct?.status ?? user.status,
              suspensionReason: acct?.suspensionReason,
              suspendedUntil: acct?.suspendedUntil,
              restrictedFeatures: acct?.restrictedFeatures,
              activeRestriction: acct?.activeRestriction,
            } : null}
            onClose={() => setUnblockOpen(false)}
            onSuccess={refreshAll}
          />
        </>
      ) : null}
    </div>
  );
}

export default function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <UserProfileInner id={id} />
    </Suspense>
  );
}

void adminFetch;
void AdminApiError;void PageHeader;
