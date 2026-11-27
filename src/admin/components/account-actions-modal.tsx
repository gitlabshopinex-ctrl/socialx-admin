"use client";

import { useEffect, useState } from "react";
import { adminFetch, AdminApiError, formatDate } from "@/admin/api";
import { Badge, Button, Input, Modal, useToast } from "@/admin/ui";
import { Avatar, IdChip, Tabs } from "@/admin/components/ui-pro";
import { IconAlert, IconBan, IconLock, IconShield, IconUserCheck } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import {
  RESTRICTED_FEATURES,
  type ActiveAccountRestriction,
  type RestrictedFeatureKey,
} from "@/contracts/accounts";

export type TargetAccountRef = {
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  status?: string;
  suspensionReason?: string | null;
  suspendedUntil?: string | null;
  restrictedFeatures?: string[];
  activeRestriction?: ActiveAccountRestriction | null;
};

export type EnforcementMode = "block" | "suspend" | "ban" | "features";

const DURATION_PRESETS = [
  { key: "24", label: "24 hours", hours: 24 },
  { key: "72", label: "3 days", hours: 72 },
  { key: "168", label: "7 days", hours: 168 },
  { key: "720", label: "30 days", hours: 720 },
  { key: "custom", label: "Custom", hours: null },
  { key: "permanent", label: "Permanent", hours: null },
];

const DEFAULT_POLICY = {
  preventLogin: true,
  invalidateSessions: true,
  preventPosting: true,
  preventPhotoUploads: true,
  preventVideoUploads: true,
  preventShortsAndStories: true,
  preventComments: true,
  preventLikesAndSharing: true,
  preventMessaging: true,
  preventApiWrites: true,
};

function AccountEnforcementInner({
  target,
  initialMode = "block",
  onClose,
  onSuccess,
}: {
  target: TargetAccountRef | null;
  initialMode?: EnforcementMode;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const session = useSession();
  const toast = useToast();

  const canBlock = session.permissions.includes("accounts:block");
  const canBan = session.permissions.includes("accounts:ban");
  const canRestrictFeatures = session.permissions.includes("accounts:restrict_features");

  const [mode, setMode] = useState<EnforcementMode>(initialMode === "ban" && !canBan ? "block" : initialMode);
  const [durationKey, setDurationKey] = useState(initialMode === "suspend" ? "72" : "168");
  const [customHours, setCustomHours] = useState("48");
  const [reason, setReason] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [confirmBanText, setConfirmBanText] = useState("");
  const [selectedFeatures, setSelectedFeatures] = useState<RestrictedFeatureKey[]>(["posting", "comments"]);
  const [policy, setPolicy] = useState<Record<string, boolean>>(DEFAULT_POLICY);
  const [busy, setBusy] = useState(false);

  if (!target) return null;

  const availableTabs: { value: EnforcementMode; label: string }[] = [
    ...(canBlock ? [{ value: "block" as const, label: "Block Account" }] : []),
    ...(canBlock ? [{ value: "suspend" as const, label: "Temp Suspend" }] : []),
    ...(canBan ? [{ value: "ban" as const, label: "Permanent Ban" }] : []),
    ...(canRestrictFeatures ? [{ value: "features" as const, label: "Feature Restrict" }] : []),
  ];

  function resolveDurationHours(): { hours: number | null; isPermanent: boolean } {
    if (mode === "ban") return { hours: null, isPermanent: true };
    if (durationKey === "permanent") return { hours: null, isPermanent: true };
    if (durationKey === "custom") {
      const n = Number.parseInt(customHours, 10);
      return { hours: Number.isFinite(n) && n >= 1 ? n : 24, isPermanent: false };
    }
    return { hours: Number.parseInt(durationKey, 10) || 24, isPermanent: false };
  }

  function toggleFeature(key: RestrictedFeatureKey) {
    setSelectedFeatures((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  }

  async function submit() {
    if (!target) return;
    if (reason.trim().length < 3) {
      toast.push({ tone: "error", title: "Reason required", description: "Provide a clear reason (at least 3 characters)." });
      return;
    }
    if (mode === "ban" && confirmBanText.trim().toUpperCase() !== "PERMANENT BAN") {
      toast.push({ tone: "error", title: "Confirmation required", description: 'Type "PERMANENT BAN" to confirm.' });
      return;
    }
    if (mode === "features" && selectedFeatures.length === 0) {
      toast.push({ tone: "error", title: "Select features", description: "Choose at least one feature to restrict." });
      return;
    }

    setBusy(true);
    try {
      const dur = resolveDurationHours();
      let endpoint = `/admin-api/socialx/accounts/${target.id}/block`;
      let body: Record<string, unknown> = {};

      if (mode === "block") {
        endpoint = `/admin-api/socialx/accounts/${target.id}/block`;
        body = {
          reason: reason.trim(),
          internalNote: internalNote.trim() || undefined,
          durationHours: dur.isPermanent ? null : dur.hours,
          isPermanent: dur.isPermanent,
          enforcementPolicy: policy,
        };
      } else if (mode === "suspend") {
        endpoint = `/admin-api/socialx/accounts/${target.id}/suspend`;
        body = {
          reason: reason.trim(),
          internalNote: internalNote.trim() || undefined,
          durationHours: dur.hours ?? 72,
        };
      } else if (mode === "ban") {
        endpoint = `/admin-api/socialx/accounts/${target.id}/ban`;
        body = {
          reason: reason.trim(),
          internalNote: internalNote.trim() || undefined,
          confirmPermanent: true,
        };
      } else {
        endpoint = `/admin-api/socialx/accounts/${target.id}/restrict-features`;
        body = {
          features: selectedFeatures,
          reason: reason.trim(),
          internalNote: internalNote.trim() || undefined,
          durationHours: dur.isPermanent ? null : dur.hours,
        };
      }

      const res = await adminFetch<{ summary?: string }>(endpoint, { method: "POST", body });
      toast.push({
        tone: "success",
        title: "SocialX enforcement applied",
        description: res.summary ?? `Updated @${target.username} on SocialX.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast.push({
        tone: "error",
        title: "SocialX rejected the action",
        description: err instanceof AdminApiError ? err.message : "Request failed",
      });
    } finally {
      setBusy(false);
    }
  }

  const durationOptions =
    mode === "suspend"
      ? DURATION_PRESETS.filter((d) => d.key !== "permanent")
      : DURATION_PRESETS;

  return (
    <Modal open title={`Account Enforcement · @${target.username}`} onClose={busy ? () => undefined : onClose}>
      <div className="space-y-4">
        {/* Account Banner */}
        <div className="flex items-center justify-between gap-3 border border-socialx-border bg-black/40 p-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={target.displayName || target.username} src={target.avatarUrl} size={36} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{target.displayName || target.username}</p>
              <p className="truncate text-xs text-zinc-500">@{target.username}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <IdChip value={target.id} label="user id" />
            {target.status ? (
              <Badge tone={target.status === "active" ? "success" : "danger"}>{target.status}</Badge>
            ) : null}
          </div>
        </div>

        {/* Mode Selector */}
        {availableTabs.length > 1 ? (
          <Tabs value={mode} onChange={setMode} tabs={availableTabs} />
        ) : null}

        {/* Duration Selector (Block / Suspend / Features) */}
        {mode !== "ban" ? (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {mode === "suspend" ? "Suspension duration" : mode === "features" ? "Restriction duration" : "Block duration"}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {durationOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setDurationKey(opt.key)}
                  className={`border px-2.5 py-2 text-xs font-medium transition ${
                    durationKey === opt.key
                      ? "border-socialx-red bg-socialx-red/15 text-white"
                      : "border-socialx-border bg-black/40 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {durationKey === "custom" ? (
              <div className="mt-2 flex items-center gap-2">
                <Input
                  type="number"
                  value={customHours}
                  onChange={setCustomHours}
                  placeholder="Hours (e.g. 48)"
                />
                <span className="shrink-0 text-xs text-zinc-500">hours</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Granular Features Selector */}
        {mode === "features" ? (
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Select features to restrict (account stays accessible)
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {RESTRICTED_FEATURES.map((feat) => {
                const checked = selectedFeatures.includes(feat.key);
                return (
                  <label
                    key={feat.key}
                    className={`flex cursor-pointer items-start gap-2.5 border px-3 py-2 text-xs transition ${
                      checked
                        ? "border-socialx-red bg-socialx-red/10 text-white"
                        : "border-socialx-border bg-black/30 text-zinc-400 hover:border-zinc-600"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFeature(feat.key)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="block font-medium text-zinc-200">{feat.label}</span>
                      <span className="text-[10px] text-zinc-500">{feat.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Enforcement Policy Checklist (Block Mode) */}
        {mode === "block" ? (
          <div className="border border-socialx-border bg-black/30 p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Backend Enforcement Policy (SocialX API)
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-300">
              {[
                ["invalidateSessions", "Invalidate active sessions"],
                ["preventLogin", "Prevent login"],
                ["preventPosting", "Prevent creating posts"],
                ["preventPhotoUploads", "Prevent photo uploads"],
                ["preventVideoUploads", "Prevent video & Shorts"],
                ["preventShortsAndStories", "Prevent Stories"],
                ["preventComments", "Prevent commenting"],
                ["preventLikesAndSharing", "Prevent likes & sharing"],
                ["preventMessaging", "Prevent messaging"],
                ["preventApiWrites", "Block write APIs"],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(policy[key])}
                    onChange={(e) => setPolicy((cur) => ({ ...cur, [key]: e.target.checked }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {/* Reason & Optional Internal Admin Note */}
        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Reason (required · shown in user restriction notice &amp; audit log)
          </span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="e.g. Repeated spam distribution and policy violations"
            className="mt-1.5 w-full border border-socialx-border bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-socialx-red focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Internal admin note (optional · staff only)
          </span>
          <Input
            value={internalNote}
            onChange={setInternalNote}
            placeholder="Ticket ID, investigation context, or evidence link…"
            className="mt-1"
          />
        </label>

        {/* Permanent Ban Extra Confirmation */}
        {mode === "ban" ? (
          <div className="border border-socialx-red/50 bg-socialx-red/10 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-socialx-red">
              <IconAlert size={14} /> Permanent Ban Confirmation
            </p>
            <p className="mt-1 text-[11px] text-zinc-300">
              Permanently disables @{target.username} until an authorized administrator explicitly reverses it.
              Account data and existing posts are preserved under the retention policy.
            </p>
            <Input
              value={confirmBanText}
              onChange={setConfirmBanText}
              placeholder='Type "PERMANENT BAN" to confirm'
              className="mt-2"
            />
          </div>
        ) : (
          <p className="flex items-start gap-2 border border-socialx-border bg-black/40 px-3 py-2 text-[11px] text-zinc-500">
            <IconShield size={13} className="mt-0.5 shrink-0 text-socialx-red" />
            Enforced immediately by the SocialX backend. Existing user content and account data are preserved (never auto-deleted).
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-socialx-border pt-3">
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || reason.trim().length < 3} onClick={() => void submit()}>
            {mode === "ban" ? <IconBan size={14} /> : <IconLock size={14} />}
            {busy
              ? "Applying on SocialX…"
              : mode === "ban"
                ? "Confirm Permanent Ban"
                : mode === "suspend"
                  ? "Apply Temporary Suspension"
                  : mode === "features"
                    ? "Apply Feature Restrictions"
                    : "Block Account"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AccountEnforcementModal(props: Parameters<typeof AccountEnforcementInner>[0]) {
  if (!props.target) return null;
  return <AccountEnforcementInner key={`${props.target.id}:${props.initialMode ?? "block"}`} {...props} />;
}

function AccountUnblockInner({
  target,
  onClose,
  onSuccess,
}: {
  target: TargetAccountRef | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [busy, setBusy] = useState(false);

  if (!target) return null;

  const active = target.activeRestriction;

  async function confirmUnblock() {
    if (!target) return;
    setBusy(true);
    try {
      const res = await adminFetch<{ summary?: string }>(`/admin-api/socialx/accounts/${target.id}/unblock`, {
        method: "POST",
        body: {
          reason: reason.trim() || "Account access restored by platform administration",
          internalNote: internalNote.trim() || undefined,
        },
      });
      toast.push({
        tone: "success",
        title: "Account unblocked",
        description: res.summary ?? `Restored @${target.username} on SocialX.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      toast.push({
        tone: "error",
        title: "Unblock failed",
        description: err instanceof AdminApiError ? err.message : "Request failed",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={`Unblock Account · @${target.username}`} onClose={busy ? () => undefined : onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 border border-socialx-border bg-black/40 p-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={target.displayName || target.username} src={target.avatarUrl} size={36} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{target.displayName || target.username}</p>
              <p className="truncate text-xs text-zinc-500">@{target.username}</p>
            </div>
          </div>
          {target.status ? <Badge tone="danger">{target.status}</Badge> : null}
        </div>

        {/* Previous Block / Restriction Details */}
        <div className="space-y-2 border border-socialx-border bg-black/30 p-3.5 text-xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Active Restriction Record</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <span className="text-zinc-500">Previous reason:</span>
              <p className="mt-0.5 text-zinc-200">{active?.reason ?? target.suspensionReason ?? "Not recorded"}</p>
            </div>
            <div>
              <span className="text-zinc-500">Applied by:</span>
              <p className="mt-0.5 text-zinc-200">{active?.adminEmail ?? "Administrator"}</p>
            </div>
            <div>
              <span className="text-zinc-500">Applied at:</span>
              <p className="mt-0.5 text-zinc-200">{active?.startsAt ? formatDate(active.startsAt) : "—"}</p>
            </div>
            <div>
              <span className="text-zinc-500">Scheduled expiry:</span>
              <p className="mt-0.5 text-zinc-200">
                {active?.isPermanent ? "Permanent" : active?.expiresAt ? formatDate(active.expiresAt) : target.suspendedUntil ? formatDate(target.suspendedUntil) : "Indefinite"}
              </p>
            </div>
          </div>
          {(target.restrictedFeatures?.length ?? 0) > 0 ? (
            <div className="pt-1">
              <span className="text-zinc-500">Restricted features:</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {target.restrictedFeatures!.map((f) => (
                  <Badge key={f} tone="warning">{f.replace(/_/g, " ")}</Badge>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Unblock reason</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="e.g. Appeal approved / temporary hold cleared"
            className="mt-1.5 w-full border border-socialx-border bg-black px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-socialx-red focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Internal note (optional)</span>
          <Input value={internalNote} onChange={setInternalNote} placeholder="Reference ticket or review notes…" className="mt-1" />
        </label>

        <p className="flex items-start gap-2 border border-amber-500/30 bg-amber-500/[0.07] px-3 py-2 text-[11px] text-amber-200">
          <IconAlert size={13} className="mt-0.5 shrink-0" />
          Restores account access and removes active feature restrictions. Content independently removed by moderation will NOT be automatically restored.
        </p>

        <div className="flex justify-end gap-2 border-t border-socialx-border pt-3">
          <Button variant="subtle" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={() => void confirmUnblock()}>
            <IconUserCheck size={14} />
            {busy ? "Restoring on SocialX…" : "Confirm Unblock Account"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function AccountUnblockModal(props: Parameters<typeof AccountUnblockInner>[0]) {
  if (!props.target) return null;
  return <AccountUnblockInner key={props.target.id} {...props} />;
}
