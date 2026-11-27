"use client";

import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { postsPage, type SocialxPost } from "@/contracts/api";

function statusTone(status: string) {
  if (status === "published" || status === "approved") return "success" as const;
  if (status === "pending_review") return "warning" as const;
  return "danger" as const;
}

export default function PostsPage() {
  const session = useSession();

  const actions: ResourceAction<SocialxPost>[] = [
    {
      id: "approve",
      label: "Approve",
      tone: "primary",
      permission: "content:moderate",
      confirm: (post) => ({
        title: "Approve post?",
        body: `SocialX will publish "${post.caption.slice(0, 70)}" and notify the author.`,
        confirmLabel: "Approve via SocialX",
      }),
      request: (post) => ({
        method: "POST",
        path: `/admin-api/socialx/posts/${post.id}/moderate`,
        body: { action: "approve" },
      }),
      successMessage: () => "SocialX approved the post",
    },
    {
      id: "reject",
      label: "Reject",
      permission: "content:moderate",
      confirm: (post) => ({
        title: "Reject post?",
        body: `SocialX will mark "${post.caption.slice(0, 70)}" as rejected and warn the author.`,
        fields: [{ key: "note", label: "Moderation note (optional)", type: "textarea" }],
        confirmLabel: "Reject via SocialX",
      }),
      request: (post, values) => ({
        method: "POST",
        path: `/admin-api/socialx/posts/${post.id}/moderate`,
        body: { action: "reject", note: values.note },
      }),
      successMessage: () => "SocialX rejected the post",
    },
    {
      id: "remove",
      label: "Remove",
      tone: "danger",
      permission: "content:delete",
      confirm: (post) => ({
        title: "Remove post from SocialX?",
        body: `This removes "${post.caption.slice(0, 70)}" from every feed and deletes its ${post.commentCount} comments.`,
        impact: "Content becomes unavailable to all SocialX users immediately.",
        confirmLabel: "Remove content",
        fields: [{ key: "reason", label: "Removal reason (kept in the audit trail)", type: "textarea", required: true }],
      }),
      request: (post, values) => ({
        method: "POST",
        path: `/admin-api/socialx/posts/${post.id}/remove`,
        body: { reason: values.reason ?? "Community guidelines violation" },
      }),
      successMessage: () => "SocialX removed the post",
    },
    {
      id: "restore",
      label: "Restore",
      permission: "content:restore",
      confirm: () => ({
        title: "Restore removed post?",
        body: "SocialX will return the post to the author's profile and feeds.",
        confirmLabel: "Restore post",
      }),
      request: (post) => ({ method: "POST", path: `/admin-api/socialx/posts/${post.id}/restore` }),
      successMessage: () => "SocialX restored the post",
    },
  ];

  return (
    <ResourceView<SocialxPost>
      session={session}
      title="Posts"
      description="Every SocialX post with its moderation state. Approvals, rejections and removals are applied by SocialX."
      endpoint="/admin-api/socialx/posts"
      schema={postsPage}
      searchPlaceholder="Search caption…"
      filters={[
        {
          key: "status",
          label: "status",
          options: [
            { value: "all", label: "All" },
            { value: "published", label: "Published" },
            { value: "pending_review", label: "Pending review" },
            { value: "approved", label: "Approved" },
            { value: "rejected", label: "Rejected" },
            { value: "removed", label: "Removed" },
          ],
        },
        {
          key: "type",
          label: "type",
          options: [
            { value: "all", label: "All" },
            { value: "text", label: "Text" },
            { value: "photo", label: "Photo" },
            { value: "video", label: "Video" },
            { value: "short", label: "Short" },
          ],
        },
      ]}
      columns={[
        {
          key: "caption",
          label: "Post",
          render: (post) => (
            <div className="max-w-sm">
              <p className="truncate text-sm text-white">{post.caption || "(no caption)"}</p>
              <p className="mt-1 text-xs text-zinc-500">
                @{post.author.username} · {post.type}
              </p>
            </div>
          ),
        },
        { key: "status", label: "Status", render: (post) => <Badge tone={statusTone(post.status)}>{post.status.replace("_", " ")}</Badge> },
        {
          key: "moderationScore",
          label: "Risk",
          render: (post) => <Badge tone={post.moderationScore > 70 ? "danger" : post.moderationScore > 40 ? "warning" : "neutral"}>{post.moderationScore}</Badge>,
        },
        {
          key: "engagement",
          label: "Engagement",
          render: (post) => (
            <span className="text-xs text-zinc-400">
              {post.likeCount} likes · {post.commentCount} comments · {post.viewCount} views
            </span>
          ),
        },
        { key: "createdAt", label: "Created", render: (post) => <span className="text-xs text-zinc-500">{formatDate(post.createdAt)}</span> },
      ]}
      actions={actions}
      emptyMessage="No posts returned by SocialX for this filter."
      rowKey={(post) => post.id}
    />
  );
}
