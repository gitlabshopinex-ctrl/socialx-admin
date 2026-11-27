"use client";

import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatBytes, formatDate } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { mediaPage, type SocialxMedia } from "@/contracts/api";

export default function MediaPage() {
  const session = useSession();

  const actions: ResourceAction<SocialxMedia>[] = [
    {
      id: "remove",
      label: "Remove",
      tone: "danger",
      permission: "content:delete",
      confirm: (media) => ({
        title: `Remove this ${media.kind}?`,
        body: `SocialX will mark the ${media.kind} (${formatBytes(media.sizeBytes)}) as removed, reclaim the storage bytes and remove any post that depends on it.`,
        impact: `Storage reclaimed: ${formatBytes(media.sizeBytes)}`,
        confirmLabel: "Remove media",
        fields: [{ key: "reason", label: "Reason", type: "textarea", required: true }],
      }),
      request: (media, values) => ({
        method: "POST",
        path: `/admin-api/socialx/media/${media.id}/remove`,
        body: { reason: values.reason ?? "Policy violation" },
      }),
      successMessage: () => "SocialX removed the media object",
    },
  ];

  return (
    <ResourceView<SocialxMedia>
      session={session}
      title="Photos & videos"
      description="SocialX media library including shorts. Removal reclaims storage on the SocialX side."
      endpoint="/admin-api/socialx/media"
      schema={mediaPage}
      searchPlaceholder="Search by owner username…"
      filters={[
        {
          key: "kind",
          label: "kind",
          options: [
            { value: "all", label: "All media" },
            { value: "photo", label: "Photos" },
            { value: "video", label: "Videos" },
            { value: "short", label: "Shorts" },
            { value: "audio", label: "Audio" },
          ],
        },
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "ready", label: "Ready" },
            { value: "processing", label: "Processing" },
            { value: "blocked", label: "Blocked" },
            { value: "removed", label: "Removed" },
          ],
        },
      ]}
      columns={[
        {
          key: "media",
          label: "Media",
          render: (media) => (
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-socialx-border bg-black text-[10px] uppercase text-zinc-400">
                {media.kind}
              </span>
              <div>
                <p className="truncate text-xs text-zinc-300">{media.mimeType}</p>
                <p className="text-xs text-zinc-500">@{media.owner.username}</p>
              </div>
            </div>
          ),
        },
        { key: "kind", label: "Type", render: (media) => <Badge tone="neutral">{media.kind}</Badge> },
        { key: "sizeBytes", label: "Size", render: (media) => <span className="text-xs text-zinc-300">{formatBytes(media.sizeBytes)}</span> },
        {
          key: "durationSeconds",
          label: "Duration",
          render: (media) => <span className="text-xs text-zinc-500">{media.durationSeconds ? `${media.durationSeconds}s` : "—"}</span>,
        },
        {
          key: "status",
          label: "Status",
          render: (media) => (
            <Badge tone={media.status === "ready" ? "success" : media.status === "removed" ? "danger" : "warning"}>{media.status}</Badge>
          ),
        },
        { key: "createdAt", label: "Uploaded", render: (media) => <span className="text-xs text-zinc-500">{formatDate(media.createdAt)}</span> },
      ]}
      actions={actions}
      emptyMessage="No media objects returned by SocialX."
      rowKey={(media) => media.id}
    />
  );
}
