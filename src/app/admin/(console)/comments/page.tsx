"use client";

import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { commentsPage, type SocialxComment } from "@/contracts/api";

export default function CommentsPage() {
  const session = useSession();

  const actions: ResourceAction<SocialxComment>[] = [
    {
      id: "hide",
      label: "Hide",
      permission: "comments:moderate",
      confirm: (comment) => ({
        title: "Hide comment?",
        body: `SocialX will hide this comment from the post "${comment.post.caption.slice(0, 60)}" without deleting it.`,
        confirmLabel: "Hide comment",
      }),
      request: (comment) => ({ method: "POST", path: `/admin-api/socialx/comments/${comment.id}/moderate`, body: { action: "hide" } }),
      successMessage: () => "SocialX hid the comment",
    },
    {
      id: "restore",
      label: "Restore",
      permission: "comments:moderate",
      confirm: () => ({
        title: "Restore comment?",
        body: "SocialX will make the comment visible again.",
        confirmLabel: "Restore comment",
      }),
      request: (comment) => ({ method: "POST", path: `/admin-api/socialx/comments/${comment.id}/moderate`, body: { action: "restore" } }),
      successMessage: () => "SocialX restored the comment",
    },
    {
      id: "remove",
      label: "Delete",
      tone: "danger",
      permission: "comments:moderate",
      confirm: (comment) => ({
        title: "Delete comment?",
        body: `SocialX will permanently delete this comment by @${comment.author.username}.`,
        confirmLabel: "Delete comment",
      }),
      request: (comment) => ({ method: "POST", path: `/admin-api/socialx/comments/${comment.id}/moderate`, body: { action: "remove" } }),
      successMessage: () => "SocialX deleted the comment",
    },
  ];

  return (
    <ResourceView<SocialxComment>
      session={session}
      title="Comments"
      description="Comment moderation on SocialX. Hiding and deletion are performed by the SocialX backend."
      endpoint="/admin-api/socialx/comments"
      schema={commentsPage}
      searchPlaceholder="Search comment text…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "visible", label: "Visible" },
            { value: "hidden", label: "Hidden" },
            { value: "removed", label: "Removed" },
          ],
        },
        {
          key: "flagged",
          label: "flagged",
          options: [
            { value: "all", label: "All" },
            { value: "true", label: "Flagged only" },
          ],
        },
      ]}
      columns={[
        {
          key: "body",
          label: "Comment",
          render: (comment) => (
            <div className="max-w-md">
              <p className="text-sm text-zinc-200">{comment.body}</p>
              <p className="mt-1 text-xs text-zinc-500">
                @{comment.author.username} on “{comment.post.caption.slice(0, 40)}…”
              </p>
            </div>
          ),
        },
        {
          key: "status",
          label: "Status",
          render: (comment) => (
            <Badge tone={comment.status === "visible" ? "success" : comment.status === "hidden" ? "warning" : "danger"}>
              {comment.status}
            </Badge>
          ),
        },
        {
          key: "flagged",
          label: "Flagged",
          render: (comment) => (comment.flagged ? <Badge tone="danger">flagged</Badge> : <span className="text-xs text-zinc-600">—</span>),
        },
        { key: "likeCount", label: "Likes", render: (comment) => <span className="text-xs text-zinc-300">{comment.likeCount}</span> },
        { key: "createdAt", label: "Posted", render: (comment) => <span className="text-xs text-zinc-500">{formatDate(comment.createdAt)}</span> },
      ]}
      actions={actions}
      emptyMessage="No comments returned by SocialX."
      rowKey={(comment) => comment.id}
    />
  );
}
