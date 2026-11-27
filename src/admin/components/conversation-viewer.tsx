"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatBytes, formatDate, relativeTime, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, Skeleton, useToast } from "@/admin/ui";
import { Avatar, IdChip, KeyValue, Section, StatusDot, Tabs, Tooltip } from "@/admin/components/ui-pro";
import {
  IconAlert, IconCheck, IconClock, IconExternal, IconEye, IconGroup, IconInfo,
  IconLock, IconMedia, IconMessageFlag, IconRefresh, IconSearch, IconShield, IconThreads, IconTrash,
} from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import {
  ConversationDetailSchema,
  ConversationMessagesResponseSchema,
  type ChatMessageFull,
  type ConversationDetail,
  type ConversationMessagesResponse,
} from "@/contracts/chat";

const ACCESS_PRESETS = [
  "Trust & Safety investigation",
  "User support escalation review",
  "Legal / compliance audit",
  "Platform integrity & spam review",
];

const SENDER_ACCENTS = [
  "text-rose-300",
  "text-sky-300",
  "text-emerald-300",
  "text-amber-300",
  "text-violet-300",
  "text-cyan-300",
];

function senderColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return SENDER_ACCENTS[Math.abs(hash) % SENDER_ACCENTS.length];
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Today";
  const yesterday = new Date(now.getTime() - 86400000);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function shortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function DeliveryBadge({ message }: { message: ChatMessageFull }) {
  if (message.status === "failed") {
    return (
      <Tooltip label={message.deliveryError ?? "Delivery failed"}>
        <span className="inline-flex items-center gap-1 text-[10px] text-socialx-red">
          <IconAlert size={11} /> failed
        </span>
      </Tooltip>
    );
  }
  if (message.status === "pending") {
    return (
      <Tooltip label="Pending delivery">
        <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500">
          <IconClock size={11} /> pending
        </span>
      </Tooltip>
    );
  }
  if (message.readAt || message.readByCount > 0) {
    return (
      <Tooltip label={message.readAt ? `Read ${formatDate(message.readAt)} (${message.readByCount})` : `Read by ${message.readByCount}`}>
        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
          <IconCheck size={11} />
          <IconCheck size={11} className="-ml-1.5" />
          {message.readByCount > 1 ? <span className="ml-0.5 tabular-nums">{message.readByCount}</span> : null}
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip label="Delivered">
      <span className="inline-flex items-center text-[10px] text-zinc-500">
        <IconCheck size={11} />
      </span>
    </Tooltip>
  );
}

function AttachmentCard({ attachment, kind }: { attachment: NonNullable<ChatMessageFull["attachment"]>; kind: string }) {
  const isImage = kind === "image" || (attachment.mimeType ?? "").startsWith("image/");
  const isVideo = kind === "video" || (attachment.mimeType ?? "").startsWith("video/");
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-socialx-border bg-black/50">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-socialx-border ${
            isVideo ? "bg-socialx-red/15 text-socialx-red" : isImage ? "bg-sky-500/15 text-sky-300" : "bg-zinc-900 text-zinc-400"
          }`}
        >
          <IconMedia size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-zinc-200">{attachment.name ?? "Attachment"}</p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            {isVideo ? "Video" : isImage ? "Image" : "File"} · {attachment.mimeType ?? "application/octet-stream"}
            {attachment.sizeBytes ? ` · ${formatBytes(attachment.sizeBytes)}` : ""}
          </p>
        </div>
        <a
          href={attachment.url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-socialx-border px-2 py-1 text-[11px] text-zinc-300 transition hover:border-socialx-red hover:text-white"
        >
          Open <IconExternal size={11} />
        </a>
      </div>
    </div>
  );
}

export function ConversationViewer({
  conversationId,
  focusMessageId,
  initialReason = "",
  onReasonChange,
  compact = false,
}: {
  conversationId: string;
  focusMessageId?: string | null;
  initialReason?: string;
  onReasonChange?: (reason: string) => void;
  compact?: boolean;
}) {
  const session = useSession();
  const toast = useToast();
  const canReadFull = session.permissions.includes("chat:messages:read");
  const canModerate = session.permissions.includes("chat:moderate");

  // Metadata + participants + membership history + reports
  const detail = useResource<ConversationDetail>({
    path: `/admin-api/socialx/chat/conversations/${conversationId}`,
    schema: ConversationDetailSchema,
  });

  // Message timeline state (Super Admin audited access)
  const [reasonInput, setReasonInput] = useState(initialReason || ACCESS_PRESETS[0]);
  const [activeReason, setActiveReason] = useState<string | null>(initialReason.trim().length >= 8 ? initialReason.trim() : null);
  const [messagesData, setMessagesData] = useState<ConversationMessagesResponse | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<AdminApiError | null>(null);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"info" | "message">("info");
  const [selectedMessage, setSelectedMessage] = useState<ChatMessageFull | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(focusMessageId ?? null);

  // Moderation dialogs
  const [pendingRemove, setPendingRemove] = useState<ChatMessageFull | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ChatMessageFull | null>(null);
  const [modBusy, setModBusy] = useState(false);


  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMessages = useCallback(
    async (reason: string, pageNum: number, q: string, from: string, to: string) => {
      if (!canReadFull) return;
      if (detail.data?.conversation.encrypted) return;
      setMessagesLoading(true);
      setMessagesError(null);
      try {
        const sp = new URLSearchParams({
          reason,
          page: String(pageNum),
          pageSize: "50",
          order: "asc",
        });
        if (q) sp.set("q", q);
        if (from) sp.set("from", from);
        if (to) sp.set("to", to);
        const raw = await adminFetch<ConversationMessagesResponse>(
          `/admin-api/socialx/chat/conversations/${conversationId}/messages?${sp.toString()}`,
        );
        const parsed = ConversationMessagesResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new AdminApiError(502, "invalid_response", "SocialX returned an unexpected conversation messages payload");
        }
        setMessagesData(parsed.data as ConversationMessagesResponse);
        if (focusMessageId) {
          const hit = parsed.data.data.find((m) => m.id === focusMessageId);
          if (hit) {
            setSelectedMessage(hit);
            setInspectorTab("message");
            setHighlightedId(hit.id);
          }
        }
      } catch (err) {
        setMessagesError(err instanceof AdminApiError ? err : new AdminApiError(500, "unknown", "Could not load messages"));
      } finally {
        setMessagesLoading(false);
      }
    },
    [canReadFull, conversationId, detail.data?.conversation.encrypted, focusMessageId],
  );

  useEffect(() => {
    if (!activeReason || !canReadFull) return;
    if (detail.loading) return;
    if (detail.data?.conversation.encrypted) return;
    void Promise.resolve().then(() => loadMessages(activeReason, page, searchQuery, fromDate, toDate));
  }, [activeReason, canReadFull, detail.loading, detail.data?.conversation.encrypted, page, searchQuery, fromDate, toDate, loadMessages]);

  useEffect(() => {
    if (!highlightedId || !messagesData) return;
    const node = document.getElementById(`sx-msg-${highlightedId}`);
    if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedId, messagesData]);

  function unlockWithReason() {
    const trimmed = reasonInput.trim();
    if (trimmed.length < 8) {
      toast.push({ tone: "error", title: "Reason required", description: "Enter at least 8 characters explaining why you are accessing this conversation." });
      return;
    }
    setActiveReason(trimmed);
    onReasonChange?.(trimmed);
  }

  async function runRemove(values: Record<string, string>) {
    if (!pendingRemove) return;
    setModBusy(true);
    try {
      await adminFetch(`/admin-api/socialx/chat/messages/${pendingRemove.id}/remove`, {
        method: "POST",
        body: {
          reason: values.reason,
          ...(pendingRemove.reportId ? { reportId: pendingRemove.reportId } : { directModeration: true }),
        },
      });
      toast.push({ tone: "success", title: "Message removed", description: "Moderation record retained on SocialX." });
      setPendingRemove(null);
      if (activeReason) await loadMessages(activeReason, page, searchQuery, fromDate, toDate);
      void detail.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Removal rejected", description: err instanceof AdminApiError ? err.message : "Unknown error" });
    } finally {
      setModBusy(false);
    }
  }

  async function runRestore(values: Record<string, string>) {
    if (!pendingRestore) return;
    setModBusy(true);
    try {
      await adminFetch(`/admin-api/socialx/chat/messages/${pendingRestore.id}/restore`, {
        method: "POST",
        body: { reason: values.reason },
      });
      toast.push({ tone: "success", title: "Message restored", description: "SocialX restored the message." });
      setPendingRestore(null);
      if (activeReason) await loadMessages(activeReason, page, searchQuery, fromDate, toDate);
      void detail.refresh();
    } catch (err) {
      toast.push({ tone: "error", title: "Restore rejected", description: err instanceof AdminApiError ? err.message : "Unknown error" });
    } finally {
      setModBusy(false);
    }
  }

  const conversation = detail.data?.conversation;
  const messages = useMemo(() => messagesData?.data ?? [], [messagesData]);
  const primaryParticipantId = conversation?.participants[0]?.id;

  // Group chronological messages by calendar day for clean dividers
  const grouped = useMemo(() => {
    const out: { day: string; items: ChatMessageFull[] }[] = [];
    for (const msg of messages) {
      const label = dayLabel(msg.createdAt);
      const last = out[out.length - 1];
      if (!last || last.day !== label) out.push({ day: label, items: [msg] });
      else last.items.push(msg);
    }
    return out;
  }, [messages]);

  if (detail.loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (detail.error || !conversation) {
    return <ErrorState error={detail.error ?? { message: "Conversation could not be loaded" }} onRetry={() => detail.refresh()} />;
  }

  const title =
    conversation.type === "group"
      ? conversation.name ?? "Unnamed group"
      : conversation.participants.map((p) => `@${p.username}`).join(" ↔ ") || "Individual conversation";

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      {/* ======================= CENTER: MESSAGE TIMELINE ======================= */}
      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-socialx-border bg-socialx-panel xl:col-span-8">
        {/* Conversation Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-socialx-border bg-socialx-surface px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar
              name={conversation.name ?? conversation.participants[0]?.displayName ?? "Chat"}
              src={conversation.avatarUrl}
              size={38}
              square={conversation.type === "group"}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-white">{title}</h2>
                <Badge tone="neutral">
                  {conversation.type === "group" ? <span className="inline-flex items-center gap-1"><IconGroup size={11} /> group</span> : <span className="inline-flex items-center gap-1"><IconThreads size={11} /> individual</span>}
                </Badge>
                <Badge tone={conversation.status === "active" ? "success" : conversation.status === "archived" ? "info" : "danger"}>
                  {conversation.status}
                </Badge>
                {conversation.encrypted ? (
                  <Badge tone="success">
                    <span className="inline-flex items-center gap-1"><IconLock size={10} /> E2EE</span>
                  </Badge>
                ) : null}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                <IdChip value={conversation.id} label="conversation id" />
                <span>{conversation.memberCount} participants</span>
                <span>·</span>
                <span>{conversation.messageCount} messages</span>
                <span>·</span>
                <span>active {relativeTime(conversation.lastActivityAt)}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messagesData?.accessId ? (
              <Tooltip label="This read was logged in SocialX Private Content Access audit logs">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300">
                  <IconShield size={11} /> Audited · {messagesData.accessId.slice(0, 6)}
                </span>
              </Tooltip>
            ) : null}
            <Button
              size="sm"
              variant="subtle"
              onClick={() => {
                void detail.refresh();
                if (activeReason && !conversation.encrypted) void loadMessages(activeReason, page, searchQuery, fromDate, toDate);
              }}
            >
              <IconRefresh size={13} />
            </Button>
          </div>
        </header>

        {/* Privacy / Transparency & Access Gate */}
        {!canReadFull ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-xl border border-socialx-border bg-black/50 text-socialx-red">
              <IconLock size={20} />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-white">Super Admin permission required</h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500">
              Complete conversation message history requires the <span className="font-mono text-zinc-300">chat:messages:read</span>{" "}
              permission (Super Admin only). You can inspect participant metadata, group info, and report history in the side panel,
              or review individual reported messages in{" "}
              <Link href="/admin/chat/reports" className="text-socialx-red hover:underline">Reported Messages</Link>.
            </p>
          </div>
        ) : conversation.encrypted ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <IconLock size={20} />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-white">End-to-End Encrypted Conversation</h3>
            <p className="mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
              This conversation is protected by end-to-end encryption. Decryption keys exist exclusively on participant
              devices — SocialX does not hold plaintext copies and does not implement any encryption backdoor.
            </p>
            <p className="mt-2 max-w-lg text-[11px] leading-relaxed text-zinc-600">
              Technical limitation: Message bodies and attachments cannot be displayed here. Participant profiles,
              conversation metadata, report logs, and account safety controls remain available in the inspector panel.
            </p>
          </div>
        ) : !activeReason ? (
          <div className="space-y-4 p-6">
            <div className="flex items-start gap-2.5 rounded-lg border border-socialx-red/30 bg-socialx-red/[0.06] px-4 py-3 text-xs leading-relaxed text-red-100">
              <span className="mt-0.5 shrink-0 text-socialx-red"><IconShield size={15} /></span>
              <div>
                <p className="font-medium text-white">Transparently Disclosed Administrative Message Review</p>
                <p className="mt-1 text-zinc-300">
                  SocialX discloses authorized Super Admin message review in its Privacy Policy. Opening this conversation
                  writes an immutable audit record containing your Admin ID, conversation ID, accessed range, reason, and timestamp.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">Select or enter access reason</p>
              <div className="flex flex-wrap gap-1.5">
                {ACCESS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReasonInput(preset)}
                    className={`rounded-md border px-2.5 py-1 text-xs transition ${
                      reasonInput === preset
                        ? "border-socialx-red bg-socialx-red/15 text-white"
                        : "border-socialx-border bg-black/40 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <Input
                value={reasonInput}
                onChange={setReasonInput}
                placeholder="Enter investigation or operational review reason (min 8 chars)…"
              />
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-zinc-600">
                  Signed in as <span className="text-zinc-400">{session.email}</span> (Super Admin)
                </span>
                <Button variant="primary" size="sm" disabled={reasonInput.trim().length < 8} onClick={unlockWithReason}>
                  <IconEye size={14} /> Open Available Message History
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* In-conversation search & date filter toolbar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-socialx-border bg-black/40 px-4 py-2.5">
              <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-socialx-border bg-black px-2.5 py-1.5">
                <span className="text-zinc-600"><IconSearch size={13} /></span>
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search text, @username or message ID in this chat…"
                  className="w-full bg-transparent text-xs text-white placeholder:text-zinc-600 focus:outline-none"
                />
              </div>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
                title="From date"
                className="rounded-lg border border-socialx-border bg-black px-2 py-1.5 text-[11px] text-zinc-300 focus:border-socialx-red focus:outline-none"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => { setToDate(e.target.value); setPage(1); }}
                title="To date"
                className="rounded-lg border border-socialx-border bg-black px-2 py-1.5 text-[11px] text-zinc-300 focus:border-socialx-red focus:outline-none"
              />
              {(searchInput || fromDate || toDate) ? (
                <Button size="sm" variant="ghost" onClick={() => { setSearchInput(""); setFromDate(""); setToDate(""); setPage(1); }}>
                  Clear
                </Button>
              ) : null}
              <button
                onClick={() => setActiveReason(null)}
                className="ml-auto text-[11px] text-zinc-500 hover:text-zinc-200"
                title="Change logged access reason"
              >
                Reason: <span className="text-zinc-300">{activeReason.slice(0, 26)}{activeReason.length > 26 ? "…" : ""}</span>
              </button>
            </div>

            {/* Chronological Message Stream */}
            <div className={`${compact ? "max-h-[560px]" : "max-h-[680px]"} min-h-[380px] flex-1 space-y-5 overflow-y-auto px-4 py-4`}>
              {messagesError ? <ErrorState error={messagesError} onRetry={() => void loadMessages(activeReason, page, searchQuery, fromDate, toDate)} /> : null}

              {messagesLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className={`flex ${i % 2 === 1 ? "justify-end" : "justify-start"}`}>
                      <Skeleton className="h-16 w-2/3" />
                    </div>
                  ))}
                </div>
              ) : messages.length === 0 && !messagesError ? (
                <div className="py-16 text-center text-xs text-zinc-500">
                  No messages matched this filter in the conversation.
                </div>
              ) : (
                grouped.map((section) => (
                  <div key={section.day} className="space-y-3">
                    <div className="flex items-center gap-3">
                      <span className="h-px flex-1 bg-socialx-border" />
                      <span className="rounded-full border border-socialx-border bg-socialx-surface px-3 py-0.5 text-[10px] font-medium text-zinc-500">
                        {section.day}
                      </span>
                      <span className="h-px flex-1 bg-socialx-border" />
                    </div>

                    {section.items.map((msg) => {
                      const isIndividual = conversation.type === "individual";
                      const alignRight = isIndividual && primaryParticipantId && msg.sender.id !== primaryParticipantId;
                      const isSelected = selectedMessage?.id === msg.id;
                      const isHighlighted = highlightedId === msg.id;
                      const isDeleted = msg.status === "deleted";
                      const isRemoved = msg.status === "removed";

                      return (
                        <div
                          key={msg.id}
                          id={`sx-msg-${msg.id}`}
                          className={`flex gap-2.5 ${alignRight ? "flex-row-reverse" : "flex-row"}`}
                        >
                          <Link
                            href={`/admin/users/${msg.sender.id}?tab=chat`}
                            className="mt-1 shrink-0 transition hover:opacity-80"
                            title={`Open @${msg.sender.username} chat history`}
                          >
                            <Avatar name={msg.sender.displayName} src={msg.sender.avatarUrl} size={30} />
                          </Link>

                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedMessage(msg);
                              setInspectorTab("message");
                              setHighlightedId(msg.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                setSelectedMessage(msg);
                                setInspectorTab("message");
                              }
                            }}
                            className={`group max-w-[82%] cursor-pointer rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                              isHighlighted || isSelected
                                ? "border-socialx-red ring-1 ring-socialx-red/40"
                                : isRemoved
                                  ? "border-socialx-red/35 bg-socialx-red/[0.05]"
                                  : isDeleted
                                    ? "border-dashed border-zinc-700 bg-zinc-950/70"
                                    : alignRight
                                      ? "border-socialx-red/20 bg-[#1a1014] hover:border-socialx-red/40"
                                      : "border-socialx-border bg-[#151519] hover:border-zinc-700"
                            }`}
                          >
                            {/* Sender + Timestamp Header */}
                            <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                              <span className={`font-medium ${isIndividual ? (alignRight ? "text-rose-200" : "text-zinc-200") : senderColor(msg.sender.id)}`}>
                                @{msg.sender.username}
                              </span>
                              <span className="text-zinc-600">{shortTime(msg.createdAt)}</span>
                              <span className="font-mono text-[10px] text-zinc-600">#{msg.id.slice(0, 6)}</span>
                              {msg.editedAt ? (
                                <span className="rounded bg-zinc-800 px-1.5 py-0.2 text-[9px] text-zinc-400">edited</span>
                              ) : null}
                              {msg.reportCount > 0 ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-socialx-red/20 px-1.5 py-0.2 text-[9px] font-medium text-socialx-red">
                                  <IconMessageFlag size={9} /> reported ({msg.reportCount})
                                </span>
                              ) : null}
                            </div>

                            {/* Reply Preview */}
                            {msg.replyTo ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHighlightedId(msg.replyTo!.id);
                                }}
                                className="mb-2 block w-full rounded-md border-l-2 border-socialx-red/60 bg-black/40 px-2.5 py-1.5 text-left transition hover:bg-black/60"
                              >
                                <p className="text-[10px] text-zinc-500">Replying to @{msg.replyTo.senderUsername}</p>
                                <p className="truncate text-[11px] text-zinc-400">{msg.replyTo.body}</p>
                              </button>
                            ) : null}

                            {/* Message Body / Deleted / Removed State */}
                            {isRemoved ? (
                              <div className="space-y-1">
                                <p className="text-xs font-medium text-socialx-red">Removed by moderation</p>
                                <p className="text-xs italic text-zinc-400">“{msg.body}”</p>
                                {msg.removedReason ? (
                                  <p className="text-[11px] text-zinc-500">Reason: {msg.removedReason}</p>
                                ) : null}
                              </div>
                            ) : isDeleted ? (
                              <div className="space-y-1">
                                <p className="text-[11px] font-medium text-amber-300/90">Deleted by sender (retained record)</p>
                                <p className="whitespace-pre-wrap break-words text-sm text-zinc-400 line-through">{msg.body}</p>
                              </div>
                            ) : (
                              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-100">{msg.body}</p>
                            )}

                            {/* Extracted Shared Links */}
                            {msg.links.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {msg.links.map((url) => (
                                  <a
                                    key={url}
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 hover:underline"
                                  >
                                    <IconExternal size={10} />
                                    <span className="truncate">{url}</span>
                                  </a>
                                ))}
                              </div>
                            ) : null}

                            {/* Attachment Card */}
                            {msg.attachment ? <AttachmentCard attachment={msg.attachment} kind={msg.kind} /> : null}

                            {/* Footer: Delivery + Read status + Inspect cue */}
                            <div className="mt-1.5 flex items-center justify-between gap-3">
                              <DeliveryBadge message={msg} />
                              <span className="text-[10px] text-zinc-600 opacity-0 transition group-hover:opacity-100">
                                Inspect details →
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Chronological Pagination Bar */}
            {messagesData ? (
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-socialx-border bg-socialx-surface px-4 py-2.5 text-xs text-zinc-500">
                <span>
                  {messagesData.pagination.total} message(s) · page {messagesData.pagination.page} of{" "}
                  {Math.max(1, messagesData.pagination.totalPages)}
                </span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="subtle" disabled={!messagesData.pagination.hasPrevious || messagesLoading} onClick={() => setPage((p) => p - 1)}>
                    Older
                  </Button>
                  <Button size="sm" variant="subtle" disabled={!messagesData.pagination.hasNext || messagesLoading} onClick={() => setPage((p) => p + 1)}>
                    Newer
                  </Button>
                </div>
              </footer>
            ) : null}
          </>
        )}
      </div>

      {/* ======================= RIGHT: PARTICIPANTS & MESSAGE DETAILS ======================= */}
      <div className="flex min-w-0 flex-col gap-4 xl:col-span-4">
        <Tabs
          value={inspectorTab}
          onChange={setInspectorTab}
          tabs={[
            { value: "info", label: conversation.type === "group" ? "Group & Members" : "Participants & Info" },
            { value: "message", label: "Message Details", count: selectedMessage ? 1 : undefined },
          ]}
        />

        {inspectorTab === "message" ? (
          selectedMessage ? (
            <Card className="space-y-4 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">Message Details</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">{formatDate(selectedMessage.createdAt)}</p>
                </div>
                <IdChip value={selectedMessage.id} label="message id" />
              </div>

              {/* Sender Card */}
              <Link
                href={`/admin/users/${selectedMessage.sender.id}?tab=chat`}
                className="flex items-center gap-3 rounded-lg border border-socialx-border bg-black/40 p-3 transition hover:border-socialx-red/50"
              >
                <Avatar name={selectedMessage.sender.displayName} src={selectedMessage.sender.avatarUrl} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-white">{selectedMessage.sender.displayName}</p>
                  <p className="truncate text-[11px] text-zinc-500">@{selectedMessage.sender.username}</p>
                </div>
                <span className="text-[11px] text-socialx-red">Profile →</span>
              </Link>

              {/* Message Content */}
              <div>
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">Content</p>
                <div className="mt-1.5 rounded-lg border border-socialx-border bg-black/50 p-3 text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap break-words">
                  {selectedMessage.body}
                </div>
              </div>

              {/* Edit History */}
              {selectedMessage.editedAt ? (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3">
                  <p className="text-[11px] font-medium text-amber-200">Edited · {formatDate(selectedMessage.editedAt)}</p>
                  {selectedMessage.originalBody ? (
                    <p className="mt-1 text-xs text-zinc-400">
                      Original: <span className="italic">“{selectedMessage.originalBody}”</span>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Deleted / Removed Record */}
              {selectedMessage.deletedAt ? (
                <div className="rounded-lg border border-zinc-700 bg-zinc-900/60 p-3 text-xs text-zinc-300">
                  Deleted by sender at {formatDate(selectedMessage.deletedAt)} (retained per compliance policy).
                </div>
              ) : null}
              {selectedMessage.removedReason ? (
                <div className="rounded-lg border border-socialx-red/30 bg-socialx-red/10 p-3 text-xs text-red-200">
                  <p className="font-medium">Removed by {selectedMessage.moderatedBy ?? "moderator"}</p>
                  <p className="mt-1">{selectedMessage.removedReason}</p>
                  {selectedMessage.moderatedAt ? <p className="mt-1 text-[10px] text-red-300/70">{formatDate(selectedMessage.moderatedAt)}</p> : null}
                </div>
              ) : null}

              <KeyValue
                items={[
                  { label: "Kind", value: <Badge tone="neutral">{selectedMessage.kind}</Badge> },
                  { label: "Delivery", value: <Badge tone={selectedMessage.status === "failed" || selectedMessage.status === "removed" ? "danger" : "success"}>{selectedMessage.status}</Badge> },
                  { label: "Read status", value: selectedMessage.readAt ? `Read ${formatDate(selectedMessage.readAt)} (${selectedMessage.readByCount})` : selectedMessage.readByCount > 0 ? `Read by ${selectedMessage.readByCount}` : "Unread" },
                  { label: "Spam score", value: <Badge tone={selectedMessage.spamScore >= 70 ? "danger" : selectedMessage.spamScore >= 40 ? "warning" : "neutral"}>{selectedMessage.spamScore}</Badge> },
                  { label: "Reports", value: selectedMessage.reportCount },
                  { label: "Sender ID", value: <IdChip value={selectedMessage.sender.id} label="sender id" /> },
                ]}
              />

              {selectedMessage.attachment ? (
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">Attachment metadata</p>
                  <AttachmentCard attachment={selectedMessage.attachment} kind={selectedMessage.kind} />
                </div>
              ) : null}

              {selectedMessage.links.length > 0 ? (
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">Shared links ({selectedMessage.links.length})</p>
                  <ul className="mt-1.5 space-y-1">
                    {selectedMessage.links.map((url) => (
                      <li key={url} className="truncate text-xs">
                        <a href={url} target="_blank" rel="noreferrer" className="text-socialx-red hover:underline">{url}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {/* Moderation actions */}
              {canModerate ? (
                <div className="flex flex-wrap gap-2 border-t border-socialx-border pt-3">
                  {selectedMessage.status === "removed" ? (
                    <Button size="sm" variant="subtle" onClick={() => setPendingRestore(selectedMessage)}>
                      Restore message
                    </Button>
                  ) : (
                    <Button size="sm" variant="danger" onClick={() => setPendingRemove(selectedMessage)}>
                      <IconTrash size={12} /> Remove message
                    </Button>
                  )}
                  {selectedMessage.reportId ? (
                    <Link
                      href="/admin/chat/reports"
                      className="inline-flex items-center gap-1 rounded-lg border border-socialx-border px-2.5 py-1.5 text-xs text-zinc-300 hover:border-socialx-red hover:text-white"
                    >
                      <IconMessageFlag size={12} /> Open report
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ) : (
            <Card className="p-8 text-center">
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-lg border border-socialx-border bg-black/40 text-zinc-600">
                <IconInfo size={16} />
              </span>
              <p className="mt-3 text-xs font-medium text-zinc-300">No message selected</p>
              <p className="mt-1 text-[11px] text-zinc-500">Click any message in the timeline to inspect full IDs, read status, edit history, links, and attachments.</p>
            </Card>
          )
        ) : (
          <div className="space-y-4">
            <Card className="p-4">
              <KeyValue
                items={[
                  { label: "Conversation ID", value: <IdChip value={conversation.id} label="conversation id" /> },
                  { label: "Type", value: <Badge tone="neutral">{conversation.type}</Badge> },
                  { label: "Status", value: <StatusDot tone={conversation.status === "active" ? "success" : "danger"} label={conversation.status} /> },
                  { label: "Created", value: formatDate(conversation.createdAt) },
                  { label: "Last activity", value: formatDate(conversation.lastActivityAt) },
                  { label: "Messages", value: conversation.messageCount },
                  ...(conversation.creator ? [{ label: "Creator", value: <Link href={`/admin/users/${conversation.creator.id}?tab=chat`} className="text-socialx-red hover:underline">@{conversation.creator.username}</Link> }] : []),
                  { label: "Reports", value: conversation.reportCount },
                ]}
              />
            </Card>

            <Section title={`Participants (${conversation.participants.length})`}>
              <ul className="max-h-72 divide-y divide-socialx-border overflow-y-auto">
                {conversation.participants.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <Link href={`/admin/users/${p.id}?tab=chat`} className="flex min-w-0 items-center gap-2.5 transition hover:opacity-80">
                      <Avatar name={p.displayName} src={p.avatarUrl} size={28} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">{p.displayName}</p>
                        <p className="truncate text-[11px] text-zinc-500">@{p.username}</p>
                      </div>
                    </Link>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <div className="flex items-center gap-1">
                        {p.role !== "member" ? <Badge tone="info">{p.role}</Badge> : null}
                        {p.leftAt ? <Badge tone="neutral">left</Badge> : <Badge tone={p.chatStatus === "active" ? "success" : "warning"}>{p.chatStatus}</Badge>}
                      </div>
                      <IdChip value={p.id} label="user id" />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            {/* Group Membership History */}
            {conversation.type === "group" ? (
              <Section title="Group Membership History">
                {(detail.data?.membershipHistory ?? []).length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-zinc-600">No membership events recorded.</p>
                ) : (
                  <ul className="max-h-56 divide-y divide-socialx-border overflow-y-auto">
                    {(detail.data?.membershipHistory ?? []).map((ev) => (
                      <li key={ev.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="text-zinc-200">@{ev.user.username}</span>{" "}
                          <Badge tone={ev.event === "left" || ev.event === "removed" ? "warning" : ev.event === "promoted" ? "info" : "success"}>
                            {ev.event}
                          </Badge>
                          {ev.role ? <span className="ml-1 text-[10px] text-zinc-500">({ev.role})</span> : null}
                        </div>
                        <span className="shrink-0 text-[10px] text-zinc-600">{relativeTime(ev.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            ) : null}

            {/* Reports in this conversation */}
            {(detail.data?.reports ?? []).length > 0 ? (
              <Section title={`Reports (${detail.data!.reports.length})`}>
                <ul className="max-h-48 divide-y divide-socialx-border overflow-y-auto">
                  {detail.data!.reports.map((rep) => (
                    <li key={rep.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate text-zinc-200">{rep.reason}</p>
                        <p className="text-[10px] text-zinc-600">{rep.category.replace(/_/g, " ")} · {relativeTime(rep.createdAt)}</p>
                      </div>
                      <Badge tone={rep.status === "resolved" ? "success" : "warning"}>{rep.status.replace("_", " ")}</Badge>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
          </div>
        )}
      </div>

      {/* Confirm dialogs */}
      <ConfirmDialog
        open={Boolean(pendingRemove)}
        busy={modBusy}
        tone="danger"
        title="Remove this message?"
        body="SocialX will mark the message as removed while retaining the moderation record for compliance."
        confirmLabel="Remove message"
        fields={[{ key: "reason", label: "Moderation reason (min 10 characters)", type: "textarea", required: true }]}
        onCancel={() => setPendingRemove(null)}
        onConfirm={(values) => void runRemove(values)}
      />
      <ConfirmDialog
        open={Boolean(pendingRestore)}
        busy={modBusy}
        tone="default"
        title="Restore this message?"
        body="SocialX will make this message visible in the conversation again."
        confirmLabel="Restore message"
        fields={[{ key: "reason", label: "Reason for restoring", type: "textarea", required: true }]}
        onCancel={() => setPendingRestore(null)}
        onConfirm={(values) => void runRestore(values)}
      />
    </div>
  );
}
