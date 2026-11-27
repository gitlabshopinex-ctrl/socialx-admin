"use client";

import { useState } from "react";
import { AdminApiError, adminFetch, formatDate, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, PageHeader, Skeleton, Toggle, useToast } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { PlatformSettingsSchema, type PlatformSettings } from "@/contracts/api";

type FeatureKey =
  | "registrationEnabled"
  | "postsEnabled"
  | "photoUploadsEnabled"
  | "videoUploadsEnabled"
  | "shortsEnabled"
  | "storiesEnabled"
  | "commentsEnabled"
  | "likesEnabled"
  | "sharingEnabled"
  | "messagingEnabled"
  | "notificationsEnabled";

const FEATURES: { key: FeatureKey; label: string; description: string; highImpact: boolean }[] = [
  { key: "registrationEnabled", label: "User registration", description: "New SocialX sign-ups.", highImpact: true },
  { key: "postsEnabled", label: "Post creation", description: "Creating new posts across the platform.", highImpact: true },
  { key: "photoUploadsEnabled", label: "Photo uploads", description: "Uploading photos to posts and profiles.", highImpact: true },
  { key: "videoUploadsEnabled", label: "Video uploads", description: "Uploading long-form video.", highImpact: true },
  { key: "shortsEnabled", label: "Shorts uploads", description: "Uploading vertical short videos.", highImpact: true },
  { key: "storiesEnabled", label: "Stories", description: "Creating and viewing ephemeral stories.", highImpact: true },
  { key: "commentsEnabled", label: "Comments", description: "Commenting on posts.", highImpact: true },
  { key: "likesEnabled", label: "Likes", description: "Liking posts and comments.", highImpact: false },
  { key: "sharingEnabled", label: "Sharing", description: "Re-sharing and share sheets.", highImpact: false },
  { key: "messagingEnabled", label: "Messaging", description: "Direct messages between SocialX users.", highImpact: true },
  { key: "notificationsEnabled", label: "Notifications", description: "Push and in-app notifications.", highImpact: true },
];

export default function SettingsPage() {
  const session = useSession();
  const toast = useToast();
  const resource = useResource<PlatformSettings>({ path: "/admin-api/socialx/settings", schema: PlatformSettingsSchema });
  const [draftOverride, setDraft] = useState<PlatformSettings | null>(null);
  const [pending, setPending] = useState<{ key: string; label: string; next: boolean; highImpact: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lockdownOpen, setLockdownOpen] = useState(false);
  const [lockdownReason, setLockdownReason] = useState("");
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");

  const settings = resource.data;

  const draft = draftOverride ?? settings ?? null;

  const canWriteFeatures = session.permissions.includes("features:write");
  const canWriteSettings = session.permissions.includes("settings:write");
  const canExecuteEmergency = session.permissions.includes("emergency:execute");

  async function patch(body: Record<string, unknown>, successTitle: string) {
    setBusy(true);
    try {
      const result = await adminFetch<{ effect?: { settings?: PlatformSettings } }>("/admin-api/socialx/settings", {
        method: "PATCH",
        body,
      });
      // Refresh from SocialX after a confirmed success before updating the UI.
      const applied = result.effect?.settings;
      if (applied) setDraft(applied);
      await resource.refresh();
      toast.push({ tone: "success", title: successTitle, description: "SocialX confirmed and persisted the change." });
    } catch (error) {
      const message = error instanceof AdminApiError ? error.message : error instanceof Error ? error.message : "Unknown error";
      toast.push({ tone: "error", title: "SocialX rejected the change", description: message });
      setDraft(null);
    } finally {
      setBusy(false);
      setPending(null);
      setLockdownOpen(false);
      setMaintenanceOpen(false);
    }
  }

  function requestFeatureToggle(key: FeatureKey, label: string, highImpact: boolean, next: boolean) {
    if (!canWriteFeatures) {
      toast.push({ tone: "error", title: "Not permitted", description: `Your role (${session.role}) cannot change SocialX feature switches.` });
      return;
    }
    setPending({ key, label, next, highImpact });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Global control center"
        description="Feature switches are enforced by the SocialX backend. Turning one off changes behaviour for every SocialX user."
        actions={
          <>
            <Badge tone={canWriteFeatures ? "success" : "danger"}>
              {canWriteFeatures ? "feature:write granted" : "read only"}
            </Badge>
            <Button size="sm" variant="subtle" onClick={() => resource.refresh()} disabled={resource.refreshing}>
              {resource.refreshing ? "Refreshing…" : "Reload from SocialX"}
            </Button>
          </>
        }
      />

      {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

      {resource.loading && !draft ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full" />
          ))}
        </div>
      ) : null}

      {draft ? (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {FEATURES.map((feature) => {
              const enabled = Boolean(draft[feature.key]);
              return (
                <Toggle
                  key={feature.key}
                  label={feature.label}
                  description={feature.description}
                  checked={enabled}
                  disabled={!canWriteFeatures || busy}
                  onChange={(next) => requestFeatureToggle(feature.key, feature.label, feature.highImpact, next)}
                />
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Upload policy</h2>
                <Badge tone="neutral">enforced by SocialX</Badge>
              </div>
              <div className="mt-4 space-y-3">
                <label className="block text-xs uppercase tracking-wide text-zinc-500">
                  Max upload size (MB)
                  <Input
                    value={String(draft.maxUploadMb)}
                    onChange={(value) => setDraft({ ...draft, maxUploadMb: Number(value) || 0 })}
                    className="mt-1"
                    disabled={!canWriteSettings || busy}
                  />
                </label>
                <label className="block text-xs uppercase tracking-wide text-zinc-500">
                  Auto-moderation threshold ({draft.autoModerationThreshold})
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draft.autoModerationThreshold}
                    disabled={!canWriteSettings || busy}
                    onChange={(event) => setDraft({ ...draft, autoModerationThreshold: Number(event.target.value) })}
                    className="mt-2 w-full"
                  />
                </label>
                <Toggle
                  label="Auto-moderation"
                  description="Automatically queue content above the risk threshold."
                  checked={draft.autoModerationEnabled}
                  disabled={!canWriteFeatures || busy}
                  onChange={(next) => setDraft({ ...draft, autoModerationEnabled: next })}
                />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!canWriteSettings || busy}
                  onClick={() =>
                    void patch(
                      {
                        maxUploadMb: draft.maxUploadMb,
                        autoModerationThreshold: draft.autoModerationThreshold,
                        autoModerationEnabled: draft.autoModerationEnabled,
                      },
                      "Upload policy updated",
                    )
                  }
                >
                  Apply upload policy
                </Button>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Emergency controls</h2>
                <Badge tone={draft.emergencyLockdown ? "danger" : "success"}>
                  {draft.emergencyLockdown ? "LOCKDOWN ENGAGED" : "platform open"}
                </Badge>
              </div>
              <div className="mt-4 space-y-3">
                <Toggle
                  label="Maintenance mode"
                  description="Blocks every SocialX write operation, including administrative mutations."
                  tone="danger"
                  checked={draft.maintenanceMode}
                  disabled={!canWriteSettings || busy}
                  onChange={() => {
                    if (!canWriteSettings) return;
                    setMaintenanceMessage(draft.maintenanceMessage);
                    setMaintenanceOpen(true);
                  }}
                />
                <Toggle
                  label="Emergency lockdown"
                  description="Platform-wide kill switch. Only a Super Admin can lift it."
                  tone="danger"
                  checked={draft.emergencyLockdown}
                  disabled={!canExecuteEmergency || busy}
                  onChange={() => {
                    if (!canExecuteEmergency) return;
                    if (draft.emergencyLockdown) {
                      setPending({ key: "emergency", label: "Emergency lockdown", next: false, highImpact: true });
                    } else {
                      setLockdownReason("");
                      setLockdownOpen(true);
                    }
                  }}
                />
                {draft.lockdownReason ? (
                  <p className="rounded-md border border-socialx-red/40 bg-socialx-red/10 px-3 py-2 text-xs text-red-200">
                    Active lockdown reason: {draft.lockdownReason}
                  </p>
                ) : null}
                <p className="text-[11px] text-zinc-600">
                  Last updated {formatDate(draft.updatedAt)} by {draft.updatedBy ?? "unknown"}.
                </p>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      {/* feature switch confirmation */}
      {pending && pending.key !== "emergency" ? (
        <ConfirmDialog
          open
          busy={busy}
          tone={pending.next ? "default" : "danger"}
          title={`${pending.next ? "Enable" : "Disable"} ${pending.label.toLowerCase()} on SocialX?`}
          body={
            pending.next
              ? `SocialX will re-enable ${pending.label.toLowerCase()} for every account.`
              : `SocialX will refuse ${pending.label.toLowerCase()} for every account. The SocialX app will show the feature as unavailable until it is re-enabled.`
          }
          impact={pending.highImpact ? "This affects the entire SocialX user base immediately." : undefined}
          confirmLabel="Send to SocialX API"
          onCancel={() => setPending(null)}
          onConfirm={() =>
            void patch({ [pending.key]: pending.next }, `${pending.label} ${pending.next ? "enabled" : "disabled"}`)
          }
        />
      ) : null}

      {pending?.key === "emergency" ? (
        <ConfirmDialog
          open
          busy={busy}
          tone="default"
          title="Lift the emergency lockdown?"
          body="SocialX will resume accepting every permitted write operation."
          confirmLabel="Lift lockdown"
          onCancel={() => setPending(null)}
          onConfirm={() => void patch({ emergencyLockdown: false }, "Emergency lockdown lifted")}
        />
      ) : null}

      <ConfirmDialog
        open={lockdownOpen}
        busy={busy}
        tone="danger"
        title="Engage emergency lockdown?"
        body="Every SocialX write operation — posts, uploads, comments, messages and administrative mutations — will be refused by the platform API until the lockdown is lifted by a Super Admin."
        impact="This is the SocialX platform kill switch. It cannot be lifted by Admin or Moderator roles."
        confirmLabel="Engage lockdown"
        fields={[{ key: "reason", label: "Reason recorded by SocialX", type: "textarea", required: true }]}
        onCancel={() => setLockdownOpen(false)}
        onConfirm={(values) => {
          const reason = values.reason ?? lockdownReason;
          setLockdownReason(reason);
          void patch({ emergencyLockdown: true }, "Emergency lockdown engaged");
        }}
      />

      <ConfirmDialog
        open={maintenanceOpen}
        busy={busy}
        tone="danger"
        title="Toggle maintenance mode on SocialX?"
        body="The SocialX API will return 503 for all write operations while maintenance mode is engaged."
        confirmLabel={settings?.maintenanceMode ? "Disable maintenance mode" : "Enable maintenance mode"}
        fields={[{ key: "message", label: "Message shown in the SocialX app", type: "textarea" }]}
        onCancel={() => setMaintenanceOpen(false)}
        onConfirm={(values) => {
          const message = values.message ?? maintenanceMessage;
          setMaintenanceMessage(message);
          void patch(
            { maintenanceMode: !settings?.maintenanceMode, ...(message ? { maintenanceMessage: message } : {}) },
            "Maintenance mode updated",
          );
        }}
      />
    </div>
  );
}
