"use client";

import { useState } from "react";
import { ResourceView, type ResourceAction } from "@/admin/resource-view";
import { formatDate } from "@/admin/api";
import { Badge, Button } from "@/admin/ui";
import { AccountEnforcementModal, type TargetAccountRef } from "@/admin/components/account-actions-modal";
import { IconBan } from "@/admin/components/icons";
import { useSession } from "@/admin/components/session-context";
import { postsPage, type SocialxPost } from "@/contracts/api";

export default function ModerationPage() {
  const session = useSession();
  const [blockTarget, setBlockTarget] = useState<TargetAccountRef | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const canBlock = session.permissions.includes("accounts:block");

  const actions: ResourceAction<SocialxPost>[] = [
    {
      id: "approve",
      label: "Approve",
      tone: "primary",
      permission: "moderation:decide",
      confirm: (post) => ({
        title: "Approve queued content?",
        body: `SocialX will publish "${post.caption.slice(0, 70)}" and clear it from the queue.`,
        confirmLabel: "Approve",
      }),
      request: (post) => ({ method: "POST", path: `/admin-api/socialx/posts/${post.id}/moderate`, body: { action: "approve" } }),
      successMessage: () => "SocialX approved the content",
    },
    {
      id: "reject",
      label: "Reject",
      tone: "danger",
      permission: "moderation:decide",
      confirm: (post) => ({
        title: "Reject queued content?",
        body: `SocialX will reject "${post.caption.slice(0, 70)}" and notify the author with your note.`,
        fields: [{ key: "note", label: "Moderation note", type: "textarea", required: true }],
        confirmLabel: "Reject",
      }),
      request: (post, values) => ({
        method: "POST",
        path: `/admin-api/socialx/posts/${post.id}/moderate`,
        body: { action: "reject", note: values.note },
      }),
      successMessage: () => "SocialX rejected the content",
    },
  ];

  return (
    <>
    <ResourceView<SocialxPost>
      key={refreshKey}
      session={session}
      title="Moderation queue"
      description="Content ranked by SocialX's auto-moderation score. Decisions are applied by the SocialX moderation pipeline."
      endpoint="/admin-api/socialx/moderation/queue"
      schema={postsPage}
      searchPlaceholder="Search queued captions…"
      defaultQuery={{ minScore: 40 }}
      filters={[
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
          label: "Content",
          render: (post) => (
            <div className="max-w-sm">
              <p className="truncate text-sm text-white">{post.caption || "(no caption)"}</p>
              <p className="mt-1 text-xs text-zinc-500">
                @{post.author.username} · {post.type}
              </p>
            </div>
          ),
        },
        {
          key: "moderationScore",
          label: "Risk score",
          render: (post) => (
            <Badge tone={post.moderationScore >= 80 ? "danger" : post.moderationScore >= 50 ? "warning" : "neutral"}>
              {post.moderationScore}
            </Badge>
          ),
        },
        { key: "status", label: "State", render: (post) => <Badge tone="warning">{post.status.replace("_", " ")}</Badge> },
        { key: "isSensitive", label: "Sensitive", render: (post) => (post.isSensitive ? <Badge tone="danger">sensitive</Badge> : <span className="text-xs text-zinc-600">no</span>) },
        {
          key: "engagement",
          label: "Engagement",
          render: (post) => <span className="text-xs text-zinc-400">{post.likeCount} likes · {post.commentCount} comments</span>,
        },
        { key: "createdAt", label: "Created", render: (post) => <span className="text-xs text-zinc-500">{formatDate(post.createdAt)}</span> },
        {
          key: "blockAuthor",
          label: "Author",
          render: (post) =>
            canBlock ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  setBlockTarget({
                    id: post.author.id,
                    username: post.author.username,
                    displayName: post.author.displayName,
                  })
                }
              >
                <IconBan size={12} /> Block Account
              </Button>
            ) : (
              <span className="text-xs text-zinc-600">—</span>
            ),
        },
      ]}
      actions={actions}
      emptyMessage="Moderation queue is clear."
      rowKey={(post) => post.id}
    />
    <AccountEnforcementModal
      target={blockTarget}
      initialMode="block"
      onClose={() => setBlockTarget(null)}
      onSuccess={() => setRefreshKey((k) => k + 1)}
    />
    </>
  );
}
