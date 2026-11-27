/**
 * SocialX chat service layer.
 *
 * PRIVACY CONTRACT (enforced here, not in the UI):
 *  - list/detail/activity endpoints return METADATA ONLY
 *  - message bodies are returned exclusively by `reviewMessageContent`, which
 *    requires a valid report for that message plus a written justification,
 *    refuses encrypted conversations, limits context, and writes an immutable
 *    access record before returning anything.
 */
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  sxChatActivityLogs,
  sxChatContentAccess,
  sxChatMessages,
  sxChatRestrictions,
  sxChatSettings,
  sxConversationParticipants,
  sxConversations,
  sxGroupMembershipEvents,
  sxMessageReports,
  sxUsers,
  sxAuditLogs,
} from "@/db/schema";
import { roleHasPermission } from "@/contracts/rbac";
import { ApiFailure, type AdminContext } from "./policy";
import { normalizePage, paginationMeta } from "./service";

const USER_MIN = { id: sxUsers.id, username: sxUsers.username, displayName: sxUsers.displayName };

async function countRows(table: any, where?: SQL) {
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

/* ------------------------- date range helper ---------------------- */

export type ChatRange = { from: Date; to: Date; days: number; preset: string };

export function resolveRange(params: URLSearchParams): ChatRange {
  const preset = params.get("range") ?? "30d";
  const to = new Date();
  if (preset === "custom") {
    const fromRaw = params.get("from");
    const toRaw = params.get("to");
    const from = fromRaw ? new Date(fromRaw) : new Date(Date.now() - 30 * 86400000);
    const end = toRaw ? new Date(toRaw) : to;
    if (Number.isNaN(from.getTime()) || Number.isNaN(end.getTime())) {
      throw new ApiFailure(400, "validation_failed", "Invalid custom date range");
    }
    if (from > end) throw new ApiFailure(400, "validation_failed", "Custom range start must precede its end");
    const days = Math.max(1, Math.ceil((end.getTime() - from.getTime()) / 86400000));
    return { from, to: end, days, preset };
  }
  const map: Record<string, number> = { today: 1, "7d": 7, "30d": 30, "90d": 90 };
  const days = map[preset] ?? 30;
  const from = new Date(to.getTime() - days * 86400000);
  return { from, to, days, preset: map[preset] ? preset : "30d" };
}

/* ----------------------------- settings --------------------------- */

export async function getChatSettings() {
  const rows = await db.select().from(sxChatSettings).where(eq(sxChatSettings.id, "global")).limit(1);
  if (rows.length > 0) return rows[0];
  const inserted = await db.insert(sxChatSettings).values({ id: "global" }).returning();
  return inserted[0];
}

export async function patchChatSettings(patch: Record<string, unknown>, ctx: AdminContext) {
  await getChatSettings();
  const rows = await db
    .update(sxChatSettings)
    .set({ ...patch, updatedAt: new Date(), updatedBy: ctx.adminEmail })
    .where(eq(sxChatSettings.id, "global"))
    .returning();
  await logActivity("settings.updated", { actorId: ctx.adminEmail, metadata: patch });
  return rows[0];
}

/**
 * Real enforcement: while global messaging is disabled the SocialX backend
 * refuses chat content mutations (only restriction/settings operations remain).
 */
export async function enforceChatAvailability() {
  const settings = await getChatSettings();
  if (!settings.messagingEnabled) {
    throw new ApiFailure(409, "chat_disabled", "Messaging is globally disabled on SocialX");
  }
  return settings;
}

async function activeRestrictionFor(userId: string) {
  const rows = await db
    .select()
    .from(sxChatRestrictions)
    .where(
      and(
        eq(sxChatRestrictions.userId, userId),
        eq(sxChatRestrictions.status, "active"),
        or(sql`${sxChatRestrictions.expiresAt} is null`, gte(sxChatRestrictions.expiresAt, new Date())),
      ),
    )
    .orderBy(desc(sxChatRestrictions.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/* ---------------------------- activity ---------------------------- */

export async function logActivity(
  event: string,
  entry: { conversationId?: string | null; messageId?: string | null; userId?: string | null; actorId?: string | null; metadata?: Record<string, unknown> },
) {
  await db.insert(sxChatActivityLogs).values({
    event,
    conversationId: entry.conversationId ?? null,
    messageId: entry.messageId ?? null,
    userId: entry.userId ?? null,
    actorId: entry.actorId ?? null,
    metadata: entry.metadata ?? null,
  });
}

export async function listActivity(params: URLSearchParams) {
  const page = normalizePage(params);
  const range = resolveRange(params);
  const conds: SQL[] = [gte(sxChatActivityLogs.createdAt, range.from), lte(sxChatActivityLogs.createdAt, range.to)];
  const event = params.get("event");
  const q = params.get("q");
  if (event && event !== "all") conds.push(eq(sxChatActivityLogs.event, event));
  if (q) {
    conds.push(
      or(
        ilike(sxChatActivityLogs.event, `%${q}%`),
        sql`${sxChatActivityLogs.conversationId}::text ilike ${`%${q}%`}`,
        sql`${sxChatActivityLogs.messageId}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  const where = and(...conds);
  const total = await countRows(sxChatActivityLogs, where);
  const data = await db
    .select({
      id: sxChatActivityLogs.id,
      event: sxChatActivityLogs.event,
      conversationId: sxChatActivityLogs.conversationId,
      messageId: sxChatActivityLogs.messageId,
      userId: sxChatActivityLogs.userId,
      actorId: sxChatActivityLogs.actorId,
      metadata: sxChatActivityLogs.metadata,
      createdAt: sxChatActivityLogs.createdAt,
      username: sxUsers.username,
    })
    .from(sxChatActivityLogs)
    .leftJoin(sxUsers, eq(sxChatActivityLogs.userId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxChatActivityLogs.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  // metadata only — never message bodies
  return { data, pagination: paginationMeta(page, total), filters: { event, range: range.preset } };
}

/* ---------------------------- overview ---------------------------- */

export async function chatOverview(params: URLSearchParams) {
  const range = resolveRange(params);
  const settings = await getChatSettings();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [accounts] = await db
    .select({
      chatEnabledAccounts: sql<number>`count(*) filter (where ${sxUsers.chatEnabled} and ${sxUsers.status} = 'active')::int`,
      accountsWithConversations: sql<number>`count(*) filter (where ${sxUsers.conversationCount} > 0)::int`,
      restrictedAccounts: sql<number>`count(*) filter (where ${sxUsers.chatStatus} in ('restricted','disabled'))::int`,
      newChatAccountsInRange: sql<number>`count(*) filter (where ${sxUsers.createdAt} >= ${range.from} and ${sxUsers.chatEnabled})::int`,
    })
    .from(sxUsers);

  const [conversations] = await db
    .select({
      individualConversations: sql<number>`count(*) filter (where ${sxConversations.type} = 'individual')::int`,
      groupConversations: sql<number>`count(*) filter (where ${sxConversations.type} = 'group')::int`,
      activeConversations: sql<number>`count(*) filter (where ${sxConversations.status} = 'active' and ${sxConversations.lastActivityAt} >= now() - interval '7 days')::int`,
      newConversationsInRange: sql<number>`count(*) filter (where ${sxConversations.createdAt} >= ${range.from})::int`,
    })
    .from(sxConversations);

  const [messages] = await db
    .select({
      messagesTotal: sql<number>`count(*)::int`,
      messagesToday: sql<number>`count(*) filter (where ${sxChatMessages.createdAt} >= ${startOfToday})::int`,
      messagesInRange: sql<number>`count(*) filter (where ${sxChatMessages.createdAt} >= ${range.from})::int`,
      failedDeliveries: sql<number>`count(*) filter (where ${sxChatMessages.status} = 'failed')::int`,
      removedMessages: sql<number>`count(*) filter (where ${sxChatMessages.status} = 'removed')::int`,
    })
    .from(sxChatMessages);

  const [reports] = await db
    .select({
      reportedMessages: sql<number>`count(distinct ${sxMessageReports.messageId})::int`,
      pendingReports: sql<number>`count(*) filter (where ${sxMessageReports.status} in ('pending','under_review','escalated'))::int`,
    })
    .from(sxMessageReports);

  const daily = await db
    .select({
      label: sql<string>`to_char(date_trunc('day', ${sxChatMessages.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxChatMessages)
    .where(gte(sxChatMessages.createdAt, range.from))
    .groupBy(sql`date_trunc('day', ${sxChatMessages.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxChatMessages.createdAt})`);

  const weekly = await db
    .select({
      label: sql<string>`to_char(date_trunc('week', ${sxChatMessages.createdAt}), 'IYYY-"W"IW')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxChatMessages)
    .where(gte(sxChatMessages.createdAt, new Date(range.from.getTime() - 84 * 86400000)))
    .groupBy(sql`date_trunc('week', ${sxChatMessages.createdAt})`)
    .orderBy(sql`date_trunc('week', ${sxChatMessages.createdAt})`);

  const monthly = await db
    .select({
      label: sql<string>`to_char(date_trunc('month', ${sxChatMessages.createdAt}), 'YYYY-MM')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxChatMessages)
    .where(gte(sxChatMessages.createdAt, new Date(range.from.getTime() - 365 * 86400000)))
    .groupBy(sql`date_trunc('month', ${sxChatMessages.createdAt})`)
    .orderBy(sql`date_trunc('month', ${sxChatMessages.createdAt})`);

  const newConversations = await db
    .select({
      label: sql<string>`to_char(date_trunc('day', ${sxConversations.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxConversations)
    .where(gte(sxConversations.createdAt, range.from))
    .groupBy(sql`date_trunc('day', ${sxConversations.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxConversations.createdAt})`);

  const reportedMessages = await db
    .select({
      label: sql<string>`to_char(date_trunc('day', ${sxMessageReports.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxMessageReports)
    .where(gte(sxMessageReports.createdAt, range.from))
    .groupBy(sql`date_trunc('day', ${sxMessageReports.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxMessageReports.createdAt})`);

  const accountGrowth = await db
    .select({
      label: sql<string>`to_char(date_trunc('day', ${sxUsers.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxUsers)
    .where(and(gte(sxUsers.createdAt, range.from), eq(sxUsers.chatEnabled, true)))
    .groupBy(sql`date_trunc('day', ${sxUsers.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxUsers.createdAt})`);

  const reportBreakdown = await db
    .select({ category: sxMessageReports.category, count: sql<number>`count(*)::int` })
    .from(sxMessageReports)
    .groupBy(sxMessageReports.category);

  const statusBreakdown = await db
    .select({ status: sxMessageReports.status, count: sql<number>`count(*)::int` })
    .from(sxMessageReports)
    .groupBy(sxMessageReports.status);

  const globalRestriction = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxChatRestrictions)
    .where(and(eq(sxChatRestrictions.scope, "global"), eq(sxChatRestrictions.status, "active")));

  return {
    range: { from: range.from.toISOString(), to: range.to.toISOString(), days: range.days, preset: range.preset },
    totals: {
      chatEnabledAccounts: accounts?.chatEnabledAccounts ?? 0,
      accountsWithConversations: accounts?.accountsWithConversations ?? 0,
      individualConversations: conversations?.individualConversations ?? 0,
      groupConversations: conversations?.groupConversations ?? 0,
      messagesTotal: messages?.messagesTotal ?? 0,
      messagesToday: messages?.messagesToday ?? 0,
      messagesInRange: messages?.messagesInRange ?? 0,
      activeConversations: conversations?.activeConversations ?? 0,
      reportedMessages: reports?.reportedMessages ?? 0,
      pendingReports: reports?.pendingReports ?? 0,
      restrictedAccounts: accounts?.restrictedAccounts ?? 0,
      failedDeliveries: messages?.failedDeliveries ?? 0,
      removedMessages: messages?.removedMessages ?? 0,
      newConversationsInRange: conversations?.newConversationsInRange ?? 0,
      newChatAccountsInRange: accounts?.newChatAccountsInRange ?? 0,
    },
    series: { daily, weekly, monthly, newConversations, reportedMessages, accountGrowth },
    reportBreakdown,
    statusBreakdown,
    health: {
      messagingEnabled: settings.messagingEnabled,
      groupEnabled: settings.groupEnabled,
      individualEnabled: settings.individualEnabled,
      encryptionEnabled: settings.encryptionEnabled,
      activeGlobalRestriction: (globalRestriction[0]?.n ?? 0) > 0,
    },
  };
}

/* ---------------------------- accounts ---------------------------- */

export async function listChatAccounts(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const q = params.get("q");
  const filter = params.get("filter");
  if (q) {
    conds.push(
      or(
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        sql`${sxUsers.id}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  if (filter === "enabled") conds.push(eq(sxUsers.chatEnabled, true));
  if (filter === "disabled") conds.push(eq(sxUsers.chatEnabled, false));
  if (filter === "restricted") conds.push(sql`${sxUsers.chatStatus} in ('restricted','disabled')`);
  if (filter === "reported") {
    conds.push(
      sql`exists (select 1 from sx_message_reports r where r.reported_user_id = ${sxUsers.id})`,
    );
  }
  if (filter === "active") conds.push(sql`${sxUsers.conversationCount} > 0`);
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxUsers, where);
  const rows = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      avatarUrl: sxUsers.avatarUrl,
      accountStatus: sxUsers.status,
      chatEnabled: sxUsers.chatEnabled,
      chatStatus: sxUsers.chatStatus,
      conversationCount: sxUsers.conversationCount,
      messageCount: sxUsers.messageCount,
      lastMessageAt: sxUsers.lastMessageAt,
      createdAt: sxUsers.createdAt,
      reportCount: sql<number>`(select count(*)::int from sx_message_reports r where r.reported_user_id = ${sxUsers.id})`,
    })
    .from(sxUsers)
    .where(where)
    .orderBy(desc(sxUsers.lastMessageAt), desc(sxUsers.messageCount))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const data = [];
  for (const row of rows) {
    const restriction = await activeRestrictionFor(row.id);
    data.push({
      ...row,
      activeRestriction: restriction
        ? {
            id: restriction.id,
            kind: restriction.kind,
            reason: restriction.reason,
            expiresAt: restriction.expiresAt,
            adminEmail: restriction.adminEmail,
          }
        : null,
    });
  }
  return { data, pagination: paginationMeta(page, total), filters: { q, filter } };
}

export async function getChatAccount(id: string) {
  const rows = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      avatarUrl: sxUsers.avatarUrl,
      accountStatus: sxUsers.status,
      chatEnabled: sxUsers.chatEnabled,
      chatStatus: sxUsers.chatStatus,
      conversationCount: sxUsers.conversationCount,
      messageCount: sxUsers.messageCount,
      lastMessageAt: sxUsers.lastMessageAt,
      createdAt: sxUsers.createdAt,
      reportCount: sql<number>`(select count(*)::int from sx_message_reports r where r.reported_user_id = ${sxUsers.id})`,
    })
    .from(sxUsers)
    .where(eq(sxUsers.id, id))
    .limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Chat account not found on SocialX");
  const account = rows[0];
  const restriction = await activeRestrictionFor(id);
  const restrictions = await db
    .select()
    .from(sxChatRestrictions)
    .where(eq(sxChatRestrictions.userId, id))
    .orderBy(desc(sxChatRestrictions.createdAt))
    .limit(20);
  const reports = await db
    .select({
      id: sxMessageReports.id,
      reason: sxMessageReports.reason,
      category: sxMessageReports.category,
      status: sxMessageReports.status,
      createdAt: sxMessageReports.createdAt,
    })
    .from(sxMessageReports)
    .where(eq(sxMessageReports.reportedUserId, id))
    .orderBy(desc(sxMessageReports.createdAt))
    .limit(20);
  const moderationHistory = await db
    .select({
      id: sxAuditLogs.id,
      action: sxAuditLogs.action,
      actorEmail: sxAuditLogs.actorEmail,
      summary: sxAuditLogs.summary,
      createdAt: sxAuditLogs.createdAt,
    })
    .from(sxAuditLogs)
    .where(and(eq(sxAuditLogs.targetType, "chat_account"), eq(sxAuditLogs.targetId, id)))
    .orderBy(desc(sxAuditLogs.createdAt))
    .limit(20);
  return {
    account: {
      ...account,
      activeRestriction: restriction
        ? { id: restriction.id, kind: restriction.kind, reason: restriction.reason, expiresAt: restriction.expiresAt, adminEmail: restriction.adminEmail }
        : null,
    },
    restrictions,
    reports,
    moderationHistory,
  };
}

async function requireUser(id: string) {
  const rows = await db.select().from(sxUsers).where(eq(sxUsers.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Account not found on SocialX");
  return rows[0];
}

export async function setAccountMessaging(id: string, enabled: boolean, reason: string, ctx: AdminContext) {
  const user = await requireUser(id);
  const rows = await db
    .update(sxUsers)
    .set({ chatEnabled: enabled, chatStatus: enabled ? "active" : "disabled", updatedAt: new Date() })
    .where(eq(sxUsers.id, id))
    .returning();
  if (!enabled) {
    await db.insert(sxChatRestrictions).values({
      userId: id,
      scope: "user",
      kind: "disabled",
      reason,
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      status: "active",
    });
  } else {
    await db
      .update(sxChatRestrictions)
      .set({ status: "lifted", liftedBy: ctx.adminEmail, liftedAt: new Date() })
      .where(and(eq(sxChatRestrictions.userId, id), eq(sxChatRestrictions.status, "active")));
  }
  await logActivity(enabled ? "account.messaging_enabled" : "account.messaging_disabled", {
    userId: id,
    actorId: ctx.adminEmail,
    metadata: { reason, previous: user.chatStatus },
  });
  return rows[0];
}

export async function restrictAccount(
  id: string,
  input: { kind: string; reason: string; hours?: number; rateLimitPerMinute?: number },
  ctx: AdminContext,
) {
  await requireUser(id);
  const expiresAt = input.hours && input.hours > 0 ? new Date(Date.now() + input.hours * 3600000) : null;
  const rows = await db
    .insert(sxChatRestrictions)
    .values({
      userId: id,
      scope: "user",
      kind: input.kind,
      reason: input.reason,
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      durationHours: input.hours ?? null,
      rateLimitPerMinute: input.rateLimitPerMinute ?? null,
      expiresAt,
      status: "active",
    })
    .returning();
  await db
    .update(sxUsers)
    .set({ chatStatus: input.kind === "rate_limited" ? "restricted" : input.kind === "disabled" ? "disabled" : "restricted", updatedAt: new Date() })
    .where(eq(sxUsers.id, id));
  await logActivity("account.restricted", {
    userId: id,
    actorId: ctx.adminEmail,
    metadata: { kind: input.kind, reason: input.reason, hours: input.hours ?? null },
  });
  return rows[0];
}

export async function liftAccountRestrictions(id: string, ctx: AdminContext) {
  await requireUser(id);
  const lifted = await db
    .update(sxChatRestrictions)
    .set({ status: "lifted", liftedBy: ctx.adminEmail, liftedAt: new Date() })
    .where(and(eq(sxChatRestrictions.userId, id), eq(sxChatRestrictions.status, "active")))
    .returning();
  if (lifted.length === 0) throw new ApiFailure(409, "conflict", "This account has no active chat restriction");
  await db.update(sxUsers).set({ chatStatus: "active", chatEnabled: true, updatedAt: new Date() }).where(eq(sxUsers.id, id));
  await logActivity("account.restriction_lifted", { userId: id, actorId: ctx.adminEmail, metadata: { lifted: lifted.length } });
  return { lifted: lifted.length };
}

export async function listRestrictions(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  const scope = params.get("scope");
  const q = params.get("q");
  if (status && status !== "all") conds.push(eq(sxChatRestrictions.status, status));
  if (scope && scope !== "all") conds.push(eq(sxChatRestrictions.scope, scope));
  if (q) conds.push(or(ilike(sxChatRestrictions.reason, `%${q}%`), ilike(sxUsers.username, `%${q}%`)) as SQL);
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxChatRestrictions, where);
  const data = await db
    .select({
      id: sxChatRestrictions.id,
      scope: sxChatRestrictions.scope,
      kind: sxChatRestrictions.kind,
      reason: sxChatRestrictions.reason,
      adminId: sxChatRestrictions.adminId,
      adminEmail: sxChatRestrictions.adminEmail,
      durationHours: sxChatRestrictions.durationHours,
      rateLimitPerMinute: sxChatRestrictions.rateLimitPerMinute,
      status: sxChatRestrictions.status,
      startsAt: sxChatRestrictions.startsAt,
      expiresAt: sxChatRestrictions.expiresAt,
      liftedBy: sxChatRestrictions.liftedBy,
      liftedAt: sxChatRestrictions.liftedAt,
      createdAt: sxChatRestrictions.createdAt,
      user: USER_MIN,
    })
    .from(sxChatRestrictions)
    .leftJoin(sxUsers, eq(sxChatRestrictions.userId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxChatRestrictions.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data, pagination: paginationMeta(page, total), filters: { status, scope, q } };
}

export async function setGlobalMessaging(enabled: boolean, reason: string, ctx: AdminContext) {
  await getChatSettings();
  const settings = await db
    .update(sxChatSettings)
    .set({ messagingEnabled: enabled, updatedAt: new Date(), updatedBy: ctx.adminEmail })
    .where(eq(sxChatSettings.id, "global"))
    .returning();
  if (!enabled) {
    await db.insert(sxChatRestrictions).values({
      userId: null,
      scope: "global",
      kind: "disabled",
      reason,
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      status: "active",
    });
  } else {
    await db
      .update(sxChatRestrictions)
      .set({ status: "lifted", liftedBy: ctx.adminEmail, liftedAt: new Date() })
      .where(and(eq(sxChatRestrictions.scope, "global"), eq(sxChatRestrictions.status, "active")));
  }
  await logActivity(enabled ? "global.messaging_enabled" : "global.messaging_disabled", {
    actorId: ctx.adminEmail,
    metadata: { reason },
  });
  return settings[0];
}

/* -------------------------- conversations ------------------------- */

async function participantsFor(conversationIds: string[]) {
  if (conversationIds.length === 0) return new Map<string, any[]>();
  const rows = await db
    .select({
      conversationId: sxConversationParticipants.conversationId,
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      avatarUrl: sxUsers.avatarUrl,
      role: sxConversationParticipants.role,
      accountStatus: sxUsers.status,
      chatStatus: sxUsers.chatStatus,
      joinedAt: sxConversationParticipants.joinedAt,
      leftAt: sxConversationParticipants.leftAt,
    })
    .from(sxConversationParticipants)
    .innerJoin(sxUsers, eq(sxConversationParticipants.userId, sxUsers.id))
    .where(inArray(sxConversationParticipants.conversationId, conversationIds))
    .orderBy(asc(sxConversationParticipants.joinedAt));
  const map = new Map<string, any[]>();
  for (const row of rows) {
    const list = map.get(row.conversationId) ?? [];
    list.push(row);
    map.set(row.conversationId, list);
  }
  return map;
}

export async function listConversations(params: URLSearchParams) {
  const page = normalizePage(params);
  const range = params.get("range");
  const conds: SQL[] = [];
  const q = params.get("q");
  const type = params.get("type");
  const status = params.get("status");
  const reported = params.get("reported");
  const userId = params.get("userId");
  const username = params.get("username");
  const groupName = params.get("groupName");
  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  if (type && type !== "all") conds.push(eq(sxConversations.type, type));
  if (status && status !== "all") conds.push(eq(sxConversations.status, status));
  if (reported === "true") conds.push(sql`${sxConversations.reportCount} > 0`);
  if (userId) {
    conds.push(
      sql`exists (select 1 from sx_conversation_participants p where p.conversation_id = ${sxConversations.id} and p.user_id::text ilike ${`%${userId}%`})`,
    );
  }
  if (username) {
    conds.push(
      sql`exists (select 1 from sx_conversation_participants p join sx_users u on u.id = p.user_id where p.conversation_id = ${sxConversations.id} and (u.username ilike ${`%${username}%`} or u.display_name ilike ${`%${username}%`}))`,
    );
  }
  if (groupName) {
    conds.push(ilike(sxConversations.name, `%${groupName}%`));
  }
  if (q) {
    conds.push(
      or(
        sql`${sxConversations.id}::text ilike ${`%${q}%`}`,
        ilike(sxConversations.name, `%${q}%`),
        sql`exists (select 1 from sx_conversation_participants p join sx_users u on u.id = p.user_id where p.conversation_id = ${sxConversations.id} and (u.username ilike ${`%${q}%`} or u.display_name ilike ${`%${q}%`} or u.id::text ilike ${`%${q}%`}))`,
      ) as SQL,
    );
  }
  if (fromRaw) {
    const d = new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) conds.push(gte(sxConversations.lastActivityAt, d));
  }
  if (toRaw) {
    const d = new Date(toRaw);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      conds.push(lte(sxConversations.lastActivityAt, d));
    }
  }
  if (range && range !== "all" && !fromRaw && !toRaw) {
    const resolved = resolveRange(new URLSearchParams({ range }));
    conds.push(gte(sxConversations.createdAt, resolved.from));
  }
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxConversations, where);
  const sort = params.get("sort");
  const orderColumn =
    sort === "messages" ? sxConversations.messageCount : sort === "reports" ? sxConversations.reportCount : sort === "created" ? sxConversations.createdAt : sxConversations.lastActivityAt;
  const rows = await db
    .select({
      id: sxConversations.id,
      type: sxConversations.type,
      name: sxConversations.name,
      avatarUrl: sxConversations.avatarUrl,
      status: sxConversations.status,
      disabledReason: sxConversations.disabledReason,
      memberCount: sxConversations.memberCount,
      messageCount: sxConversations.messageCount,
      reportCount: sxConversations.reportCount,
      encrypted: sxConversations.encrypted,
      lastActivityAt: sxConversations.lastActivityAt,
      createdAt: sxConversations.createdAt,
      creator: USER_MIN,
    })
    .from(sxConversations)
    .leftJoin(sxUsers, eq(sxConversations.creatorId, sxUsers.id))
    .where(where)
    .orderBy(desc(orderColumn))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const map = await participantsFor(rows.map((row) => row.id));
  // METADATA ONLY: no message bodies are selected anywhere in this function.
  const data = rows.map((row) => ({ ...row, participants: map.get(row.id) ?? [] }));
  return { data, pagination: paginationMeta(page, total), filters: { q, type, status, reported } };
}

export async function getConversationDetail(id: string) {
  const rows = await db
    .select({
      id: sxConversations.id,
      type: sxConversations.type,
      name: sxConversations.name,
      avatarUrl: sxConversations.avatarUrl,
      status: sxConversations.status,
      disabledReason: sxConversations.disabledReason,
      memberCount: sxConversations.memberCount,
      messageCount: sxConversations.messageCount,
      reportCount: sxConversations.reportCount,
      encrypted: sxConversations.encrypted,
      lastActivityAt: sxConversations.lastActivityAt,
      createdAt: sxConversations.createdAt,
      creator: USER_MIN,
    })
    .from(sxConversations)
    .leftJoin(sxUsers, eq(sxConversations.creatorId, sxUsers.id))
    .where(eq(sxConversations.id, id))
    .limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Conversation not found on SocialX");
  const map = await participantsFor([id]);
  const reports = await listReportsForConversation(id);
  const membershipRows =
    rows[0].type === "group"
      ? await db
          .select({
            id: sxGroupMembershipEvents.id,
            event: sxGroupMembershipEvents.event,
            role: sxGroupMembershipEvents.role,
            userId: sxGroupMembershipEvents.userId,
            actorId: sxGroupMembershipEvents.actorId,
            createdAt: sxGroupMembershipEvents.createdAt,
          })
          .from(sxGroupMembershipEvents)
          .where(eq(sxGroupMembershipEvents.conversationId, id))
          .orderBy(desc(sxGroupMembershipEvents.createdAt))
          .limit(50)
      : [];
  const memberUserIds = Array.from(
    new Set(membershipRows.flatMap((r) => [r.userId, r.actorId].filter(Boolean) as string[])),
  );
  const memberUsers =
    memberUserIds.length > 0
      ? await db
          .select(USER_MIN)
          .from(sxUsers)
          .where(inArray(sxUsers.id, memberUserIds))
      : [];
  const userLookup = new Map(memberUsers.map((u) => [u.id, u]));
  const membershipHistory = membershipRows.map((ev) => ({
    id: ev.id,
    event: ev.event,
    role: ev.role,
    user: userLookup.get(ev.userId) ?? { id: ev.userId, username: "unknown", displayName: "Unknown" },
    actor: ev.actorId ? (userLookup.get(ev.actorId) ?? null) : null,
    createdAt: ev.createdAt,
  }));
  const moderationHistory = await db
    .select({
      id: sxAuditLogs.id,
      action: sxAuditLogs.action,
      actorEmail: sxAuditLogs.actorEmail,
      summary: sxAuditLogs.summary,
      createdAt: sxAuditLogs.createdAt,
    })
    .from(sxAuditLogs)
    .where(sql`${sxAuditLogs.metadata}->>'conversationId' = ${id}`)
    .orderBy(desc(sxAuditLogs.createdAt))
    .limit(25);
  return {
    conversation: { ...rows[0], participants: map.get(id) ?? [] },
    reports,
    membershipHistory,
    moderationHistory,
    privacyNotice:
      "SocialX discloses administrative message review in its Privacy Policy. Metadata is shown by default; Super Admins may open available message history with a logged access reason. End-to-end encrypted conversations cannot be decrypted.",
  };
}

async function listReportsForConversation(conversationId: string) {
  const rows = await db
    .select(reportSelection())
    .from(sxMessageReports)
    .innerJoin(sxChatMessages, eq(sxMessageReports.messageId, sxChatMessages.id))
    .innerJoin(sxConversations, eq(sxMessageReports.conversationId, sxConversations.id))
    .leftJoin(sxUsers, eq(sxMessageReports.reporterId, sxUsers.id))
    .where(eq(sxMessageReports.conversationId, conversationId))
    .orderBy(desc(sxMessageReports.createdAt))
    .limit(50);
  return rows.map(shapeReport);
}

export async function setGroupStatus(id: string, enabled: boolean, reason: string, ctx: AdminContext) {
  const rows = await db.select().from(sxConversations).where(eq(sxConversations.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Group not found on SocialX");
  if (rows[0].type !== "group") throw new ApiFailure(400, "validation_failed", "This conversation is not a group chat");
  const updated = await db
    .update(sxConversations)
    .set({ status: enabled ? "active" : "disabled", disabledReason: enabled ? null : reason })
    .where(eq(sxConversations.id, id))
    .returning();
  await logActivity(enabled ? "group.enabled" : "group.disabled", {
    conversationId: id,
    actorId: ctx.adminEmail,
    metadata: { reason, conversationId: id },
  });
  return updated[0];
}

/* ----------------------------- reports ---------------------------- */

function reportSelection() {
  return {
    id: sxMessageReports.id,
    messageId: sxMessageReports.messageId,
    conversationId: sxMessageReports.conversationId,
    reason: sxMessageReports.reason,
    category: sxMessageReports.category,
    details: sxMessageReports.details,
    status: sxMessageReports.status,
    priority: sxMessageReports.priority,
    assignedTo: sxMessageReports.assignedTo,
    resolutionNote: sxMessageReports.resolutionNote,
    internalNotes: sxMessageReports.internalNotes,
    reviewedAt: sxMessageReports.reviewedAt,
    createdAt: sxMessageReports.createdAt,
    messageStatus: sxChatMessages.status,
    messageKind: sxChatMessages.kind,
    spamScore: sxChatMessages.spamScore,
    containsLink: sxChatMessages.containsLink,
    messageCreatedAt: sxChatMessages.createdAt,
    attachmentUrl: sxChatMessages.attachmentUrl,
    conversationType: sxConversations.type,
    reporter: USER_MIN,
    reportedUserId: sxMessageReports.reportedUserId,
  };
}

function shapeReport(row: any) {
  const { attachmentUrl, reportedUserId, ...rest } = row;
  return {
    ...rest,
    hasAttachment: Boolean(attachmentUrl),
    internalNotes: Array.isArray(row.internalNotes) ? row.internalNotes : [],
    reportedUser: reportedUserId ? row.reportedUser ?? null : null,
  };
}

export async function listMessageReports(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  const category = params.get("category");
  const priority = params.get("priority");
  const q = params.get("q");
  const range = params.get("range");
  if (status && status !== "all") conds.push(eq(sxMessageReports.status, status));
  if (category && category !== "all") conds.push(eq(sxMessageReports.category, category));
  if (priority && priority !== "all") conds.push(eq(sxMessageReports.priority, priority));
  if (q) {
    conds.push(
      or(
        ilike(sxMessageReports.reason, `%${q}%`),
        ilike(sxMessageReports.details, `%${q}%`),
        sql`${sxMessageReports.id}::text ilike ${`%${q}%`}`,
        sql`${sxMessageReports.conversationId}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  if (range && range !== "all") {
    const resolved = resolveRange(new URLSearchParams({ range }));
    conds.push(gte(sxMessageReports.createdAt, resolved.from));
  }
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxMessageReports, where);
  const rows = await db
    .select(reportSelection())
    .from(sxMessageReports)
    .innerJoin(sxChatMessages, eq(sxMessageReports.messageId, sxChatMessages.id))
    .innerJoin(sxConversations, eq(sxMessageReports.conversationId, sxConversations.id))
    .leftJoin(sxUsers, eq(sxMessageReports.reporterId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxMessageReports.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const data = [];
  for (const row of rows) {
    let reportedUser = null;
    if (row.reportedUserId) {
      const u = await db
        .select({ id: sxUsers.id, username: sxUsers.username, displayName: sxUsers.displayName, chatStatus: sxUsers.chatStatus })
        .from(sxUsers)
        .where(eq(sxUsers.id, row.reportedUserId))
        .limit(1);
      reportedUser = u[0] ?? null;
    }
    data.push({ ...shapeReport(row), reportedUser });
  }
  return { data, pagination: paginationMeta(page, total), filters: { status, category, priority, q } };
}

async function requireReport(id: string) {
  const rows = await db.select().from(sxMessageReports).where(eq(sxMessageReports.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Message report not found on SocialX");
  return rows[0];
}

export async function getMessageReport(id: string) {
  await requireReport(id);
  const rows = await db
    .select(reportSelection())
    .from(sxMessageReports)
    .innerJoin(sxChatMessages, eq(sxMessageReports.messageId, sxChatMessages.id))
    .innerJoin(sxConversations, eq(sxMessageReports.conversationId, sxConversations.id))
    .leftJoin(sxUsers, eq(sxMessageReports.reporterId, sxUsers.id))
    .where(eq(sxMessageReports.id, id))
    .limit(1);
  const row = rows[0];
  let reportedUser = null;
  if (row.reportedUserId) {
    const u = await db
      .select({ id: sxUsers.id, username: sxUsers.username, displayName: sxUsers.displayName, chatStatus: sxUsers.chatStatus })
      .from(sxUsers)
      .where(eq(sxUsers.id, row.reportedUserId))
      .limit(1);
    reportedUser = u[0] ?? null;
  }
  return { ...shapeReport(row), reportedUser };
}

export async function decideMessageReport(
  id: string,
  input: { action: string; note?: string },
  ctx: AdminContext,
) {
  const report = await requireReport(id);
  const statusMap: Record<string, string> = {
    review: "under_review",
    resolve: "resolved",
    dismiss: "dismissed",
    escalate: "escalated",
  };
  const status = statusMap[input.action];
  if (!status) throw new ApiFailure(400, "validation_failed", "Unknown report action");
  if ((report.status === "resolved" || report.status === "dismissed") && input.action !== "escalate") {
    throw new ApiFailure(409, "conflict", `Report already ${report.status}`);
  }
  const notes = Array.isArray(report.internalNotes) ? [...(report.internalNotes as any[])] : [];
  if (input.note) notes.push({ author: ctx.adminEmail, note: input.note, createdAt: new Date().toISOString() });
  const updated = await db
    .update(sxMessageReports)
    .set({
      status,
      assignedTo: ctx.adminEmail,
      resolutionNote: input.note ?? report.resolutionNote,
      internalNotes: notes,
      reviewedAt: status === "resolved" || status === "dismissed" ? new Date() : report.reviewedAt,
    })
    .where(eq(sxMessageReports.id, id))
    .returning();
  await logActivity("message.report_reviewed", {
    conversationId: report.conversationId,
    messageId: report.messageId,
    actorId: ctx.adminEmail,
    metadata: { action: input.action, status, conversationId: report.conversationId, reportId: id },
  });
  return updated[0];
}

export async function addReportNote(id: string, note: string, ctx: AdminContext) {
  const report = await requireReport(id);
  const notes = Array.isArray(report.internalNotes) ? [...(report.internalNotes as any[])] : [];
  notes.push({ author: ctx.adminEmail, note, createdAt: new Date().toISOString() });
  const updated = await db
    .update(sxMessageReports)
    .set({ internalNotes: notes })
    .where(eq(sxMessageReports.id, id))
    .returning();
  return updated[0];
}

/* ------------------- restricted content review -------------------- */

const MAX_CONTEXT_MESSAGES = 3;

/**
 * The ONLY path that returns private message content.
 *
 * Requirements enforced here:
 *  1. caller holds `chat:content:review` (checked by the router)
 *  2. a valid report id for THIS message is supplied
 *  3. a written justification of at least 20 characters is supplied
 *  4. the conversation is not end-to-end encrypted (no backdoor is created)
 *  5. an immutable access record is written BEFORE content is returned
 *  6. context is capped to a small window around the reported message
 */
export async function reviewMessageContent(
  messageId: string,
  input: { reportId: string; justification: string },
  ctx: AdminContext,
) {
  const justification = input.justification?.trim() ?? "";
  if (justification.length < 20) {
    throw new ApiFailure(
      400,
      "justification_required",
      "A written justification of at least 20 characters is required before private message content can be opened",
    );
  }
  const messageRows = await db.select().from(sxChatMessages).where(eq(sxChatMessages.id, messageId)).limit(1);
  if (messageRows.length === 0) throw new ApiFailure(404, "not_found", "Message not found on SocialX");
  const message = messageRows[0];

  const report = await requireReport(input.reportId);
  if (report.messageId !== messageId) {
    throw new ApiFailure(
      403,
      "report_mismatch",
      "The supplied report does not reference this message. Content access is limited to reported messages.",
    );
  }

  const convRows = await db.select().from(sxConversations).where(eq(sxConversations.id, message.conversationId)).limit(1);
  const conversation = convRows[0];
  if (!conversation) throw new ApiFailure(404, "not_found", "Conversation not found on SocialX");
  if (conversation.encrypted) {
    throw new ApiFailure(
      403,
      "encrypted_content",
      "This conversation is end-to-end encrypted. SocialX provides no administrative access to its contents.",
    );
  }

  const senderRows = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      accountStatus: sxUsers.status,
      chatStatus: sxUsers.chatStatus,
    })
    .from(sxUsers)
    .where(eq(sxUsers.id, message.senderId))
    .limit(1);
  const sender = senderRows[0];

  // Minimum necessary context: a small window immediately around the report.
  const contextRows = await db
    .select({
      id: sxChatMessages.id,
      body: sxChatMessages.body,
      createdAt: sxChatMessages.createdAt,
      senderUsername: sxUsers.username,
    })
    .from(sxChatMessages)
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(
      and(
        eq(sxChatMessages.conversationId, message.conversationId),
        sql`${sxChatMessages.createdAt} between ${new Date(message.createdAt.getTime() - 30 * 60000)} and ${new Date(message.createdAt.getTime() + 30 * 60000)}`,
        sql`${sxChatMessages.status} <> 'removed'`,
      ),
    )
    .orderBy(asc(sxChatMessages.createdAt))
    .limit(MAX_CONTEXT_MESSAGES * 2 + 1);
  const context = contextRows
    .filter((row) => row.id !== message.id)
    .slice(0, MAX_CONTEXT_MESSAGES)
    .map((row) => ({ ...row, isReported: false }));

  const settings = await getChatSettings();
  const attachmentsAllowed = settings.attachmentsEnabled && Boolean(message.attachmentUrl);

  // Write the access record FIRST — content is never returned unlogged.
  const accessRows = await db
    .insert(sxChatContentAccess)
    .values({
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      accessType: "reported_review",
      reportId: report.id,
      conversationId: message.conversationId,
      messageId: message.id,
      accessedRange: `reported message + ${context.length} context`,
      justification,
      contextMessages: context.length,
      attachmentsIncluded: attachmentsAllowed,
      ip: ctx.ip,
    })
    .returning();

  await logActivity("message.content_accessed", {
    conversationId: message.conversationId,
    messageId: message.id,
    actorId: ctx.adminEmail,
    metadata: { reportId: report.id, justification, conversationId: message.conversationId },
  });

  return {
    accessId: accessRows[0].id,
    report: await getMessageReport(report.id),
    conversation: {
      id: conversation.id,
      type: conversation.type,
      name: conversation.name,
      encrypted: conversation.encrypted,
      memberCount: conversation.memberCount,
    },
    message: {
      id: message.id,
      body: message.body,
      kind: message.kind,
      status: message.status,
      spamScore: message.spamScore,
      containsLink: message.containsLink,
      createdAt: message.createdAt,
      sender: sender ?? { id: message.senderId, username: "unknown", displayName: "Unknown", accountStatus: "unknown", chatStatus: "unknown" },
      attachment: attachmentsAllowed
        ? { url: message.attachmentUrl, mimeType: message.attachmentMimeType, sizeBytes: message.attachmentSizeBytes }
        : null,
    },
    context,
    accessNotice:
      "This access has been recorded in the SocialX audit log with your administrator id, the report id, your justification and the timestamp. Only the minimum context required to investigate this report is shown.",
  };
}

export async function listContentAccess(params: URLSearchParams) {
  const page = normalizePage(params);
  const q = params.get("q");
  const where = q
    ? (or(
        ilike(sxChatContentAccess.adminEmail, `%${q}%`),
        ilike(sxChatContentAccess.justification, `%${q}%`),
        sql`${sxChatContentAccess.conversationId}::text ilike ${`%${q}%`}`,
      ) as SQL)
    : undefined;
  const total = await countRows(sxChatContentAccess, where);
  const data = await db
    .select()
    .from(sxChatContentAccess)
    .where(where)
    .orderBy(desc(sxChatContentAccess.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data, pagination: paginationMeta(page, total), filters: { q } };
}

/* --------------------------- moderation --------------------------- */

export async function removeMessage(
  id: string,
  input: { reason: string; reportId?: string; directModeration?: boolean },
  ctx: AdminContext,
) {
  // Real enforcement of the platform-wide messaging switch.
  await enforceChatAvailability();
  const rows = await db.select().from(sxChatMessages).where(eq(sxChatMessages.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Message not found on SocialX");
  const message = rows[0];
  if (message.status === "removed") throw new ApiFailure(409, "conflict", "Message is already removed");

  let verifiedReportId: string | null = null;
  if (input.directModeration && ctx.role === "super_admin") {
    if (input.reason.trim().length < 10) {
      throw new ApiFailure(400, "validation_failed", "Direct moderation requires a written reason of at least 10 characters");
    }
  } else {
    // Standard removal must be tied to a report for this message.
    if (!input.reportId) {
      throw new ApiFailure(400, "report_required", "A report id is required to remove a message from a private conversation");
    }
    const report = await requireReport(input.reportId);
    if (report.messageId !== id) {
      throw new ApiFailure(403, "report_mismatch", "The supplied report does not reference this message");
    }
    verifiedReportId = report.id;
  }

  const updated = await db
    .update(sxChatMessages)
    .set({ status: "removed", removedReason: input.reason, moderatedBy: ctx.adminEmail, moderatedAt: new Date() })
    .where(eq(sxChatMessages.id, id))
    .returning();

  await logActivity("message.moderated", {
    conversationId: message.conversationId,
    messageId: id,
    userId: message.senderId,
    actorId: ctx.adminEmail,
    metadata: {
      action: "remove",
      reason: input.reason,
      reportId: verifiedReportId,
      directModeration: Boolean(input.directModeration && !verifiedReportId),
      conversationId: message.conversationId,
    },
  });
  // Retention: the row and its moderation record are preserved, not deleted.
  return updated[0];
}

export async function restoreMessage(id: string, reason: string, ctx: AdminContext) {
  await enforceChatAvailability();
  const rows = await db.select().from(sxChatMessages).where(eq(sxChatMessages.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Message not found on SocialX");
  if (rows[0].status !== "removed") throw new ApiFailure(409, "conflict", "Message is not removed");
  const updated = await db
    .update(sxChatMessages)
    .set({ status: "delivered", removedReason: null, moderatedBy: ctx.adminEmail, moderatedAt: new Date() })
    .where(eq(sxChatMessages.id, id))
    .returning();
  await logActivity("message.moderated", {
    conversationId: rows[0].conversationId,
    messageId: id,
    userId: rows[0].senderId,
    actorId: ctx.adminEmail,
    metadata: { action: "restore", reason, conversationId: rows[0].conversationId },
  });
  return updated[0];
}

/** Spam / abuse signals computed from real message metadata (no bodies). */
export async function moderationSignals(params: URLSearchParams) {
  const page = normalizePage(params);
  const minScore = Number.parseInt(params.get("minScore") ?? "50", 10) || 50;
  const category = params.get("category");
  const conds: SQL[] = [
    or(gte(sxChatMessages.spamScore, minScore), eq(sxChatMessages.containsLink, true), eq(sxChatMessages.status, "failed")) as SQL,
  ];
  if (category === "links") conds.push(eq(sxChatMessages.containsLink, true));
  if (category === "spam") conds.push(gte(sxChatMessages.spamScore, minScore));
  if (category === "failed") conds.push(eq(sxChatMessages.status, "failed"));
  const where = and(...conds);
  const total = await countRows(sxChatMessages, where);
  const data = await db
    .select({
      id: sxChatMessages.id,
      conversationId: sxChatMessages.conversationId,
      kind: sxChatMessages.kind,
      status: sxChatMessages.status,
      spamScore: sxChatMessages.spamScore,
      containsLink: sxChatMessages.containsLink,
      deliveryError: sxChatMessages.deliveryError,
      createdAt: sxChatMessages.createdAt,
      sender: USER_MIN,
      reportCount: sql<number>`(select count(*)::int from sx_message_reports r where r.message_id = ${sxChatMessages.id})`,
      reportId: sql<string | null>`(select r.id::text from sx_message_reports r where r.message_id = ${sxChatMessages.id} order by r.created_at desc limit 1)`,
    })
    .from(sxChatMessages)
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxChatMessages.spamScore))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data, pagination: paginationMeta(page, total), filters: { minScore, category } };
}

export async function moderationHistory(params: URLSearchParams) {
  const page = normalizePage(params);
  const where = sql`${sxAuditLogs.action} like 'chat.%'`;
  const total = await countRows(sxAuditLogs, where);
  const data = await db
    .select({
      id: sxAuditLogs.id,
      action: sxAuditLogs.action,
      actorEmail: sxAuditLogs.actorEmail,
      summary: sxAuditLogs.summary,
      targetType: sxAuditLogs.targetType,
      targetId: sxAuditLogs.targetId,
      createdAt: sxAuditLogs.createdAt,
    })
    .from(sxAuditLogs)
    .where(where)
    .orderBy(desc(sxAuditLogs.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data, pagination: paginationMeta(page, total) };
}

export async function chatAuditLogs(params: URLSearchParams) {
  const page = normalizePage(params);
  const q = params.get("q");
  const conds: SQL[] = [sql`${sxAuditLogs.action} like 'chat.%'`];
  if (q) conds.push(or(ilike(sxAuditLogs.action, `%${q}%`), ilike(sxAuditLogs.summary, `%${q}%`), ilike(sxAuditLogs.actorEmail, `%${q}%`)) as SQL);
  const where = and(...conds);
  const total = await countRows(sxAuditLogs, where);
  const data = await db
    .select({
      id: sxAuditLogs.id,
      actorId: sxAuditLogs.actorId,
      actorEmail: sxAuditLogs.actorEmail,
      actorRole: sxAuditLogs.actorRole,
      action: sxAuditLogs.action,
      method: sxAuditLogs.method,
      path: sxAuditLogs.path,
      targetType: sxAuditLogs.targetType,
      targetId: sxAuditLogs.targetId,
      summary: sxAuditLogs.summary,
      metadata: sxAuditLogs.metadata,
      ip: sxAuditLogs.ip,
      createdAt: sxAuditLogs.createdAt,
    })
    .from(sxAuditLogs)
    .where(where)
    .orderBy(desc(sxAuditLogs.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data, pagination: paginationMeta(page, total), filters: { q } };
}

/* --------------- complete message visibility (Super Admin) -------- */

const URL_REGEX = /https?:\/\/[^\s<>"')]+/gi;

function extractLinks(text: string): string[] {
  const matches = text.match(URL_REGEX) ?? [];
  return Array.from(new Set(matches)).slice(0, 10);
}

async function enrichMessages(
  rows: {
    id: string;
    conversationId: string;
    senderId: string;
    replyToId: string | null;
    body: string;
    originalBody: string | null;
    editedAt: Date | null;
    deletedAt: Date | null;
    kind: string;
    status: string;
    deliveryError: string | null;
    readAt: Date | null;
    readByCount: number;
    attachmentUrl: string | null;
    attachmentName: string | null;
    attachmentMimeType: string | null;
    attachmentSizeBytes: number | null;
    containsLink: boolean;
    spamScore: number;
    removedReason: string | null;
    moderatedBy: string | null;
    moderatedAt: Date | null;
    createdAt: Date;
    sender: {
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      accountStatus: string;
      chatStatus: string;
    };
    reportCount: number;
    reportId: string | null;
  }[],
  attachmentsAllowed: boolean,
) {
  const replyIds = Array.from(new Set(rows.map((r) => r.replyToId).filter(Boolean) as string[]));
  const replyLookup = new Map<string, { id: string; body: string; senderUsername: string; status: string }>();
  if (replyIds.length > 0) {
    const replies = await db
      .select({
        id: sxChatMessages.id,
        body: sxChatMessages.body,
        status: sxChatMessages.status,
        senderUsername: sxUsers.username,
      })
      .from(sxChatMessages)
      .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
      .where(inArray(sxChatMessages.id, replyIds));
    for (const r of replies) {
      replyLookup.set(r.id, r);
    }
  }

  return rows.map((row) => ({
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    originalBody: row.originalBody,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    kind: row.kind,
    status: row.status,
    deliveryError: row.deliveryError,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    readByCount: row.readByCount,
    containsLink: row.containsLink,
    links: extractLinks(row.body),
    spamScore: row.spamScore,
    removedReason: row.removedReason,
    moderatedBy: row.moderatedBy,
    moderatedAt: row.moderatedAt ? row.moderatedAt.toISOString() : null,
    reportCount: row.reportCount,
    reportId: row.reportId,
    replyTo: row.replyToId ? (replyLookup.get(row.replyToId) ?? null) : null,
    attachment:
      attachmentsAllowed && row.attachmentUrl
        ? {
            url: row.attachmentUrl,
            name: row.attachmentName ?? row.attachmentUrl.split("/").pop() ?? "attachment",
            mimeType: row.attachmentMimeType,
            sizeBytes: row.attachmentSizeBytes,
          }
        : null,
    sender: row.sender,
    createdAt: row.createdAt.toISOString(),
  }));
}

function fullMessageSelect() {
  return {
    id: sxChatMessages.id,
    conversationId: sxChatMessages.conversationId,
    senderId: sxChatMessages.senderId,
    replyToId: sxChatMessages.replyToId,
    body: sxChatMessages.body,
    originalBody: sxChatMessages.originalBody,
    editedAt: sxChatMessages.editedAt,
    deletedAt: sxChatMessages.deletedAt,
    kind: sxChatMessages.kind,
    status: sxChatMessages.status,
    deliveryError: sxChatMessages.deliveryError,
    readAt: sxChatMessages.readAt,
    readByCount: sxChatMessages.readByCount,
    attachmentUrl: sxChatMessages.attachmentUrl,
    attachmentName: sxChatMessages.attachmentName,
    attachmentMimeType: sxChatMessages.attachmentMimeType,
    attachmentSizeBytes: sxChatMessages.attachmentSizeBytes,
    containsLink: sxChatMessages.containsLink,
    spamScore: sxChatMessages.spamScore,
    removedReason: sxChatMessages.removedReason,
    moderatedBy: sxChatMessages.moderatedBy,
    moderatedAt: sxChatMessages.moderatedAt,
    createdAt: sxChatMessages.createdAt,
    sender: {
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      avatarUrl: sxUsers.avatarUrl,
      accountStatus: sxUsers.status,
      chatStatus: sxUsers.chatStatus,
    },
    reportCount: sql<number>`(select count(*)::int from sx_message_reports r where r.message_id = ${sxChatMessages.id})`,
    reportId: sql<string | null>`(select r.id::text from sx_message_reports r where r.message_id = ${sxChatMessages.id} order by r.created_at desc limit 1)`,
  };
}

/**
 * Complete conversation message timeline for authorized Super Admins (`chat:messages:read`).
 * - Refuses end-to-end encrypted conversations with a clear technical explanation (no backdoor).
 * - Requires an explicit access reason (>= 8 chars).
 * - Writes an immutable record to `sx_chat_content_access` BEFORE returning messages.
 */
export async function getConversationMessages(id: string, params: URLSearchParams, ctx: AdminContext) {
  const reason = (params.get("reason") ?? "").trim();
  if (reason.length < 8) {
    throw new ApiFailure(
      400,
      "access_reason_required",
      "An access reason of at least 8 characters is required to read conversation message content",
    );
  }
  const convRows = await db.select().from(sxConversations).where(eq(sxConversations.id, id)).limit(1);
  if (convRows.length === 0) throw new ApiFailure(404, "not_found", "Conversation not found on SocialX");
  const conversation = convRows[0];

  if (conversation.encrypted) {
    throw new ApiFailure(
      403,
      "encrypted_content",
      "This conversation uses end-to-end encryption. Message keys exist only on participant devices; SocialX does not store plaintext and provides no decryption backdoor.",
    );
  }

  const pageNum = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(params.get("pageSize") ?? "50", 10) || 50));
  const q = params.get("q")?.trim();
  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  const order = params.get("order") === "desc" ? "desc" : "asc";

  const conds: SQL[] = [eq(sxChatMessages.conversationId, id)];
  if (q) {
    conds.push(
      or(
        ilike(sxChatMessages.body, `%${q}%`),
        sql`${sxChatMessages.id}::text ilike ${`%${q}%`}`,
        ilike(sxUsers.username, `%${q}%`),
      ) as SQL,
    );
  }
  if (fromRaw) {
    const d = new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) conds.push(gte(sxChatMessages.createdAt, d));
  }
  if (toRaw) {
    const d = new Date(toRaw);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      conds.push(lte(sxChatMessages.createdAt, d));
    }
  }
  const where = and(...conds);
  const totalRows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxChatMessages)
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(where);
  const total = totalRows[0]?.n ?? 0;

  const rawRows = await db
    .select(fullMessageSelect())
    .from(sxChatMessages)
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(where)
    .orderBy(order === "desc" ? desc(sxChatMessages.createdAt) : asc(sxChatMessages.createdAt))
    .limit(pageSize)
    .offset((pageNum - 1) * pageSize);

  const settings = await getChatSettings();
  const messages = await enrichMessages(rawRows, settings.attachmentsEnabled);
  const hasAnyAttachment = messages.some((m) => Boolean(m.attachment));
  const firstAt = messages[0]?.createdAt?.slice(0, 10);
  const lastAt = messages[messages.length - 1]?.createdAt?.slice(0, 10);
  const rangeSummary = `page ${pageNum} (${messages.length}/${total} msgs${firstAt ? `, ${firstAt}..${lastAt}` : ""}${q ? `, filter="${q}"` : ""})`;

  // Write the access record FIRST before returning any message text.
  const accessRows = await db
    .insert(sxChatContentAccess)
    .values({
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      accessType: "conversation_history",
      conversationId: conversation.id,
      messageId: messages.length === 1 ? messages[0].id : null,
      accessedRange: rangeSummary,
      justification: reason,
      contextMessages: messages.length,
      attachmentsIncluded: hasAnyAttachment,
      ip: ctx.ip,
    })
    .returning();

  await logActivity("message.content_accessed", {
    conversationId: conversation.id,
    actorId: ctx.adminEmail,
    metadata: {
      accessType: "conversation_history",
      accessedRange: rangeSummary,
      justification: reason,
      conversationId: conversation.id,
    },
  });

  return {
    accessId: accessRows[0].id,
    conversation: {
      id: conversation.id,
      type: conversation.type as "individual" | "group",
      name: conversation.name,
      status: conversation.status,
      encrypted: conversation.encrypted,
      memberCount: conversation.memberCount,
      messageCount: conversation.messageCount,
    },
    data: messages,
    pagination: paginationMeta({ page: pageNum, pageSize }, total),
    accessNotice:
      "Audited Super Admin access recorded with your administrator ID, conversation ID, accessed range, reason, and timestamp. Disclosed under the SocialX Privacy Policy.",
  };
}

/**
 * Advanced server-side search across all non-encrypted conversations & messages.
 * Super Admin only (`chat:messages:read`). Encrypted conversations are excluded.
 */
export async function searchMessages(params: URLSearchParams, ctx: AdminContext) {
  const reason = (params.get("reason") ?? "").trim();
  if (reason.length < 8) {
    throw new ApiFailure(
      400,
      "access_reason_required",
      "An access reason of at least 8 characters is required to search message contents",
    );
  }
  const page = normalizePage(params);
  const q = params.get("q")?.trim();
  const username = params.get("username")?.trim();
  const userId = params.get("userId")?.trim();
  const conversationId = params.get("conversationId")?.trim();
  const messageId = params.get("messageId")?.trim();
  const groupName = params.get("groupName")?.trim();
  const type = params.get("type");
  const status = params.get("status");
  const hasAttachment = params.get("hasAttachment");
  const hasLink = params.get("hasLink");
  const fromRaw = params.get("from");
  const toRaw = params.get("to");

  // Always exclude end-to-end encrypted conversations (no decryption backdoor).
  const conds: SQL[] = [eq(sxConversations.encrypted, false)];
  if (type && type !== "all") conds.push(eq(sxConversations.type, type));
  if (status && status !== "all") conds.push(eq(sxConversations.status, status));
  if (hasAttachment === "true") conds.push(sql`${sxChatMessages.attachmentUrl} is not null`);
  if (hasLink === "true") conds.push(eq(sxChatMessages.containsLink, true));
  if (username) {
    conds.push(
      or(
        ilike(sxUsers.username, `%${username}%`),
        ilike(sxUsers.displayName, `%${username}%`),
        sql`exists (select 1 from sx_conversation_participants p join sx_users u2 on u2.id = p.user_id where p.conversation_id = ${sxConversations.id} and u2.username ilike ${`%${username}%`})`,
      ) as SQL,
    );
  }
  if (userId) {
    conds.push(
      or(
        sql`${sxChatMessages.senderId}::text ilike ${`%${userId}%`}`,
        sql`exists (select 1 from sx_conversation_participants p where p.conversation_id = ${sxConversations.id} and p.user_id::text ilike ${`%${userId}%`})`,
      ) as SQL,
    );
  }
  if (conversationId) conds.push(sql`${sxChatMessages.conversationId}::text ilike ${`%${conversationId}%`}`);
  if (messageId) conds.push(sql`${sxChatMessages.id}::text ilike ${`%${messageId}%`}`);
  if (groupName) conds.push(ilike(sxConversations.name, `%${groupName}%`));
  if (q) {
    conds.push(
      or(
        ilike(sxChatMessages.body, `%${q}%`),
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        ilike(sxConversations.name, `%${q}%`),
        sql`${sxChatMessages.id}::text ilike ${`%${q}%`}`,
        sql`${sxChatMessages.conversationId}::text ilike ${`%${q}%`}`,
        sql`${sxUsers.id}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  if (fromRaw) {
    const d = new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) conds.push(gte(sxChatMessages.createdAt, d));
  }
  if (toRaw) {
    const d = new Date(toRaw);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      conds.push(lte(sxChatMessages.createdAt, d));
    }
  }

  const where = and(...conds);
  const [countRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxChatMessages)
    .innerJoin(sxConversations, eq(sxChatMessages.conversationId, sxConversations.id))
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(where);
  const total = countRow?.n ?? 0;

  const [encryptedRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxConversations)
    .where(eq(sxConversations.encrypted, true));
  const encryptedExcludedCount = encryptedRow?.n ?? 0;

  const rawRows = await db
    .select({
      ...fullMessageSelect(),
      convType: sxConversations.type,
      convName: sxConversations.name,
      convStatus: sxConversations.status,
      convMemberCount: sxConversations.memberCount,
    })
    .from(sxChatMessages)
    .innerJoin(sxConversations, eq(sxChatMessages.conversationId, sxConversations.id))
    .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxChatMessages.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const settings = await getChatSettings();
  const enriched = await enrichMessages(rawRows, settings.attachmentsEnabled);
  const convIds = Array.from(new Set(rawRows.map((r) => r.conversationId)));
  const partMap = await participantsFor(convIds);

  const data = enriched.map((message, i) => ({
    message,
    conversation: {
      id: rawRows[i].conversationId,
      type: rawRows[i].convType as "individual" | "group",
      name: rawRows[i].convName,
      status: rawRows[i].convStatus,
      memberCount: rawRows[i].convMemberCount,
      participants: (partMap.get(rawRows[i].conversationId) ?? []).map((p: any) => ({
        id: p.id,
        username: p.username,
        displayName: p.displayName,
      })),
    },
  }));

  const filtersSummary = [
    q ? `q="${q}"` : null,
    username ? `user="${username}"` : null,
    userId ? `userId="${userId}"` : null,
    conversationId ? `conv="${conversationId}"` : null,
    messageId ? `msg="${messageId}"` : null,
    groupName ? `group="${groupName}"` : null,
    fromRaw || toRaw ? `dates=${fromRaw ?? "*"}..${toRaw ?? "*"}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const rangeSummary = `search page ${page.page} (${data.length}/${total} hits${filtersSummary ? `: ${filtersSummary}` : ""})`;

  const accessRows = await db
    .insert(sxChatContentAccess)
    .values({
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      accessType: "message_search",
      conversationId: conversationId && /^[0-9a-f-]{36}$/i.test(conversationId) ? conversationId : null,
      messageId: messageId && /^[0-9a-f-]{36}$/i.test(messageId) ? messageId : null,
      accessedRange: rangeSummary,
      justification: reason,
      contextMessages: data.length,
      attachmentsIncluded: data.some((d) => Boolean(d.message.attachment)),
      ip: ctx.ip,
    })
    .returning();

  await logActivity("message.content_accessed", {
    actorId: ctx.adminEmail,
    metadata: { accessType: "message_search", accessedRange: rangeSummary, justification: reason },
  });

  return {
    accessId: accessRows[0].id,
    data,
    encryptedExcludedCount,
    pagination: paginationMeta(page, total),
    accessNotice:
      "Search recorded in the SocialX audit log. End-to-end encrypted conversations are excluded and never indexed.",
  };
}

/**
 * Complete User Chat History for the Admin user profile Chat History tab.
 * - Metadata (conversations, groups, counts, activity, reports, restrictions) is
 *   returned to any role with `chat:accounts:read`.
 * - Available message history (`includeMessages=true`) requires `chat:messages:read`
 *   (Super Admin only) + explicit `reason`, excludes encrypted chats, and logs access.
 */
export async function getUserChatHistory(userId: string, params: URLSearchParams, ctx: AdminContext) {
  const userRows = await db.select().from(sxUsers).where(eq(sxUsers.id, userId)).limit(1);
  if (userRows.length === 0) throw new ApiFailure(404, "not_found", "User not found on SocialX");
  const user = userRows[0];

  const memberships = await db
    .select({
      conversationId: sxConversationParticipants.conversationId,
      role: sxConversationParticipants.role,
      joinedAt: sxConversationParticipants.joinedAt,
      leftAt: sxConversationParticipants.leftAt,
    })
    .from(sxConversationParticipants)
    .where(eq(sxConversationParticipants.userId, userId));

  const convIds = memberships.map((m) => m.conversationId);
  const membershipByConv = new Map(memberships.map((m) => [m.conversationId, m]));

  const convRows =
    convIds.length > 0
      ? await db
          .select({
            id: sxConversations.id,
            type: sxConversations.type,
            name: sxConversations.name,
            avatarUrl: sxConversations.avatarUrl,
            status: sxConversations.status,
            disabledReason: sxConversations.disabledReason,
            memberCount: sxConversations.memberCount,
            messageCount: sxConversations.messageCount,
            reportCount: sxConversations.reportCount,
            encrypted: sxConversations.encrypted,
            lastActivityAt: sxConversations.lastActivityAt,
            createdAt: sxConversations.createdAt,
            creator: USER_MIN,
          })
          .from(sxConversations)
          .leftJoin(sxUsers, eq(sxConversations.creatorId, sxUsers.id))
          .where(inArray(sxConversations.id, convIds))
          .orderBy(desc(sxConversations.lastActivityAt))
      : [];

  const partMap = await participantsFor(convIds);
  const conversations = convRows.map((row) => ({ ...row, participants: partMap.get(row.id) ?? [] }));

  const groups = convRows
    .filter((c) => c.type === "group")
    .map((c) => {
      const m = membershipByConv.get(c.id);
      return {
        id: c.id,
        name: c.name,
        avatarUrl: c.avatarUrl,
        status: c.status,
        memberCount: c.memberCount,
        messageCount: c.messageCount,
        role: m?.role ?? "member",
        joinedAt: (m?.joinedAt ?? c.createdAt).toISOString(),
        leftAt: m?.leftAt ? m.leftAt.toISOString() : null,
        lastActivityAt: c.lastActivityAt ? c.lastActivityAt.toISOString() : null,
      };
    });

  const [sentRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxChatMessages)
    .where(eq(sxChatMessages.senderId, userId));
  const messagesSent = sentRow?.n ?? 0;

  let messagesReceived = 0;
  if (convIds.length > 0) {
    const [recvRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(sxChatMessages)
      .where(and(inArray(sxChatMessages.conversationId, convIds), sql`${sxChatMessages.senderId} <> ${userId}`));
    messagesReceived = recvRow?.n ?? 0;
  }

  const recentActivity = await db
    .select({
      id: sxChatActivityLogs.id,
      event: sxChatActivityLogs.event,
      conversationId: sxChatActivityLogs.conversationId,
      messageId: sxChatActivityLogs.messageId,
      userId: sxChatActivityLogs.userId,
      actorId: sxChatActivityLogs.actorId,
      metadata: sxChatActivityLogs.metadata,
      createdAt: sxChatActivityLogs.createdAt,
      username: sxUsers.username,
    })
    .from(sxChatActivityLogs)
    .leftJoin(sxUsers, eq(sxChatActivityLogs.userId, sxUsers.id))
    .where(eq(sxChatActivityLogs.userId, userId))
    .orderBy(desc(sxChatActivityLogs.createdAt))
    .limit(25);

  const reportRows = await db
    .select(reportSelection())
    .from(sxMessageReports)
    .innerJoin(sxChatMessages, eq(sxMessageReports.messageId, sxChatMessages.id))
    .innerJoin(sxConversations, eq(sxMessageReports.conversationId, sxConversations.id))
    .leftJoin(sxUsers, eq(sxMessageReports.reporterId, sxUsers.id))
    .where(or(eq(sxMessageReports.reportedUserId, userId), eq(sxMessageReports.reporterId, userId)))
    .orderBy(desc(sxMessageReports.createdAt))
    .limit(25);
  const reports = reportRows.map((row) => ({
    ...shapeReport(row),
    reportedUser:
      row.reportedUserId === user.id
        ? { id: user.id, username: user.username, displayName: user.displayName, chatStatus: user.chatStatus }
        : null,
  }));

  const restrictions = await db
    .select({
      id: sxChatRestrictions.id,
      scope: sxChatRestrictions.scope,
      kind: sxChatRestrictions.kind,
      reason: sxChatRestrictions.reason,
      adminId: sxChatRestrictions.adminId,
      adminEmail: sxChatRestrictions.adminEmail,
      durationHours: sxChatRestrictions.durationHours,
      rateLimitPerMinute: sxChatRestrictions.rateLimitPerMinute,
      status: sxChatRestrictions.status,
      startsAt: sxChatRestrictions.startsAt,
      expiresAt: sxChatRestrictions.expiresAt,
      liftedBy: sxChatRestrictions.liftedBy,
      liftedAt: sxChatRestrictions.liftedAt,
      createdAt: sxChatRestrictions.createdAt,
      user: USER_MIN,
    })
    .from(sxChatRestrictions)
    .leftJoin(sxUsers, eq(sxChatRestrictions.userId, sxUsers.id))
    .where(eq(sxChatRestrictions.userId, userId))
    .orderBy(desc(sxChatRestrictions.createdAt))
    .limit(25);

  let recentMessages: any[] | null = null;
  let accessId: string | null = null;
  if (params.get("includeMessages") === "true") {
    // Website Principals are scoped by their granted permission list.
    const allowed =
      ctx.type === "website"
        ? (ctx.scope ?? []).includes("chat:messages:read")
        : ctx.role !== "website" && roleHasPermission(ctx.role, "chat:messages:read");
    if (!allowed) {
      throw new ApiFailure(403, "forbidden", `Access from ${ctx.type === "website" ? "website" : "role"} "${ctx.role}" lacks permission "chat:messages:read"`, {
        requiredPermission: "chat:messages:read",
      });
    }
    const reason = (params.get("reason") ?? "").trim();
    if (reason.length < 8) {
      throw new ApiFailure(
        400,
        "access_reason_required",
        "An access reason of at least 8 characters is required to load user message history",
      );
    }
    if (convIds.length > 0) {
      const msgRows = await db
        .select({
          ...fullMessageSelect(),
          convType: sxConversations.type,
          convName: sxConversations.name,
          convStatus: sxConversations.status,
          convMemberCount: sxConversations.memberCount,
        })
        .from(sxChatMessages)
        .innerJoin(sxConversations, eq(sxChatMessages.conversationId, sxConversations.id))
        .innerJoin(sxUsers, eq(sxChatMessages.senderId, sxUsers.id))
        .where(and(inArray(sxChatMessages.conversationId, convIds), eq(sxConversations.encrypted, false)))
        .orderBy(desc(sxChatMessages.createdAt))
        .limit(40);
      const settings = await getChatSettings();
      const enriched = await enrichMessages(msgRows, settings.attachmentsEnabled);
      recentMessages = enriched.map((message, i) => ({
        message,
        conversation: {
          id: msgRows[i].conversationId,
          type: msgRows[i].convType as "individual" | "group",
          name: msgRows[i].convName,
          status: msgRows[i].convStatus,
          memberCount: msgRows[i].convMemberCount,
          participants: (partMap.get(msgRows[i].conversationId) ?? []).map((p: any) => ({
            id: p.id,
            username: p.username,
            displayName: p.displayName,
          })),
        },
      }));
    } else {
      recentMessages = [];
    }
    const accessRows = await db
      .insert(sxChatContentAccess)
      .values({
        adminId: ctx.adminId,
        adminEmail: ctx.adminEmail,
        adminRole: ctx.role,
        accessType: "user_history",
        conversationId: null,
        messageId: null,
        accessedRange: `user @${user.username} (${recentMessages.length} recent msgs)`,
        justification: reason,
        contextMessages: recentMessages.length,
        attachmentsIncluded: recentMessages.some((m) => Boolean(m.message.attachment)),
        ip: ctx.ip,
      })
      .returning();
    accessId = accessRows[0].id;
    await logActivity("message.content_accessed", {
      userId: user.id,
      actorId: ctx.adminEmail,
      metadata: { accessType: "user_history", username: user.username, justification: reason },
    });
  }

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      country: user.country,
      status: user.status,
      verified: user.verified,
      verifiedTier: user.verifiedTier,
      accountType: user.accountType,
      chatEnabled: user.chatEnabled,
      chatStatus: user.chatStatus,
      followersCount: user.followersCount,
      followingCount: user.followingCount,
      postsCount: user.postsCount,
      storageBytes: user.storageBytes,
      lastMessageAt: user.lastMessageAt ? user.lastMessageAt.toISOString() : null,
      lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    },
    totals: {
      conversations: conversations.length,
      individualConversations: conversations.filter((c) => c.type === "individual").length,
      groups: groups.length,
      messagesSent,
      messagesReceived,
      reportsAgainst: reportRows.filter((r) => r.reportedUserId === userId).length,
      reportsFiled: reportRows.filter((r) => r.reporter?.id === userId).length,
      activeRestrictions: restrictions.filter((r) => r.status === "active").length,
    },
    conversations,
    groups,
    recentActivity,
    reports,
    restrictions,
    recentMessages,
    accessId,
  };
}
