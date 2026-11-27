/**
 * SocialX Bad Activities & Policy Violations service.
 * Aggregates real violations from sxViolations table and provides
 * enforcement via existing account-service.
 */
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  sxAccountRestrictions,
  sxChatMessages,
  sxComments,
  sxMedia,
  sxMessageReports,
  sxPosts,
  sxReports,
  sxUsers,
  sxUserSessions,
  sxViolations,
  sxWarnings,
} from "@/db/schema";
import { ApiFailure, type AdminContext } from "./policy";
import { expireElapsedRestrictions } from "./account-service";
import { normalizePage, paginationMeta } from "./service";

async function countRows(table: any, where?: SQL) {
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

export async function getViolationsSummary() {
  const [totals] = await db
    .select({
      totalViolators: sql<number>`count(distinct ${sxViolations.userId})::int`,
      obscene: sql<number>`count(*) filter (where ${sxViolations.category} = 'obscene_post')::int`,
      bannedVideo: sql<number>`count(*) filter (where ${sxViolations.category} = 'banned_video')::int`,
      harassment: sql<number>`count(*) filter (where ${sxViolations.category} in ('harassment','abuse'))::int`,
      threatBlackmail: sql<number>`count(*) filter (where ${sxViolations.category} in ('threat','blackmail'))::int`,
      fraud: sql<number>`count(*) filter (where ${sxViolations.category} in ('fraud','spam'))::int`,
      fakeAccount: sql<number>`count(*) filter (where ${sxViolations.category} = 'fake_account')::int`,
    })
    .from(sxViolations);
  const [banStats] = await db
    .select({
      banned7d: sql<number>`count(*) filter (where ${sxAccountRestrictions.actionType} = 'block' and ${sxAccountRestrictions.durationHours} = 168 and ${sxAccountRestrictions.status} = 'active')::int`,
      banned10d: sql<number>`count(*) filter (where ${sxAccountRestrictions.actionType} = 'block' and ${sxAccountRestrictions.durationHours} = 240 and ${sxAccountRestrictions.status} = 'active')::int`,
      permanentlyBanned: sql<number>`count(*) filter (where ${sxAccountRestrictions.actionType} = 'permanent_ban' and ${sxAccountRestrictions.status} = 'active')::int`,
      activeBans: sql<number>`count(*) filter (where ${sxAccountRestrictions.status} = 'active')::int`,
    })
    .from(sxAccountRestrictions);
  const [warnStats] = await db.select({ n: count() }).from(sxWarnings);

  return {
    totalViolators: totals?.totalViolators ?? 0,
    obscene: totals?.obscene ?? 0,
    bannedVideo: totals?.bannedVideo ?? 0,
    harassment: totals?.harassment ?? 0,
    threatBlackmail: totals?.threatBlackmail ?? 0,
    fraud: totals?.fraud ?? 0,
    fakeAccount: totals?.fakeAccount ?? 0,
    banned7d: banStats?.banned7d ?? 0,
    banned10d: banStats?.banned10d ?? 0,
    permanentlyBanned: banStats?.permanentlyBanned ?? 0,
    warned: warnStats?.n ?? 0,
    activeBans: banStats?.activeBans ?? 0,
  };
}

export async function listViolatingAccounts(params: URLSearchParams) {
  const page = normalizePage(params);
  const q = params.get("q")?.trim();
  const category = params.get("category");
  const banStatus = params.get("banStatus") ?? params.get("status");
  const severity = params.get("severity");

  // 1) Candidate violator ids honouring category + severity filters.
  const violConds: SQL[] = [];
  if (category && category !== "all") violConds.push(eq(sxViolations.category, category));
  if (severity && severity !== "all") violConds.push(eq(sxViolations.severity, severity));
  const violWhere = violConds.length ? and(...violConds) : undefined;
  const candidateRows = await db.selectDistinct({ userId: sxViolations.userId }).from(sxViolations).where(violWhere);
  const candidateIds = candidateRows.map((r) => r.userId);
  if (candidateIds.length === 0) {
    return { data: [], pagination: paginationMeta(page, 0), summary: await getViolationsSummary() };
  }

  // 2) User-level search + ban-status filters applied consistently in SQL.
  const conds: SQL[] = [inArray(sxUsers.id, candidateIds)];
  if (q) {
    conds.push(
      or(
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        ilike(sxUsers.email, `%${q}%`),
        ilike(sxUsers.phone, `%${q}%`),
        sql`${sxUsers.id}::text ilike ${`%${q}%`}`,
        sql`exists (select 1 from sx_violations v where v.user_id = ${sxUsers.id} and (v.target_id ilike ${`%${q}%`} or v.post_id::text ilike ${`%${q}%`} or v.comment_id::text ilike ${`%${q}%`} or v.message_id::text ilike ${`%${q}%`} or v.report_id::text ilike ${`%${q}%`}))`,
      ) as SQL,
    );
  }
  if (banStatus && banStatus !== "all") {
    if (banStatus === "warning") {
      conds.push(sql`exists (select 1 from sx_warnings w where w.user_id = ${sxUsers.id})`);
    } else if (["active", "blocked", "suspended", "banned"].includes(banStatus)) {
      conds.push(eq(sxUsers.status, banStatus));
    }
  }
  const where = and(...conds);
  const total = await countRows(sxUsers, where);

  // 3) Stable server-side ordering by most recent violation, then paginate.
  const users = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      email: sxUsers.email,
      phone: sxUsers.phone,
      avatarUrl: sxUsers.avatarUrl,
      status: sxUsers.status,
      suspensionReason: sxUsers.suspensionReason,
      suspendedUntil: sxUsers.suspendedUntil,
      restrictedFeatures: sxUsers.restrictedFeatures,
      verified: sxUsers.verified,
      verifiedTier: sxUsers.verifiedTier,
      accountType: sxUsers.accountType,
      followersCount: sxUsers.followersCount,
      reportsCount: sxUsers.reportsCount,
      createdAt: sxUsers.createdAt,
    })
    .from(sxUsers)
    .where(where)
    .orderBy(sql`(select max(v.violation_date) from sx_violations v where v.user_id = ${sxUsers.id}) desc nulls last`, asc(sxUsers.username))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const ids = users.map((u) => u.id);
  const [viols, warnCounts, banCounts, activeRestrictions] = await Promise.all([
    ids.length
      ? db.select().from(sxViolations).where(inArray(sxViolations.userId, ids)).orderBy(desc(sxViolations.violationDate))
      : Promise.resolve([]),
    ids.length
      ? db.select({ userId: sxWarnings.userId, n: sql<number>`count(*)::int` }).from(sxWarnings).where(inArray(sxWarnings.userId, ids)).groupBy(sxWarnings.userId)
      : Promise.resolve([]),
    ids.length
      ? db.select({ userId: sxAccountRestrictions.userId, n: sql<number>`count(*)::int` }).from(sxAccountRestrictions).where(and(inArray(sxAccountRestrictions.userId, ids), eq(sxAccountRestrictions.actionType, "permanent_ban"))).groupBy(sxAccountRestrictions.userId)
      : Promise.resolve([]),
    ids.length
      ? db.select().from(sxAccountRestrictions).where(and(inArray(sxAccountRestrictions.userId, ids), eq(sxAccountRestrictions.status, "active"))).orderBy(desc(sxAccountRestrictions.createdAt))
      : Promise.resolve([]),
  ]);

  const violsByUser = new Map<string, typeof viols>();
  for (const v of viols) {
    const list = violsByUser.get(v.userId) ?? [];
    list.push(v);
    violsByUser.set(v.userId, list);
  }
  const warnMap = new Map(warnCounts.map((r) => [r.userId, r.n]));
  const banMap = new Map(banCounts.map((r) => [r.userId, r.n]));
  const activeMap = new Map<string, (typeof activeRestrictions)[number]>();
  for (const r of activeRestrictions) if (!activeMap.has(r.userId)) activeMap.set(r.userId, r);

  const data = users.map((u) => {
    const list = violsByUser.get(u.id) ?? [];
    const catCount: Record<string, number> = {};
    for (const v of list) catCount[v.category] = (catCount[v.category] || 0) + 1;
    const primaryCat = Object.entries(catCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? list[0]?.category ?? "unknown";
    const active = activeMap.get(u.id) ?? null;
    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      email: u.email,
      phone: u.phone,
      avatarUrl: u.avatarUrl,
      status: u.status,
      suspensionReason: u.suspensionReason,
      suspendedUntil: u.suspendedUntil ? u.suspendedUntil.toISOString() : null,
      restrictedFeatures: Array.isArray(u.restrictedFeatures) ? u.restrictedFeatures : [],
      verified: u.verified,
      verifiedTier: u.verifiedTier,
      accountType: u.accountType,
      followersCount: u.followersCount,
      reportsCount: u.reportsCount,
      createdAt: u.createdAt.toISOString(),
      violationCategory: primaryCat,
      violationCount: list.length,
      lastViolationDate: list[0]?.violationDate ? list[0].violationDate.toISOString() : null,
      lastViolationCategory: list[0]?.category ?? null,
      warningCount: warnMap.get(u.id) ?? 0,
      banCount: banMap.get(u.id) ?? 0,
      currentBanType: active?.actionType ?? null,
      currentBanUntil: active?.expiresAt ? active.expiresAt.toISOString() : null,
      activeRestrictionId: active?.id ?? null,
    };
  });

  return { data, pagination: paginationMeta(page, total), summary: await getViolationsSummary() };
}

export async function getViolatingAccountDetail(userId: string) {
  await expireElapsedRestrictions(userId);
  const userRows = await db.select().from(sxUsers).where(eq(sxUsers.id, userId)).limit(1);
  if (userRows.length === 0) throw new ApiFailure(404, "not_found", "Account not found on SocialX");
  const u = userRows[0];

  const violations = await db.select().from(sxViolations).where(eq(sxViolations.userId, userId)).orderBy(desc(sxViolations.violationDate));
  const warnings = await db.select().from(sxWarnings).where(eq(sxWarnings.userId, userId)).orderBy(desc(sxWarnings.createdAt));
  const bans = await db
    .select()
    .from(sxAccountRestrictions)
    .where(eq(sxAccountRestrictions.userId, userId))
    .orderBy(desc(sxAccountRestrictions.createdAt))
    .limit(30);
  const sessions = await db.select().from(sxUserSessions).where(eq(sxUserSessions.userId, userId)).orderBy(desc(sxUserSessions.lastActiveAt)).limit(10);

  // Build timeline merging violations, warnings, bans, expirations, unbans
  const timeline: Array<{
    id: string;
    type: "violation" | "warning" | "ban" | "unban" | "expired" | "feature_restriction";
    title: string;
    description: string;
    category: string | null;
    targetType: string | null;
    targetId: string | null;
    adminEmail: string | null;
    date: string;
    metadata: Record<string, unknown> | null;
  }> = [];

  for (const v of violations) {
    timeline.push({
      id: v.id,
      type: "violation",
      title: v.title,
      description: v.description,
      category: v.category,
      targetType: v.targetType,
      targetId: v.targetId,
      adminEmail: v.reviewedBy,
      date: v.violationDate.toISOString(),
      metadata: {
        evidenceType: v.evidenceType,
        isSensitive: v.isSensitive,
        aiScore: v.aiModerationScore,
        targetId: v.targetId,
        reportId: v.reportId,
      },
    });
  }
  for (const w of warnings) {
    timeline.push({
      id: w.id,
      type: "warning",
      title: `Warning Issued — ${w.policyViolated}`,
      description: w.message,
      category: null,
      targetType: w.relatedPostId ? "post" : null,
      targetId: w.relatedPostId,
      adminEmail: w.adminEmail,
      date: w.createdAt.toISOString(),
      metadata: { violationId: w.violationId },
    });
  }
  for (const b of bans) {
    const isBan = ["block", "temporary_suspension", "permanent_ban"].includes(b.actionType);
    const isUnban = b.actionType === "unban" || b.actionType === "unblock";
    const isExpired = b.actionType === "expired";
    timeline.push({
      id: b.id,
      type: isUnban ? "unban" : isExpired ? "expired" : isBan ? "ban" : "feature_restriction",
      title:
        b.actionType === "permanent_ban"
          ? "Permanently Banned"
          : b.actionType === "block" && b.durationHours === 168
            ? "7 Days Ban — কার্যকর হয়েছে"
            : b.actionType === "block" && b.durationHours === 240
              ? "10 Days Ban — কার্যকর হয়েছে"
              : b.actionType === "block"
                ? `Blocked for ${b.durationHours ?? "?"}h`
                : b.actionType === "temporary_suspension"
                  ? `Suspended for ${b.durationHours ?? "?"}h`
                  : isUnban
                    ? "Account Unbanned — Restored"
                    : b.actionType === "expired"
                      ? "Ban Expired — Automatically Lifted"
                      : `Feature Restriction: ${(b.restrictedFeatures as string[])?.join(", ")}`,
      description: b.reason,
      category: null,
      targetType: null,
      targetId: null,
      adminEmail: b.adminEmail,
      date: b.createdAt.toISOString(),
      metadata: {
        durationHours: b.durationHours,
        isPermanent: b.isPermanent,
        status: b.status,
        expiresAt: b.expiresAt ? b.expiresAt.toISOString() : null,
        unblockedBy: b.unblockedBy,
      },
    });
  }

  timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Current violating account summary (reuse list logic for single user)
  const warningCount = warnings.length;
  const banCount = bans.filter((b) => b.actionType === "permanent_ban").length;
  const activeRestriction = bans.find((b) => b.status === "active" && ["block", "temporary_suspension", "permanent_ban"].includes(b.actionType)) ?? null;

  const catCount: Record<string, number> = {};
  for (const v of violations) catCount[v.category] = (catCount[v.category] || 0) + 1;
  const primaryCat = Object.entries(catCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? violations[0]?.category ?? "unknown";

  // Enforcement matrix for this user
  const { evaluateAccountAction } = await import("./account-service");
  const { ENFORCEMENT_ACTIONS } = await import("@/contracts/accounts");
  // @ts-ignore - evaluate needs user object
  const enforcementMatrix = ENFORCEMENT_ACTIONS.map((action) => {
    try {
      return evaluateAccountAction(u as any, action as any);
    } catch {
      return { action, allowed: true, httpStatus: 200, code: "allowed", message: "Permitted" };
    }
  });

  return {
    account: {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      email: u.email,
      phone: (u as any).phone ?? null,
      avatarUrl: u.avatarUrl,
      status: u.status,
      suspensionReason: u.suspensionReason,
      suspendedUntil: u.suspendedUntil ? u.suspendedUntil.toISOString() : null,
      restrictedFeatures: Array.isArray((u as any).restrictedFeatures) ? (u as any).restrictedFeatures : [],
      verified: u.verified,
      verifiedTier: (u as any).verifiedTier ?? null,
      accountType: (u as any).accountType ?? "user",
      followersCount: u.followersCount,
      reportsCount: u.reportsCount,
      createdAt: u.createdAt.toISOString(),
      violationCategory: primaryCat,
      violationCount: violations.length,
      lastViolationDate: violations[0]?.violationDate ? violations[0].violationDate.toISOString() : null,
      lastViolationCategory: violations[0]?.category ?? null,
      warningCount,
      banCount,
      currentBanType: activeRestriction?.actionType ?? null,
      currentBanUntil: activeRestriction?.expiresAt ? activeRestriction.expiresAt.toISOString() : null,
      activeRestrictionId: activeRestriction?.id ?? null,
    },
    violations: violations.map((v) => ({
      id: v.id,
      userId: v.userId,
      category: v.category,
      severity: v.severity,
      targetType: v.targetType,
      targetId: v.targetId,
      title: v.title,
      description: v.description,
      evidenceUrl: v.evidenceUrl,
      evidenceThumbnailUrl: v.evidenceThumbnailUrl,
      evidenceType: v.evidenceType,
      isSensitive: v.isSensitive,
      isIllegal: v.isIllegal,
      postId: v.postId,
      mediaId: v.mediaId,
      commentId: v.commentId,
      messageId: v.messageId,
      reportId: v.reportId,
      aiModerationScore: v.aiModerationScore,
      aiModerationResult: v.aiModerationResult,
      userReportReason: v.userReportReason,
      userReportDetails: v.userReportDetails,
      moderatorNote: v.moderatorNote,
      status: v.status,
      violationDate: v.violationDate.toISOString(),
      createdAt: v.createdAt.toISOString(),
    })),
    warnings: warnings.map((w) => ({
      id: w.id,
      userId: w.userId,
      violationId: w.violationId,
      message: w.message,
      relatedPostId: w.relatedPostId,
      policyViolated: w.policyViolated,
      adminId: w.adminId,
      adminEmail: w.adminEmail,
      createdAt: w.createdAt.toISOString(),
    })),
    bans: bans.map((b) => ({
      id: b.id,
      actionType: b.actionType,
      reason: b.reason,
      internalNote: b.internalNote,
      durationHours: b.durationHours,
      isPermanent: b.isPermanent,
      adminEmail: b.adminEmail,
      adminRole: b.adminRole,
      status: b.status,
      startsAt: b.startsAt.toISOString(),
      expiresAt: b.expiresAt ? b.expiresAt.toISOString() : null,
      unblockedBy: b.unblockedBy,
      unblockedAt: b.unblockedAt ? b.unblockedAt.toISOString() : null,
      createdAt: b.createdAt.toISOString(),
    })),
    timeline,
    activeRestriction: activeRestriction
      ? {
          id: activeRestriction.id,
          actionType: activeRestriction.actionType,
          reason: activeRestriction.reason,
          expiresAt: activeRestriction.expiresAt ? activeRestriction.expiresAt.toISOString() : null,
          isPermanent: activeRestriction.isPermanent,
        }
      : null,
    sessions: sessions.map((s) => ({
      id: s.id,
      device: s.device,
      status: s.status,
      ip: s.ip,
      lastActiveAt: s.lastActiveAt.toISOString(),
    })),
    enforcementMatrix,
  };
}

export async function getViolationDetail(violationId: string) {
  const rows = await db.select().from(sxViolations).where(eq(sxViolations.id, violationId)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Violation record not found");
  const v = rows[0];

  // Fetch related evidence
  let relatedPost: any = null;
  let relatedMedia: any = null;
  let relatedComment: any = null;
  let relatedMessage: any = null;

  if (v.postId) {
    const pr = await db.select().from(sxPosts).where(eq(sxPosts.id, v.postId)).limit(1);
    relatedPost = pr[0] ?? null;
    if (relatedPost) {
      const media = await db.select().from(sxMedia).where(eq(sxMedia.postId, relatedPost.id)).limit(5);
      relatedMedia = media;
    }
  }
  if (v.mediaId) {
    const mr = await db.select().from(sxMedia).where(eq(sxMedia.id, v.mediaId)).limit(1);
    relatedMedia = mr[0] ? [mr[0]] : relatedMedia;
  }
  if (v.commentId) {
    const cr = await db.select().from(sxComments).where(eq(sxComments.id, v.commentId)).limit(1);
    relatedComment = cr[0] ?? null;
  }
  if (v.messageId) {
    const mr = await db.select().from(sxChatMessages).where(eq(sxChatMessages.id, v.messageId)).limit(1);
    relatedMessage = mr[0] ?? null;
  }

  let relatedReport: any = null;
  if (v.reportId) {
    // Could be sxReports or sxMessageReports
    const rr = await db.select().from(sxReports).where(eq(sxReports.id, v.reportId)).limit(1);
    if (rr[0]) relatedReport = rr[0];
    else {
      const mr = await db.select().from(sxMessageReports).where(eq(sxMessageReports.id, v.reportId)).limit(1);
      relatedReport = mr[0] ?? null;
    }
  }

  return {
    violation: {
      id: v.id,
      userId: v.userId,
      category: v.category,
      severity: v.severity,
      targetType: v.targetType,
      targetId: v.targetId,
      title: v.title,
      description: v.description,
      evidenceUrl: v.evidenceUrl,
      evidenceThumbnailUrl: v.evidenceThumbnailUrl,
      evidenceType: v.evidenceType,
      isSensitive: v.isSensitive,
      isIllegal: v.isIllegal,
      postId: v.postId,
      mediaId: v.mediaId,
      commentId: v.commentId,
      messageId: v.messageId,
      reportId: v.reportId,
      aiModerationScore: v.aiModerationScore,
      aiModerationResult: v.aiModerationResult,
      userReportReason: v.userReportReason,
      userReportDetails: v.userReportDetails,
      moderatorNote: v.moderatorNote,
      status: v.status,
      violationDate: v.violationDate.toISOString(),
      createdAt: v.createdAt.toISOString(),
    },
    relatedPost,
    relatedMedia,
    relatedComment,
    relatedMessage,
    relatedReport,
  };
}

export async function sendWarning(
  userId: string,
  input: { message: string; policyViolated: string; violationId?: string; relatedPostId?: string },
  ctx: AdminContext,
) {
  const userRows = await db.select().from(sxUsers).where(eq(sxUsers.id, userId)).limit(1);
  if (userRows.length === 0) throw new ApiFailure(404, "not_found", "Account not found on SocialX");

  const [warning] = await db
    .insert(sxWarnings)
    .values({
      userId,
      violationId: input.violationId || null,
      message: input.message,
      relatedPostId: input.relatedPostId || null,
      policyViolated: input.policyViolated,
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
    })
    .returning();

  return warning;
}
