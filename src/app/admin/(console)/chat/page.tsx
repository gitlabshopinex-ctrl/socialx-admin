"use client";

import { useState } from "react";
import Link from "next/link";
import { useResource } from "@/admin/api";
import { Badge, Button, Card, ErrorState, PageHeader, StatCard } from "@/admin/ui";
import {
  AreaChart, BarChart, BreakdownList, DateRangePicker, Section, StatusDot,
} from "@/admin/components/ui-pro";
import {
  IconActivity, IconAlert, IconChat, IconChatAccounts, IconGroup, IconLock,
  IconMessageFlag, IconRefresh, IconShield, IconThreads,
} from "@/admin/components/icons";
import { ChatOverviewSchema, type ChatOverview } from "@/contracts/chat";

export default function ChatOverviewPage() {
  const [range, setRange] = useState({ range: "30d", from: "", to: "" });
  const resource = useResource<ChatOverview>({
    path: "/admin-api/socialx/chat/overview",
    query: {
      range: range.range,
      from: range.range === "custom" ? range.from : undefined,
      to: range.range === "custom" ? range.to : undefined,
    },
    schema: ChatOverviewSchema,
    pollMs: 30000,
  });
  const data = resource.data;
  const t = data?.totals;
  const loading = resource.loading;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chat Control Center"
        description="Live messaging statistics from the SocialX platform API. Private conversations remain metadata-only."
        actions={
          <>
            <Link href="/admin/chat/reports" className="rounded-lg border border-socialx-border px-3 py-2 text-xs text-zinc-300 transition hover:border-socialx-red hover:text-white">
              Review reports
            </Link>
            <Button size="sm" variant="subtle" onClick={() => resource.refresh()} disabled={resource.refreshing}>
              <IconRefresh size={13} />
              {resource.refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangePicker
          value={range.range}
          from={range.from}
          to={range.to}
          onChange={(next) => setRange({ range: next.range, from: next.from ?? "", to: next.to ?? "" })}
        />
        {data ? (
          <span className="text-[11px] text-zinc-600">
            {data.range.days} day window · synced {resource.lastUpdated ? new Date(resource.lastUpdated).toLocaleTimeString() : "—"}
          </span>
        ) : null}
      </div>

      {resource.error ? <ErrorState error={resource.error} onRetry={() => resource.refresh()} /> : null}

      {data && (!data.health.messagingEnabled || data.health.activeGlobalRestriction) ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] px-4 py-3 text-xs text-amber-200">
          <IconAlert size={14} />
          Messaging is currently disabled platform-wide. Manage this in Chat Settings or Chat Restrictions.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Chat-enabled accounts" value={t?.chatEnabledAccounts ?? 0} hint={`${t?.accountsWithConversations ?? 0} have conversations`} loading={loading} icon={<IconChatAccounts size={16} />} />
        <StatCard label="Individual chats" value={t?.individualConversations ?? 0} hint={`${t?.newConversationsInRange ?? 0} new in range`} loading={loading} icon={<IconThreads size={16} />} />
        <StatCard label="Group chats" value={t?.groupConversations ?? 0} hint={`${t?.activeConversations ?? 0} active this week`} loading={loading} icon={<IconGroup size={16} />} />
        <StatCard label="Messages sent" value={t?.messagesTotal ?? 0} hint={`${t?.messagesToday ?? 0} today · ${t?.messagesInRange ?? 0} in range`} loading={loading} icon={<IconChat size={16} />} />
        <StatCard label="Reported messages" value={t?.reportedMessages ?? 0} tone="warning" hint={`${t?.pendingReports ?? 0} awaiting review`} loading={loading} icon={<IconMessageFlag size={16} />} />
        <StatCard label="Restricted accounts" value={t?.restrictedAccounts ?? 0} tone={(t?.restrictedAccounts ?? 0) > 0 ? "danger" : "default"} hint="Messaging limited or disabled" loading={loading} icon={<IconLock size={16} />} />
        <StatCard label="Failed deliveries" value={t?.failedDeliveries ?? 0} tone={(t?.failedDeliveries ?? 0) > 0 ? "warning" : "default"} hint="Reported by SocialX delivery pipeline" loading={loading} icon={<IconAlert size={16} />} />
        <StatCard label="Removed messages" value={t?.removedMessages ?? 0} hint="Moderation records retained" loading={loading} icon={<IconShield size={16} />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Daily messaging activity" hint="Messages sent per day inside the selected range." >
          <BarChart data={data?.series.daily ?? []} />
        </Section>
        <Section title="Weekly messaging activity" hint="Aggregated by ISO week over the last 12 weeks.">
          <BarChart data={data?.series.weekly ?? []} />
        </Section>
        <Section title="Monthly messaging activity" hint="Aggregated by calendar month over the last year.">
          <BarChart data={data?.series.monthly ?? []} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="New conversations" hint="Conversations created per day in range.">
          <AreaChart data={data?.series.newConversations ?? []} />
        </Section>
        <Section title="Reported messages" hint="Reports raised per day in range.">
          <AreaChart data={data?.series.reportedMessages ?? []} />
        </Section>
        <Section title="Chat account growth" hint="New chat-enabled accounts per day in range.">
          <AreaChart data={data?.series.accountGrowth ?? []} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Reports by category">
          <BreakdownList data={(data?.reportBreakdown ?? []).map((entry) => ({ label: entry.category, count: entry.count }))} />
        </Section>
        <Section title="Report pipeline">
          <BreakdownList data={(data?.statusBreakdown ?? []).map((entry) => ({ label: entry.status, count: entry.count }))} />
        </Section>
        <Section title="Chat platform health">
          <div className="space-y-3 px-5 py-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">Global messaging</span>
              <StatusDot tone={data?.health.messagingEnabled ? "success" : "danger"} label={data?.health.messagingEnabled ? "Enabled" : "Disabled"} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">Individual chats</span>
              <StatusDot tone={data?.health.individualEnabled ? "success" : "danger"} label={data?.health.individualEnabled ? "Enabled" : "Disabled"} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">Group chats</span>
              <StatusDot tone={data?.health.groupEnabled ? "success" : "danger"} label={data?.health.groupEnabled ? "Enabled" : "Disabled"} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-500">End-to-end encryption</span>
              <Badge tone={data?.health.encryptionEnabled ? "success" : "neutral"}>
                {data?.health.encryptionEnabled ? "On" : "Off"}
              </Badge>
            </div>
            <p className="rounded-md border border-socialx-border bg-black/40 px-3 py-2 text-[11px] leading-relaxed text-zinc-500">
              Encrypted conversations are never readable by administrators — SocialX exposes no backdoor.
            </p>
            <Link href="/admin/chat/settings" className="inline-flex items-center gap-1.5 text-xs text-socialx-red hover:underline">
              <IconActivity size={12} /> Manage chat settings
            </Link>
          </div>
        </Section>
      </div>
    </div>
  );
}
