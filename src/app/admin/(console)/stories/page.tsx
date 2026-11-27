"use client";

import { ResourceView, type BulkAction, type ResourceAction } from "@/admin/resource-view";
import { formatDate, relativeTime } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { storiesPage, type SocialxStory } from "@/contracts/api";

export default function StoriesPage() {
  const session = useSession();

  const actions: ResourceAction<SocialxStory>[] = [
    {
      id: "remove",
      label: "Remove",
      tone: "danger",
      permission: "content:delete",
      confirm: (story) => ({
        title: "Remove story?",
        body: `SocialX will remove the story from every follower feed of @${story.author.username}.`,
        confirmLabel: "Remove story",
        fields: [{ key: "reason", label: "Reason", required: true }],
      }),
      request: (story, values) => ({
        method: "POST",
        path: `/admin-api/socialx/stories/${story.id}/remove`,
        body: { reason: values.reason ?? "Policy violation" },
      }),
      successMessage: () => "SocialX removed the story",
    },
  ];

  const bulk: BulkAction[] = [
    {
      id: "purge",
      label: "Purge expired",
      permission: "content:delete",
      confirm: {
        title: "Purge expired stories?",
        body: "SocialX will permanently delete expired stories older than 7 days and free the storage they occupy.",
        impact: "Affects every SocialX account with expired stories.",
        confirmLabel: "Purge via SocialX",
      },
      request: () => ({ method: "POST", path: "/admin-api/socialx/stories/purge-expired" }),
      successMessage: "Expired stories purged from SocialX storage",
    },
  ];

  return (
    <ResourceView<SocialxStory>
      session={session}
      title="Stories"
      description="Ephemeral SocialX stories with expiry and abuse flags."
      endpoint="/admin-api/socialx/stories"
      schema={storiesPage}
      searchPlaceholder="Search by author username…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "expired", label: "Expired" },
            { value: "removed", label: "Removed" },
          ],
        },
      ]}
      columns={[
        {
          key: "author",
          label: "Author",
          render: (story) => (
            <div>
              <p className="text-sm text-white">{story.author.displayName}</p>
              <p className="text-xs text-zinc-500">@{story.author.username}</p>
            </div>
          ),
        },
        { key: "caption", label: "Caption", render: (story) => <span className="text-xs text-zinc-400">{story.caption ?? "—"}</span> },
        {
          key: "status",
          label: "Status",
          render: (story) => (
            <Badge tone={story.status === "active" ? "success" : story.status === "removed" ? "danger" : "neutral"}>{story.status}</Badge>
          ),
        },
        { key: "viewCount", label: "Views", render: (story) => <span className="text-xs text-zinc-300">{story.viewCount.toLocaleString()}</span> },
        {
          key: "flagCount",
          label: "Flags",
          render: (story) => (story.flagCount > 0 ? <Badge tone="danger">{story.flagCount}</Badge> : <span className="text-xs text-zinc-600">0</span>),
        },
        { key: "expiresAt", label: "Expires", render: (story) => <span className="text-xs text-zinc-500">{relativeTime(story.expiresAt)}</span> },
        { key: "createdAt", label: "Created", render: (story) => <span className="text-xs text-zinc-500">{formatDate(story.createdAt)}</span> },
      ]}
      actions={actions}
      bulkActions={bulk}
      emptyMessage="No stories returned by SocialX."
      rowKey={(story) => story.id}
    />
  );
}
