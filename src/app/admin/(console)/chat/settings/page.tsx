"use client";

import { useState } from "react";
import { AdminApiError, adminFetch, formatDate, useResource } from "@/admin/api";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, PageHeader, Skeleton, Toggle, useToast } from "@/admin/ui";
import { InfoHint, Section } from "@/admin/components/ui-pro";
import { IconLock, IconShield } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { ChatSettingsSchema, type ChatSettings } from "@/contracts/chat";

type BoolKey =
  | "messagingEnabled" | "individualEnabled" | "groupEnabled" | "attachmentsEnabled"
  | "spamProtectionEnabled" | "reportsEnabled" | "notificationsEnabled" | "encryptionEnabled";

const SWITCHES: { key: BoolKey; label: string; description: string; highImpact: boolean }[] = [
  { key: "messagingEnabled", label: "Global messaging", description: "Master switch for all chat on SocialX.", highImpact: true },
  { key: "individualEnabled", label: "Individual messaging", description: "One-to-one direct conversations.", highImpact: true },
  { key: "groupEnabled", label: "Group messaging", description: "Group chats and group creation.", highImpact: true },
  { key: "attachmentsEnabled", label: "Message attachments", description: "Sending files and media in chat.", highImpact: true },
  { key: "spamProtectionEnabled", label: "Spam protection", description: "Score messages and flag likely spam.", highImpact: false },
  { key: "reportsEnabled", label: "Message reporting", description: "Allow users to report messages.", highImpact: true },
  { key: "notificationsEnabled", label: "Chat notifications", description: "Push and in-app chat notifications.", highImpact: false },
  { key: "encryptionEnabled", label: "End-to-end encryption", description: "New conversations are encrypted; admins cannot read them.", highImpact: true },
];

export default function ChatSettingsPage() {
  const session = useSession();
  const toast = useToast();
  const resource = useResource<ChatSettings>({ path: "/admin-api/socialx/chat/settings", schema: ChatSettingsSchema });
  const [draftOverride, setDraft] = useState<ChatSettings | null>(null);
  const [pending, setPending] = useState<{ key: BoolKey; label: string; next: boolean; highImpact: boolean } | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const canWrite = session.permissions.includes("chat:settings:write");

  const draft = draftOverride ?? resource.data ?? null;

  async function patch(body: Record<string, unknown>, title: string) {
    setBusy(true);
    try {
      const result = await adminFetch<{ effect?: { settings?: ChatSettings } }>("/admin-api/socialx/chat/settings", {
        method: "PATCH",
        body,
      });
      if (result.effect?.settings) setDraft(result.effect.settings);
      await resource.refresh();
      toast.push({ tone: "success", title, description: "SocialX confirmed and persisted the change." });
    } catch (error) {
      toast.push({ tone: "error", title: "SocialX rejected the change", description: error instanceof AdminApiError ? error.message : "Unknown error" });
      setDraft(null);
    } finally {
      setBusy(false);
      setPending(null);
      setPolicyOpen(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chat Settings"
        description="Every switch here is persisted and enforced by the SocialX backend — there are no frontend-only controls."
        actions={
          <>
            <Badge tone={canWrite ? "success" : "warning"}>{canWrite ? "write access" : "read only"}</Badge>
            <Button size="sm" variant="subtle" onClick={() => resource.refresh()} disabled={resource.refreshing}>
              {resource.refreshing ? "Refreshing…" : "Reload from SocialX"}
            </Button>
          </>
        }
      />

      {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

      {resource.loading && !draft ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-16 w-full" />)}
        </div>
      ) : null}

      {draft ? (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {SWITCHES.map((item) => (
              <Toggle
                key={item.key}
                label={item.label}
                description={item.description}
                checked={Boolean(draft[item.key])}
                tone={item.key === "encryptionEnabled" ? "default" : "danger"}
                disabled={!canWrite || busy}
                onChange={(next) => {
                  if (!canWrite) return;
                  setPending({ key: item.key, label: item.label, next, highImpact: item.highImpact });
                }}
              />
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Attachment policy" hint="Enforced by SocialX when a message attachment is uploaded.">
              <div className="space-y-4 px-5 py-4">
                <label className="block">
                  <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-zinc-500">
                    Maximum attachment size (MB) <InfoHint label="SocialX rejects larger uploads." />
                  </span>
                  <Input
                    value={String(draft.maxAttachmentMb)}
                    onChange={(value) => setDraft({ ...draft, maxAttachmentMb: Number(value) || 0 })}
                    className="mt-1.5"
                    disabled={!canWrite || busy}
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wide text-zinc-500">Allowed file types (comma separated MIME types)</span>
                  <textarea
                    value={draft.allowedFileTypes}
                    rows={3}
                    disabled={!canWrite || busy}
                    onChange={(event) => setDraft({ ...draft, allowedFileTypes: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-socialx-border bg-black px-3 py-2 font-mono text-xs text-zinc-200 focus:border-socialx-red focus:outline-none disabled:opacity-50"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {draft.allowedFileTypes.split(",").map((type) => type.trim()).filter(Boolean).map((type) => (
                    <Badge key={type} tone="neutral">{type}</Badge>
                  ))}
                </div>
              </div>
            </Section>

            <Section title="Rate limits & spam protection" hint="Applied by the SocialX messaging pipeline.">
              <div className="space-y-4 px-5 py-4">
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wide text-zinc-500">Messages per minute per account</span>
                  <Input
                    value={String(draft.messageRateLimitPerMinute)}
                    onChange={(value) => setDraft({ ...draft, messageRateLimitPerMinute: Number(value) || 0 })}
                    className="mt-1.5"
                    disabled={!canWrite || busy}
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wide text-zinc-500">
                    Spam threshold ({draft.spamThreshold})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={draft.spamThreshold}
                    disabled={!canWrite || busy}
                    onChange={(event) => setDraft({ ...draft, spamThreshold: Number(event.target.value) })}
                    className="mt-3 w-full"
                  />
                </label>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!canWrite || busy}
                  onClick={() => setPolicyOpen(true)}
                >
                  Save policy changes
                </Button>
              </div>
            </Section>
          </div>

          <Card className="flex items-start gap-3 p-5">
            <span className="mt-0.5 shrink-0 text-socialx-red"><IconShield size={16} /></span>
            <div>
              <p className="text-sm font-semibold text-white">Privacy & data access</p>
              <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-zinc-500">
                Private conversations are metadata-only for administrators. Message content can only be opened for a
                user-reported message, by a role holding <span className="font-mono text-zinc-400">chat:content:review</span>,
                with a written justification that is recorded alongside your administrator id, the conversation id and
                the message id. End-to-end encrypted conversations are never readable — SocialX exposes no backdoor.
                These practices must be disclosed to users in the SocialX privacy policy.
              </p>
              <p className="mt-2 text-[11px] text-zinc-600">
                Last updated {formatDate(draft.updatedAt)} by {draft.updatedBy ?? "unknown"}.
              </p>
            </div>
          </Card>
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(pending)}
        busy={busy}
        tone={pending?.next ? "default" : "danger"}
        title={`${pending?.next ? "Enable" : "Disable"} ${pending?.label.toLowerCase()}?`}
        body={
          pending?.next
            ? `SocialX will re-enable ${pending?.label.toLowerCase()} across the platform.`
            : `SocialX will refuse ${pending?.label.toLowerCase()} for every account until it is re-enabled.`
        }
        impact={pending?.highImpact ? "This affects the entire SocialX user base immediately." : undefined}
        confirmLabel="Send to SocialX API"
        onCancel={() => setPending(null)}
        onConfirm={() => pending && void patch({ [pending.key]: pending.next }, `${pending.label} ${pending.next ? "enabled" : "disabled"}`)}
      />

      <ConfirmDialog
        open={policyOpen}
        busy={busy}
        tone="default"
        title="Save chat policy to SocialX?"
        body="Attachment limits, allowed file types, rate limits and the spam threshold will be updated on the SocialX backend."
        confirmLabel="Save policy"
        onCancel={() => setPolicyOpen(false)}
        onConfirm={() =>
          draft && void patch(
            {
              maxAttachmentMb: draft.maxAttachmentMb,
              allowedFileTypes: draft.allowedFileTypes,
              messageRateLimitPerMinute: draft.messageRateLimitPerMinute,
              spamThreshold: draft.spamThreshold,
            },
            "Chat policy updated",
          )
        }
      />
    </div>
  );
}

void IconLock;
