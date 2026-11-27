"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import { Badge, Button, Card, ErrorState, Input, PageHeader, Select, Skeleton, useToast } from "@/admin/ui";
import { Avatar, AvatarStack, IdChip, Tabs } from "@/admin/components/ui-pro";
import { ConversationViewer } from "@/admin/components/conversation-viewer";
import {
  IconGroup, IconLock, IconMessageFlag, IconRefresh, IconSearch, IconShield, IconThreads,
} from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import {
  chatConversationsPage,
  MessageSearchResponseSchema,
  type ChatConversation,
  type MessageSearchResponse,
} from "@/contracts/chat";

function AllConversationsInner() {
  const session = useSession();
  const toast = useToast();
  const searchParams = useSearchParams();
  const canReadFull = session.permissions.includes("chat:messages:read");

  // Left sidebar mode: browse conversations OR search across all message texts
  const [mode, setMode] = useState<"conversations" | "messages">("conversations");

  // Shared conversation/message filters
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [usernameFilter, setUsernameFilter] = useState("");
  const [userIdFilter, setUserIdFilter] = useState("");
  const [convIdFilter, setConvIdFilter] = useState("");
  const [msgIdFilter, setMsgIdFilter] = useState("");
  const [groupNameFilter, setGroupNameFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [convPage, setConvPage] = useState(1);

  // Selected conversation & optional focused message
  const [selectedConvId, setSelectedConvId] = useState<string | null>(searchParams.get("conversation"));
  const [focusMessageId, setFocusMessageId] = useState<string | null>(searchParams.get("message"));
  const [sharedReason, setSharedReason] = useState("Trust & Safety investigation");

  // Message search state
  const [msgPage, setMsgPage] = useState(1);
  const [msgSearchResult, setMsgSearchResult] = useState<MessageSearchResponse | null>(null);
  const [msgSearchLoading, setMsgSearchLoading] = useState(false);
  const [msgSearchError, setMsgSearchError] = useState<AdminApiError | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
      setConvPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const conversations = useResource<{ data: ChatConversation[] }>({
    path: "/admin-api/socialx/chat/conversations",
    query: {
      page: convPage,
      pageSize: 18,
      q: debouncedQ || undefined,
      type: typeFilter === "all" ? undefined : typeFilter,
      status: statusFilter === "all" ? undefined : statusFilter,
      username: usernameFilter.trim() || undefined,
      userId: userIdFilter.trim() || undefined,
      groupName: groupNameFilter.trim() || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
      sort: "activity",
    },
    schema: chatConversationsPage,
    enabled: mode === "conversations",
  });

  const convList = useMemo(() => conversations.data?.data ?? [], [conversations.data]);
  const activeConvId = selectedConvId ?? convList[0]?.id ?? null;

  const runMessageSearch = useCallback(
    async (pageNum = 1) => {
      if (!canReadFull) return;
      const reason = sharedReason.trim();
      if (reason.length < 8) {
        toast.push({ tone: "error", title: "Access reason required", description: "Enter at least 8 characters before searching message text." });
        return;
      }
      setMsgSearchLoading(true);
      setMsgSearchError(null);
      try {
        const sp = new URLSearchParams({ page: String(pageNum), pageSize: "20", reason });
        if (q.trim()) sp.set("q", q.trim());
        if (usernameFilter.trim()) sp.set("username", usernameFilter.trim());
        if (userIdFilter.trim()) sp.set("userId", userIdFilter.trim());
        if (convIdFilter.trim()) sp.set("conversationId", convIdFilter.trim());
        if (msgIdFilter.trim()) sp.set("messageId", msgIdFilter.trim());
        if (groupNameFilter.trim()) sp.set("groupName", groupNameFilter.trim());
        if (typeFilter !== "all") sp.set("type", typeFilter);
        if (statusFilter !== "all") sp.set("status", statusFilter);
        if (fromDate) sp.set("from", fromDate);
        if (toDate) sp.set("to", toDate);
        const raw = await adminFetch<MessageSearchResponse>(`/admin-api/socialx/chat/messages/search?${sp.toString()}`);
        const parsed = MessageSearchResponseSchema.safeParse(raw);
        if (!parsed.success) throw new AdminApiError(502, "invalid_response", "Invalid search response from SocialX");
        setMsgSearchResult(parsed.data as MessageSearchResponse);
        setMsgPage(pageNum);
      } catch (err) {
        setMsgSearchError(err instanceof AdminApiError ? err : new AdminApiError(500, "unknown", "Message search failed"));
      } finally {
        setMsgSearchLoading(false);
      }
    },
    [canReadFull, sharedReason, q, usernameFilter, userIdFilter, convIdFilter, msgIdFilter, groupNameFilter, typeFilter, statusFilter, fromDate, toDate, toast],
  );

  function clearFilters() {
    setQ("");
    setDebouncedQ("");
    setTypeFilter("all");
    setStatusFilter("all");
    setUsernameFilter("");
    setUserIdFilter("");
    setConvIdFilter("");
    setMsgIdFilter("");
    setGroupNameFilter("");
    setFromDate("");
    setToDate("");
    setConvPage(1);
    setMsgPage(1);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="All Conversations"
        description="Complete conversation browser and Super Admin message viewer across individual, group, and archived chats."
        actions={
          <>
            <Badge tone={canReadFull ? "danger" : "neutral"}>
              {canReadFull ? "Super Admin · full visibility" : "Metadata only"}
            </Badge>
            <Button size="sm" variant="subtle" onClick={() => (mode === "conversations" ? conversations.refresh() : void runMessageSearch(msgPage))}>
              <IconRefresh size={13} /> Refresh
            </Button>
          </>
        }
      />

      {/* Transparency disclosure strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-socialx-border bg-socialx-panel px-4 py-2.5 text-[11px] text-zinc-400">
        <span className="flex items-center gap-2">
          <span className="text-socialx-red"><IconShield size={14} /></span>
          Disclosed under SocialX Privacy Policy · Every message-content read and search is logged with Admin ID, range, reason &amp; timestamp. End-to-end encrypted chats are never decrypted.
        </span>
      </div>

      {/* Main 3-Pane Responsive Workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* ================= LEFT SIDEBAR: CONVERSATIONS + ADVANCED SEARCH ================= */}
        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-socialx-border bg-socialx-panel lg:col-span-4">
          <div className="space-y-3 border-b border-socialx-border bg-socialx-surface p-3.5">
            <Tabs
              value={mode}
              onChange={(next) => setMode(next)}
              tabs={[
                { value: "conversations", label: "Conversations", count: conversations.pagination?.total },
                { value: "messages", label: "Search Messages" },
              ]}
            />

            {/* Primary Search Input */}
            <div className="flex items-center gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-lg border border-socialx-border bg-black px-2.5 py-1.5 focus-within:border-socialx-red">
                <span className="text-zinc-600"><IconSearch size={13} /></span>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && mode === "messages") void runMessageSearch(1);
                  }}
                  placeholder={mode === "messages" ? "Search message text, ID, @user, group…" : "Search @user, user ID, conv ID, group…"}
                  className="w-full bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none"
                />
              </div>
              <Button size="sm" variant={showAdvanced ? "primary" : "subtle"} onClick={() => setShowAdvanced((s) => !s)}>
                Filters
              </Button>
            </div>

            {/* Quick Type & Status Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: "All", type: "all", status: "all" },
                { label: "Individual", type: "individual", status: "all" },
                { label: "Groups", type: "group", status: "all" },
                { label: "Archived", type: "all", status: "archived" },
              ].map((pill) => {
                const active = typeFilter === pill.type && statusFilter === pill.status;
                return (
                  <button
                    key={pill.label}
                    onClick={() => {
                      setTypeFilter(pill.type);
                      setStatusFilter(pill.status);
                      setConvPage(1);
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      active ? "bg-socialx-red/15 text-white" : "bg-black/40 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Expandable Advanced Search Filters */}
            {showAdvanced ? (
              <div className="space-y-2 rounded-lg border border-socialx-border bg-black/50 p-3 animate-fade-in">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input value={usernameFilter} onChange={setUsernameFilter} placeholder="Username" className="py-1.5 text-xs" />
                  <Input value={userIdFilter} onChange={setUserIdFilter} placeholder="User ID" className="py-1.5 text-xs" />
                  <Input value={groupNameFilter} onChange={setGroupNameFilter} placeholder="Group name" className="py-1.5 text-xs" />
                  <Select
                    value={statusFilter}
                    onChange={(v) => { setStatusFilter(v); setConvPage(1); }}
                    className="py-1.5 text-xs"
                    options={[
                      { value: "all", label: "Any status" },
                      { value: "active", label: "Active" },
                      { value: "archived", label: "Archived" },
                      { value: "disabled", label: "Disabled" },
                    ]}
                  />
                  {mode === "messages" ? (
                    <>
                      <Input value={convIdFilter} onChange={setConvIdFilter} placeholder="Conversation ID" className="py-1.5 text-xs" />
                      <Input value={msgIdFilter} onChange={setMsgIdFilter} placeholder="Message ID" className="py-1.5 text-xs" />
                    </>
                  ) : null}
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => { setFromDate(e.target.value); setConvPage(1); }}
                    title="From date"
                    className="rounded-lg border border-socialx-border bg-black px-2 py-1.5 text-xs text-zinc-300"
                  />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => { setToDate(e.target.value); setConvPage(1); }}
                    title="To date"
                    className="rounded-lg border border-socialx-border bg-black px-2 py-1.5 text-xs text-zinc-300"
                  />
                </div>
                <div className="flex justify-end">
                  <Button size="sm" variant="ghost" onClick={clearFilters}>Reset filters</Button>
                </div>
              </div>
            ) : null}

            {/* Message Search Execution Bar */}
            {mode === "messages" ? (
              <div className="space-y-2 rounded-lg border border-socialx-border bg-black/50 p-2.5">
                {!canReadFull ? (
                  <p className="text-[11px] text-zinc-500">Message text search requires Super Admin permission (`chat:messages:read`).</p>
                ) : (
                  <>
                    <Input
                      value={sharedReason}
                      onChange={setSharedReason}
                      placeholder="Logged search reason (min 8 chars)…"
                      className="py-1.5 text-xs"
                    />
                    <Button variant="primary" size="sm" className="w-full" disabled={msgSearchLoading || sharedReason.trim().length < 8} onClick={() => void runMessageSearch(1)}>
                      <IconSearch size={13} /> {msgSearchLoading ? "Searching SocialX…" : "Run Audited Message Search"}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </div>

          {/* Sidebar List Body */}
          {mode === "conversations" ? (
            <>
              <div className="max-h-[640px] flex-1 divide-y divide-socialx-border overflow-y-auto">
                {conversations.error ? <ErrorState error={conversations.error} onRetry={() => conversations.refresh()} /> : null}
                {conversations.loading ? (
                  <div className="space-y-2 p-3">
                    {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
                  </div>
                ) : convList.length === 0 ? (
                  <p className="px-4 py-12 text-center text-xs text-zinc-500">No conversations matched your filters.</p>
                ) : (
                  convList.map((conv) => {
                    const active = activeConvId === conv.id;
                    const label =
                      conv.type === "group"
                        ? conv.name ?? "Unnamed group"
                        : conv.participants.map((p) => `@${p.username}`).join(" · ") || "Individual chat";
                    return (
                      <button
                        key={conv.id}
                        onClick={() => {
                          setSelectedConvId(conv.id);
                          setFocusMessageId(null);
                        }}
                        className={`block w-full px-3.5 py-3 text-left transition ${
                          active
                            ? "bg-socialx-red/10 shadow-[inset_2px_0_0_0_var(--color-socialx-red)]"
                            : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {conv.type === "group" ? (
                            <Avatar name={conv.name ?? "Group"} src={conv.avatarUrl} size={34} square />
                          ) : (
                            <AvatarStack people={conv.participants} max={2} />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-white">{label}</p>
                              <span className="shrink-0 text-[10px] text-zinc-600">{relativeTime(conv.lastActivityAt)}</span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                              {conv.participants.map((p) => `${p.username} (${p.id.slice(0, 6)})`).join(", ")}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span className="inline-flex items-center gap-1 text-zinc-400">
                                {conv.type === "group" ? <IconGroup size={10} /> : <IconThreads size={10} />}
                                {conv.type}
                              </span>
                              <span className="text-zinc-600">·</span>
                              <span className="tabular-nums text-zinc-400">{conv.messageCount} msgs</span>
                              <span className="text-zinc-600">·</span>
                              <span className="font-mono text-zinc-600">{conv.id.slice(0, 8)}</span>
                              {conv.status !== "active" ? <Badge tone={conv.status === "archived" ? "info" : "danger"}>{conv.status}</Badge> : null}
                              {conv.encrypted ? <Badge tone="success"><IconLock size={9} /></Badge> : null}
                              {conv.reportCount > 0 ? <Badge tone="warning"><IconMessageFlag size={9} /> {conv.reportCount}</Badge> : null}
                            </div>
                            <p className="mt-1 text-[10px] text-zinc-600">Created {formatDate(conv.createdAt)}</p>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {conversations.pagination ? (
                <div className="flex items-center justify-between border-t border-socialx-border bg-socialx-surface px-3.5 py-2.5 text-[11px] text-zinc-500">
                  <span>
                    {conversations.pagination.total} chats · p.{conversations.pagination.page}/{Math.max(1, conversations.pagination.totalPages)}
                  </span>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="subtle" disabled={!conversations.pagination.hasPrevious} onClick={() => setConvPage((p) => p - 1)}>Prev</Button>
                    <Button size="sm" variant="subtle" disabled={!conversations.pagination.hasNext} onClick={() => setConvPage((p) => p + 1)}>Next</Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="max-h-[600px] flex-1 divide-y divide-socialx-border overflow-y-auto">
                {msgSearchError ? <ErrorState error={msgSearchError} onRetry={() => void runMessageSearch(msgPage)} /> : null}
                {msgSearchResult && msgSearchResult.encryptedExcludedCount > 0 ? (
                  <div className="bg-black/40 px-3.5 py-2 text-[10px] text-zinc-500">
                    {msgSearchResult.encryptedExcludedCount} end-to-end encrypted conversation(s) excluded from plaintext search.
                  </div>
                ) : null}
                {msgSearchLoading ? (
                  <div className="space-y-2 p-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
                ) : !msgSearchResult ? (
                  <p className="px-4 py-12 text-center text-xs text-zinc-500">
                    Enter text, username, ID, group name or date range above and run an audited message search.
                  </p>
                ) : msgSearchResult.data.length === 0 ? (
                  <p className="px-4 py-12 text-center text-xs text-zinc-500">No messages matched those criteria.</p>
                ) : (
                  msgSearchResult.data.map((hit) => {
                    const active = focusMessageId === hit.message.id;
                    const convLabel =
                      hit.conversation.type === "group"
                        ? hit.conversation.name ?? "Group chat"
                        : hit.conversation.participants.map((p) => `@${p.username}`).join(" · ");
                    return (
                      <button
                        key={hit.message.id}
                        onClick={() => {
                          setSelectedConvId(hit.conversation.id);
                          setFocusMessageId(hit.message.id);
                        }}
                        className={`block w-full px-3.5 py-3 text-left transition ${
                          active ? "bg-socialx-red/10 shadow-[inset_2px_0_0_0_var(--color-socialx-red)]" : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-white">@{hit.message.sender.username}</span>
                          <span className="text-[10px] text-zinc-600">{relativeTime(hit.message.createdAt)}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-300">{hit.message.body}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                          <span className="truncate max-w-[160px]">{convLabel}</span>
                          <IdChip value={hit.message.id} label="message id" />
                          {hit.message.attachment ? <Badge tone="info">{hit.message.kind}</Badge> : null}
                          {hit.message.status === "deleted" || hit.message.status === "removed" ? (
                            <Badge tone="danger">{hit.message.status}</Badge>
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {msgSearchResult ? (
                <div className="flex items-center justify-between border-t border-socialx-border bg-socialx-surface px-3.5 py-2.5 text-[11px] text-zinc-500">
                  <span>
                    {msgSearchResult.pagination.total} matches · p.{msgSearchResult.pagination.page}/{Math.max(1, msgSearchResult.pagination.totalPages)}
                  </span>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="subtle" disabled={!msgSearchResult.pagination.hasPrevious || msgSearchLoading} onClick={() => void runMessageSearch(msgPage - 1)}>Prev</Button>
                    <Button size="sm" variant="subtle" disabled={!msgSearchResult.pagination.hasNext || msgSearchLoading} onClick={() => void runMessageSearch(msgPage + 1)}>Next</Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* ================= CENTER + RIGHT: COMPLETE VIEWER ================= */}
        <div className="min-w-0 lg:col-span-8">
          {activeConvId ? (
            <ConversationViewer
              key={`${activeConvId}:${focusMessageId ?? ""}`}
              conversationId={activeConvId}
              focusMessageId={focusMessageId}
              initialReason={sharedReason}
              onReasonChange={setSharedReason}
              compact
            />
          ) : (
            <Card className="grid min-h-[480px] place-items-center p-10 text-center">
              <div>
                <p className="text-sm font-medium text-zinc-300">Select a conversation</p>
                <p className="mt-1 text-xs text-zinc-500">Choose any individual, group, or archived conversation from the sidebar to inspect its details and available message history.</p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AllConversationsPage() {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-96 w-full" /></div>}>
      <AllConversationsInner />
    </Suspense>
  );
}
