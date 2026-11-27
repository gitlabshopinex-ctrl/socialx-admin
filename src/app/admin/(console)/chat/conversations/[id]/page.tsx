"use client";

import { use } from "react";
import Link from "next/link";
import { PageHeader } from "@/admin/ui";
import { ConversationViewer } from "@/admin/components/conversation-viewer";
import { IconChevron, IconThreads } from "@/admin/components/icons";

export default function ConversationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/chat/conversations" className="inline-flex items-center gap-1.5 text-xs text-zinc-500 transition hover:text-white">
          <span className="rotate-180"><IconChevron size={12} /></span> Back to conversations
        </Link>
        <Link
          href={`/admin/chat/all?conversation=${id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-socialx-border px-3 py-1.5 text-xs text-zinc-300 transition hover:border-socialx-red hover:text-white"
        >
          <IconThreads size={13} /> Open in All Conversations Workspace
        </Link>
      </div>

      <PageHeader
        title="Conversation Viewer"
        description="Complete conversation details, participants, group membership history, reports, and audited Super Admin message timeline."
      />

      <ConversationViewer key={id} conversationId={id} />
    </div>
  );
}
