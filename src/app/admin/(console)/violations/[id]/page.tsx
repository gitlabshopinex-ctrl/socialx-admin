"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { adminFetch, AdminApiError, formatDate, relativeTime, useResource } from "@/admin/api";
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, Modal, PageHeader, Skeleton, StatCard, useToast,
} from "@/admin/ui";
import { Avatar, IdChip, KeyValue, Section, Tabs } from "@/admin/components/ui-pro";
import { AccountEnforcementModal, AccountUnblockModal } from "@/admin/components/account-actions-modal";
import {
  IconAlert, IconBan, IconCheck, IconEye, IconHistory, IconLock, IconRefresh,
  IconShield, IconShieldAlert, IconClock, IconMessageFlag, IconFlag, IconUsers, IconChevron, IconSearch, IconUserCheck,
} from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { ViolatingAccountDetailSchema, VIOLATION_CATEGORIES, type ViolatingAccountDetail, type Violation } from "@/contracts/violations";

const VIOLATION_ICONS: Record<string, string> = {
  obscene_post: "অশ্লীল পোস্ট",
  banned_video: "নিষিদ্ধ ভিডিও",
  abuse: "গালিগালাজ",
  threat: "হুমকি",
  blackmail: "ব্ল্যাকমেইল",
  harassment: "হয়রানি",
  fraud: "প্রতারণা",
  fake_account: "Fake Account",
  spam: "Spam",
  hate_speech: "Hate Speech",
};

function SensitiveBlur({ src, thumb, isSensitive, isIllegal, evidenceType, title }: { src?: string | null; thumb?: string | null; isSensitive: boolean; isIllegal: boolean; evidenceType: string; title: string }) {
  const [revealed, setRevealed] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!src) return null;

  if (isIllegal) {
    return (
      <div className="border border-socialx-red bg-black p-4 text-center">
        <p className="text-xs font-semibold text-socialx-red">বেআইনি কনটেন্ট — Secure Storage</p>
        <p className="mt-1 text-[11px] text-zinc-500">এই কনটেন্ট প্রদর্শন করা হয় না। সংরক্ষিত প্রমাণ শুধুমাত্র আইনী রিপোর্টিংয়ের জন্য।</p>
        <p className="mt-2 font-mono text-[10px] text-zinc-600 break-all">{src.slice(0, 80)}</p>
      </div>
    );
  }

  const media = failed ? (
    <div className="grid h-48 w-full place-items-center border border-socialx-border bg-black">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/evidence-fallback.svg" alt="Evidence preview unavailable" className="h-full w-full object-cover" />
    </div>
  ) : evidenceType === "video" ? (
    revealed || !isSensitive ? (
      <video
        src={src}
        poster={thumb ?? undefined}
        controls
        preload="metadata"
        onError={() => setFailed(true)}
        className="h-56 w-full bg-black object-cover"
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={thumb ?? "/evidence-fallback.svg"} alt={title} onError={() => setFailed(true)} className="h-56 w-full scale-105 object-cover blur-[18px]" />
    )
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={title}
      onError={() => setFailed(true)}
      className={`w-full object-cover transition-all duration-300 ${isSensitive ? "h-56" : "h-48"} ${isSensitive && !revealed ? "scale-105 blur-[18px]" : ""}`}
    />
  );

  if (!isSensitive) {
    return <div className="overflow-hidden border border-socialx-border bg-black">{media}</div>;
  }

  return (
    <div className="relative overflow-hidden border border-socialx-border bg-black">
      {media}
      {!revealed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 p-4">
          <IconEye size={20} />
          <p className="mt-2 text-xs font-medium text-white">সংবেদনশীল প্রমাণ — Blur Preview</p>
          <p className="mt-1 text-center text-[11px] text-zinc-400">শুধু অনুমোদিত Moderator নিরাপদ Review Interface থেকে দেখতে পারবে</p>
          <Button size="sm" variant="primary" className="mt-3" onClick={() => setRevealed(true)}>
            <IconEye size={13} /> View Evidence (Logged)
          </Button>
          <p className="mt-2 text-[10px] text-zinc-600">এই অ্যাক্সেস অডিট লগে রেকর্ড হবে</p>
        </div>
      ) : (
        <button onClick={() => setRevealed(false)} className="absolute bottom-2 right-2 border border-white/20 bg-black/70 px-2 py-1 text-[11px] text-white hover:bg-black/90">
          Hide Evidence
        </button>
      )}
    </div>
  );
}

function EvidencePanel({ violation }: { violation: Violation }) {
  const [viewMode, setViewMode] = useState(false);
  const evidenceUrl = violation.evidenceUrl;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <KeyValue
          items={[
            { label: "Post ID", value: violation.postId ? <IdChip value={violation.postId} label="post id" /> : <span className="text-zinc-600">—</span> },
            { label: "Comment ID", value: violation.commentId ? <IdChip value={violation.commentId} label="comment id" /> : <span className="text-zinc-600">—</span> },
            { label: "Message ID", value: violation.messageId ? <IdChip value={violation.messageId} label="message id" /> : <span className="text-zinc-600">—</span> },
            { label: "Report ID", value: violation.reportId ? <IdChip value={violation.reportId} label="report id" /> : <span className="text-zinc-600">—</span> },
            { label: "Target ID", value: <IdChip value={violation.targetId} label="target id" /> },
            { label: "Violation Date", value: formatDate(violation.violationDate) },
            { label: "Detected", value: relativeTime(violation.createdAt) },
            { label: "Status", value: <Badge tone={violation.status === "confirmed" ? "danger" : "neutral"}>{violation.status}</Badge> },
          ]}
        />
      </div>

      <div className="border border-socialx-border bg-black/40 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-socialx-red">কী নিয়ম ভঙ্গ হয়েছে</p>
        <p className="mt-1 text-sm font-medium text-white">{violation.title}</p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">{violation.description}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone="danger">{violation.category}</Badge>
          <Badge tone={violation.severity === "critical" ? "danger" : violation.severity === "high" ? "warning" : "neutral"}>{violation.severity}</Badge>
          <Badge tone="neutral">{violation.evidenceType}</Badge>
          {violation.isIllegal ? <Badge tone="danger">Illegal — secured</Badge> : null}
        </div>
      </div>

      {/* Evidence Preview */}
      {(violation.evidenceType === "image" || violation.evidenceType === "video") && evidenceUrl ? (
        <SensitiveBlur src={evidenceUrl} thumb={violation.evidenceThumbnailUrl} isSensitive={violation.isSensitive} isIllegal={violation.isIllegal} evidenceType={violation.evidenceType} title={violation.title} />
      ) : violation.evidenceType === "text" && evidenceUrl ? (
        <div className="border border-socialx-border bg-black p-3">
          <p className="text-xs leading-relaxed text-zinc-200 break-words">Evidence: {evidenceUrl.slice(0, 200)}</p>
        </div>
      ) : null}

      {/* View Evidence Button for text-based violations */}
      {(violation.targetType === "comment" || violation.targetType === "message" || violation.targetType === "post") && !evidenceUrl ? (
        <Button size="sm" variant="subtle" onClick={() => setViewMode(!viewMode)}>
          <IconEye size={13} /> {viewMode ? "Hide Evidence" : "View Evidence"}
        </Button>
      ) : null}
      {viewMode ? (
        <div className="border border-socialx-border bg-black p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Stored Evidence Detail</p>
          <p className="mt-2 font-mono text-xs text-zinc-300 break-words">Target ID: {violation.targetId}</p>
          <p className="mt-1 text-xs text-zinc-400">Type: {violation.targetType} · Evidence: {violation.evidenceType}</p>
          {violation.evidenceUrl ? <p className="mt-2 text-xs text-socialx-red break-all">{violation.evidenceUrl}</p> : null}
        </div>
      ) : null}

      {/* AI + User Report + Moderation History */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="border border-socialx-border bg-socialx-panel p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">AI Moderation Result</p>
          <p className="mt-1 text-xs text-zinc-300">{violation.aiModerationResult ?? "—"}</p>
          {violation.aiModerationScore != null ? <p className="mt-1 text-[11px] text-amber-400">Score: {violation.aiModerationScore}%</p> : null}
          <p className="mt-1 text-[10px] text-zinc-600">AI-এর অনুমান একা চূড়ান্ত প্রমাণ নয় — Manual review required</p>
        </div>
        <div className="border border-socialx-border bg-socialx-panel p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">User Report Details</p>
          <p className="mt-1 text-xs text-zinc-300">{violation.userReportReason ?? "—"}</p>
          {violation.userReportDetails ? <p className="mt-1 text-xs text-zinc-500">{violation.userReportDetails}</p> : null}
        </div>
        <div className="border border-socialx-border bg-socialx-panel p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Moderation History</p>
          <p className="mt-1 text-xs text-zinc-300">{violation.moderatorNote ?? "Under review by Trust & Safety"}</p>
          <p className="mt-1 text-[11px] text-zinc-600">Status: {violation.status} · {violation.isSensitive ? "Sensitive content flagged" : "Standard review"}</p>
        </div>
      </div>
    </div>
  );
}

export default function ViolatingAccountDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const session = useSession();
  const toast = useToast();

  const canBan = session.permissions.includes("violations:ban") || session.permissions.includes("accounts:ban");
  const canWarn = session.permissions.includes("violations:write");

  const [banDialog, setBanDialog] = useState<null | { type: "suspend" | "ban_7d" | "ban_10d" | "permanent_ban"; label: string; hours: number | null; isPermanent?: boolean }>(null);
  const [banReason, setBanReason] = useState("");
  const [banNote, setBanNote] = useState("");
  const [confirmPermanent, setConfirmPermanent] = useState("");
  const [warningDialog, setWarningDialog] = useState(false);
  const [warningMessage, setWarningMessage] = useState("");
  const [warningPolicy, setWarningPolicy] = useState("Community Guidelines §3 - Harassment & Safety");
  const [unblockTarget, setUnblockTarget] = useState<any>(null);
  const [enforceTarget, setEnforceTarget] = useState<any>(null);

  const detail = useResource<any>({
    path: `/admin-api/socialx/violations/accounts/${id}`,
    schema: ViolatingAccountDetailSchema as any,
  });

  async function handleBanConfirm() {
    if (!banDialog || !detail.data) return;
    if (banReason.trim().length < 3) {
      toast.push({ tone: "error", title: "Reason required", description: "Ban reason must be at least 3 characters." });
      return;
    }
    if (banDialog.type === "permanent_ban" && confirmPermanent !== "PERMANENT BAN") {
      toast.push({ tone: "error", title: "Confirmation required", description: 'Type "PERMANENT BAN" exactly to confirm.' });
      return;
    }
    try {
      const endpoint =
        banDialog.type === "suspend"
          ? `/admin-api/socialx/violations/accounts/${id}/suspend`
          : banDialog.type === "ban_7d"
            ? `/admin-api/socialx/violations/accounts/${id}/ban-7d`
            : banDialog.type === "ban_10d"
              ? `/admin-api/socialx/violations/accounts/${id}/ban-10d`
              : `/admin-api/socialx/violations/accounts/${id}/ban-permanent`;
      const body: any = { reason: banReason.trim(), internalNote: banNote.trim() || undefined };
      if (banDialog.type === "permanent_ban") body.confirmPermanent = true;

      const res = await adminFetch<any>(endpoint, { method: "POST", body });
      toast.push({ tone: "success", title: res.summary ?? "Ban applied successfully", description: `Enforced on SocialX via real backend API.` });
      setBanDialog(null);
      setBanReason("");
      setBanNote("");
      setConfirmPermanent("");
      void detail.refresh();
    } catch (err: any) {
      toast.push({ tone: "error", title: "Ban failed", description: err?.message ?? "SocialX API rejected the request." });
    }
  }

  async function handleWarningSend() {
    if (warningMessage.trim().length < 5) {
      toast.push({ tone: "error", title: "Message required", description: "Warning message must be at least 5 characters." });
      return;
    }
    try {
      await adminFetch(`/admin-api/socialx/violations/accounts/${id}/warning`, {
        method: "POST",
        body: { message: warningMessage.trim(), policyViolated: warningPolicy },
      });
      toast.push({ tone: "success", title: "Warning sent", description: "Warning delivered and saved to history." });
      setWarningDialog(false);
      setWarningMessage("");
      void detail.refresh();
    } catch (err: any) {
      toast.push({ tone: "error", title: "Warning failed", description: err?.message ?? "Could not send warning." });
    }
  }

  if (detail.loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (detail.error) return <ErrorState error={detail.error} onRetry={() => detail.refresh()} />;
  if (!detail.data) return <EmptyState title="Account not found" message="No violating account matched this ID." />;

  const d = detail.data;
  const acc = d.account;

  return (
    <div className="space-y-6">
      <Link href="/admin/violations" className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-white">
        <IconChevron size={12} /> Back to Bad Activities
      </Link>

      <PageHeader
        title={`${acc.displayName} — Policy Violation Report`}
        description={`@${acc.username} · ${acc.email} · Joined ${formatDate(acc.createdAt)}`}
        actions={
          <Button size="sm" variant="subtle" onClick={() => detail.refresh()}>
            <IconRefresh size={13} /> Refresh
          </Button>
        }
      />

      {/* Profile Card Header */}
      <Card className="p-5">
        <div className="flex flex-wrap gap-5">
          <Avatar name={acc.displayName} src={acc.avatarUrl} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-white">{acc.displayName}</h2>
              <Badge tone={acc.status === "active" ? "success" : "danger"}>{acc.status}</Badge>
              {acc.verified ? <Badge tone="info">Verified {acc.verifiedTier ?? ""}</Badge> : null}
              <IdChip value={acc.id} label="user id" />
            </div>
            <p className="mt-1 text-sm text-zinc-400">@{acc.username} · {acc.email} {acc.phone ? `· ${acc.phone}` : ""}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="border border-socialx-border bg-black p-2">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Total Violations</p>
                <p className={`text-lg font-bold ${acc.violationCount >= 3 ? "text-socialx-red" : "text-white"}`}>{acc.violationCount}</p>
              </div>
              <div className="border border-socialx-border bg-black p-2">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Warnings</p>
                <p className="text-lg font-bold text-amber-400">{acc.warningCount}</p>
              </div>
              <div className="border border-socialx-border bg-black p-2">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Ban History</p>
                <p className="text-lg font-bold text-white">{acc.banCount}</p>
                <p className="text-[10px] text-zinc-600">{d.bans.length} restriction records</p>
              </div>
              <div className="border border-socialx-border bg-black p-2">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Current Status</p>
                <p className={`text-sm font-semibold ${acc.status === "active" ? "text-emerald-400" : "text-socialx-red"}`}>{acc.status}</p>
                {acc.suspendedUntil ? <p className="text-[10px] text-zinc-500">until {formatDate(acc.suspendedUntil)}</p> : null}
              </div>
            </div>
            {acc.lastViolationDate ? (
              <p className="mt-2 text-xs text-zinc-500">
                Last violation: <span className="text-zinc-300">{VIOLATION_ICONS[acc.lastViolationCategory ?? ""] ?? acc.lastViolationCategory}</span> · {formatDate(acc.lastViolationDate)} · {relativeTime(acc.lastViolationDate)}
              </p>
            ) : null}
          </div>
        </div>

        {/* Active Restriction Notice */}
        {d.activeRestriction ? (
          <div className="mt-4 border border-socialx-red/40 bg-socialx-red/10 p-3">
            <p className="text-xs font-semibold text-socialx-red">Active Restriction — {d.activeRestriction.actionType}</p>
            <p className="mt-1 text-sm text-white">{d.activeRestriction.reason}</p>
            <p className="mt-1 text-xs text-zinc-400">
              {d.activeRestriction.isPermanent ? "Permanent ban" : d.activeRestriction.expiresAt ? `Expires: ${formatDate(d.activeRestriction.expiresAt)}` : "Active"}
            </p>
          </div>
        ) : null}
      </Card>

      {/* Action Buttons — As per spec */}
      <Card className="p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">Account Actions — Real SocialX Backend Enforcement</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="subtle" onClick={() => setWarningDialog(true)} disabled={!canWarn}>
            <IconFlag size={13} /> Send Warning
          </Button>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => setBanDialog({ type: "suspend", label: "Suspend Account", hours: 72 })}
            disabled={!canBan}
          >
            <IconLock size={13} /> Suspend Account
          </Button>
          <Button size="sm" variant="default" onClick={() => setBanDialog({ type: "ban_7d", label: "Ban for 7 Days", hours: 168 })} disabled={!canBan}>
            <IconBan size={13} /> Ban for 7 Days
          </Button>
          <Button size="sm" variant="default" onClick={() => setBanDialog({ type: "ban_10d", label: "Ban for 10 Days", hours: 240 })} disabled={!canBan}>
            <IconBan size={13} /> Ban for 10 Days
          </Button>
          <Button size="sm" variant="danger" onClick={() => setBanDialog({ type: "permanent_ban", label: "Permanently Ban", hours: null, isPermanent: true })} disabled={!canBan}>
            <IconShieldAlert size={13} /> Permanently Ban
          </Button>
          {acc.status !== "active" ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => setUnblockTarget({ id: acc.id, username: acc.username, displayName: acc.displayName, avatarUrl: acc.avatarUrl, status: acc.status } as any)}
            >
              <IconUserCheck size={13} /> Unban Account
            </Button>
          ) : null}
          <Link href={`/admin/accounts/history?userId=${acc.id}`} className="inline-flex items-center gap-1.5 border border-socialx-border px-3 py-2 text-xs text-zinc-300 hover:border-socialx-red hover:text-white">
            <IconHistory size={13} /> View Ban History
          </Link>
        </div>
        <p className="mt-3 text-[11px] text-zinc-600">
          ৭ দিন/১০ দিনের ব্যান স্বয়ংক্রিয়ভাবে মেয়াদ শেষে উঠে যাবে। Permanent Ban-এর আগে Confirmation প্রয়োজন।
        </p>
      </Card>

      {/* Violations Evidence List */}
      <Section title={`Detected Violations — সম্পূর্ণ প্রমাণ (${d.violations.length})`} description="প্রতিটি নিয়মভঙ্গের ঘটনা আলাদাভাবে — ছবি, ভিডিও, কমেন্ট, মেসেজ, লিংক সহ">
        {d.violations.length === 0 ? (
          <EmptyState title="No violations recorded" message="No confirmed bad activities found for this account." />
        ) : (
          <div className="divide-y divide-socialx-border">
            {d.violations.map((v: Violation, idx: number) => (
              <div key={v.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-socialx-red">Violation #{idx + 1} — {VIOLATION_ICONS[v.category] ?? v.category}</p>
                    <h3 className="mt-1 text-sm font-semibold text-white">{v.title}</h3>
                    <p className="mt-1 text-xs text-zinc-500">
                      {formatDate(v.violationDate)} · {relativeTime(v.violationDate)} · ID: <span className="font-mono">{v.id.slice(0, 8)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="danger">{v.category}</Badge>
                    <Badge tone={v.severity === "critical" ? "danger" : v.severity === "high" ? "warning" : "neutral"}>{v.severity}</Badge>
                    <Badge tone={v.isSensitive ? "warning" : "success"}>{v.isSensitive ? "Sensitive — Blur" : "Standard"}</Badge>
                  </div>
                </div>
                <EvidencePanel violation={v} />
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Violation Timeline */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold text-white">Violation History Timeline</h3>
        <p className="mt-1 text-xs text-zinc-500">প্রথম Violation থেকে সর্বশেষ Admin Action পর্যন্ত সম্পূর্ণ ইতিহাস</p>
        <div className="relative mt-6 border-l-2 border-socialx-border pl-6">
          {d.timeline.length === 0 ? (
            <p className="text-xs text-zinc-600">No timeline events yet.</p>
          ) : (
            <div className="space-y-5">
              {d.timeline.map((item: any) => (
                <div key={item.id} className="relative">
                  <span
                    className={`absolute -left-[27px] top-1 h-3 w-3 border-2 bg-black ${
                      item.type === "violation"
                        ? "border-socialx-red bg-socialx-red"
                        : item.type === "warning"
                          ? "border-amber-500 bg-amber-500"
                          : item.type === "ban"
                            ? "border-socialx-red bg-black"
                            : item.type === "unban"
                              ? "border-emerald-500 bg-emerald-500"
                              : "border-zinc-600"
                    }`}
                  />
                  <p className="text-xs font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.description}</p>
                  <p className="mt-1 flex flex-wrap gap-2 text-[11px] text-zinc-600">
                    <span>{formatDate(item.date)}</span>
                    {item.category ? <Badge tone="neutral">{VIOLATION_ICONS[item.category] ?? item.category}</Badge> : null}
                    {item.adminEmail ? <span>by {item.adminEmail}</span> : null}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Ban History Section */}
      <Section title={`Ban & Restriction History (${d.bans.length})`}>
        {d.bans.length === 0 ? (
          <EmptyState title="No prior bans" message="No ban or restriction records for this account." />
        ) : (
          <div className="divide-y divide-socialx-border">
            {d.bans.map((b: any) => (
              <div key={b.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-white">{b.actionType.replace(/_/g, " ")} — {b.isPermanent ? "Permanent" : b.durationHours ? `${b.durationHours}h` : ""}</p>
                  <p className="mt-1 text-xs text-zinc-400">{b.reason}</p>
                  {b.internalNote ? <p className="mt-1 text-xs italic text-zinc-500">Note: {b.internalNote}</p> : null}
                  <p className="mt-1 text-[11px] text-zinc-600">
                    Admin: {b.adminEmail ?? b.adminId} ({b.adminRole ?? "admin"}) · {formatDate(b.createdAt)}
                    {b.expiresAt ? ` · Expires: ${formatDate(b.expiresAt)}` : ""}
                  </p>
                </div>
                <Badge tone={b.status === "active" ? "danger" : b.status === "lifted" ? "success" : "neutral"}>{b.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Enforcement Matrix Quick View */}
      <Section title="Live Platform Enforcement Status">
        <div className="divide-y divide-socialx-border">
          {d.enforcementMatrix?.slice(0, 6).map((e: any) => (
            <div key={e.action} className="flex items-center justify-between px-4 py-2 text-xs">
              <span className="text-zinc-400">{e.action}</span>
              <Badge tone={e.allowed ? "success" : "danger"}>{e.allowed ? "Allowed" : `Blocked ${e.httpStatus}`}</Badge>
            </div>
          ))}
        </div>
      </Section>

      {/* Ban Confirmation Modal */}
      <Modal open={!!banDialog} title={banDialog?.label ?? "Apply Ban"} onClose={() => setBanDialog(null)}>
        <div className="space-y-4">
          <div className="border border-socialx-border bg-black p-3 text-xs">
            <p className="font-semibold text-white">Target: @{acc.username}</p>
            <p className="font-mono text-[11px] text-zinc-500">User ID: {acc.id}</p>
            <p className="mt-2 text-zinc-400">
              Ban Type: <span className="text-white">{banDialog?.label}</span> · Duration:{" "}
              <span className="text-white">{banDialog?.hours ? `${banDialog.hours} hours` : banDialog?.isPermanent ? "Permanent" : "—"}</span>
            </p>
            <p className="mt-1 text-[11px] text-zinc-600">Ban সফল হলে SocialX Backend API-এর মাধ্যমে বাস্তব অ্যাকাউন্টে ব্যবস্থা কার্যকর হবে।</p>
          </div>

          <div>
            <label className="text-xs font-medium text-zinc-300">Ban Reason *</label>
            <textarea
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="Why is this account being banned? This will be shown in the user restriction notice and audit log…"
              rows={3}
              className="mt-1 w-full border border-socialx-border bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-socialx-red focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-300">Admin Note (Internal, optional)</label>
            <Input value={banNote} onChange={setBanNote} placeholder="Ticket ID, evidence reference…" />
          </div>

          {banDialog?.type === "permanent_ban" ? (
            <div className="border border-socialx-red bg-socialx-red/10 p-3">
              <p className="text-xs font-semibold text-socialx-red">Permanent Ban Confirmation Required</p>
              <p className="mt-1 text-xs text-zinc-400">Type <span className="font-mono font-bold text-white">PERMANENT BAN</span> to confirm this irreversible action.</p>
              <Input value={confirmPermanent} onChange={setConfirmPermanent} placeholder="PERMANENT BAN" className="mt-2" />
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setBanDialog(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleBanConfirm}>Confirm {banDialog?.label}</Button>
          </div>
        </div>
      </Modal>

      {/* Warning Modal */}
      <Modal open={warningDialog} title="Send Warning" onClose={() => setWarningDialog(false)}>
        <div className="space-y-4">
          <p className="text-sm text-zinc-400">Warning will be delivered to <span className="text-white">@{acc.username}</span> and preserved in warning history.</p>
          <div>
            <label className="text-xs font-medium text-zinc-300">Policy Violated</label>
            <Input value={warningPolicy} onChange={setWarningPolicy} placeholder="Community Guidelines §..." />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-300">Warning Message *</label>
            <textarea
              value={warningMessage}
              onChange={(e) => setWarningMessage(e.target.value)}
              placeholder="Your post was flagged for… Please review SocialX Community Guidelines. Repeated violations will result in suspension."
              rows={3}
              className="mt-1 w-full border border-socialx-border bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-socialx-red focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setWarningDialog(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleWarningSend}>Send Warning</Button>
          </div>
        </div>
      </Modal>

      <AccountUnblockModal
        target={unblockTarget}
        onClose={() => setUnblockTarget(null)}
        onSuccess={() => { setUnblockTarget(null); void detail.refresh(); }}
      />
      <AccountEnforcementModal target={enforceTarget} initialMode="block" onClose={() => setEnforceTarget(null)} onSuccess={() => { setEnforceTarget(null); void detail.refresh(); }} />
    </div>
  );
}
