/**
 * SocialX platform Account Control & Enforcement service.
 *
 * Enforces account blocks, temporary suspensions, permanent bans, granular
 * feature restrictions, automatic temporary expiration, and active session
 * invalidation directly in the SocialX backend.
 *
 * Blocking or banning an account NEVER deletes the user's account or content,
 * and unblocking NEVER automatically restores content that was independently
 * removed by moderation.
 */
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  sxAccountRestrictions,
  sxPosts,
  sxReports,
  sxUsers,
  sxUserSessions,
} from "@/db/schema";
import {
  ENFORCEMENT_ACTIONS,
  type EnforcementAction,
  type EnforcementVerdict,
} from "@/contracts/accounts";
import { ApiFailure, type AdminContext } from "./policy";
import { normalizePage, paginationMeta } from "./service";

const FULL_ENFORCEMENT_POLICY: Record<string, boolean> = {
  preventLogin: true,
  invalidateSessions: true,
  preventPosting: true,
  preventPhotoUploads: true,
  preventVideoUploads: true,
  preventShortsAndStories: true,
  preventComments: true,
  preventLikesAndSharing: true,
  preventMessaging: true,
  preventApiWrites: true,
};

async function countRows(table: any, where?: SQL) {
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

function buildUserRestrictionMessage(
  status: string,
  reason: string,
  expiresAt: Date | null,
  features?: string[],
): string {
  const untilText = expiresAt
    ? ` until ${expiresAt.toUTCString()}`
    : "";
  if (status === "banned") {
    return `Your SocialX account has been permanently banned. Reason: ${reason}. If you believe this was a mistake, contact SocialX Appeals.`;
  }
  if (status === "blocked") {
    return expiresAt
      ? `Your SocialX account is blocked${untilText}. Reason: ${reason}.`
      : `Your SocialX account is permanently blocked. Reason: ${reason}.`;
  }
  if (status === "suspended") {
    return `Your SocialX account is temporarily suspended${untilText}. Reason: ${reason}.`;
  }
  if (features && features.length > 0) {
    const labelList = features.map((f) => f.replace(/_/g, " ")).join(", ");
    return `Some SocialX features (${labelList}) are restricted on your account${untilText}. Reason: ${reason}.`;
  }
  return `Your SocialX account has an active restriction. Reason: ${reason}.`;
}

/**
 * Automatically expires elapsed temporary blocks, suspensions, and feature
 * restrictions on the SocialX backend so expiration is real and server-driven.
 */
export async function expireElapsedRestrictions(userId?: string): Promise<number> {
  const now = new Date();
  const conds: SQL[] = [
    eq(sxAccountRestrictions.status, "active"),
    sql`${sxAccountRestrictions.expiresAt} is not null`,
    lte(sxAccountRestrictions.expiresAt, now),
  ];
  if (userId) conds.push(eq(sxAccountRestrictions.userId, userId));

  const elapsed = await db
    .update(sxAccountRestrictions)
    .set({ status: "expired" })
    .where(and(...conds))
    .returning();

  const affectedUserIds = new Set<string>(elapsed.map((r) => r.userId));

  // Also detect users with elapsed suspendedUntil on sx_users directly
  const userConds: SQL[] = [
    inArray(sxUsers.status, ["blocked", "suspended"]),
    sql`${sxUsers.suspendedUntil} is not null`,
    lte(sxUsers.suspendedUntil, now),
  ];
  if (userId) userConds.push(eq(sxUsers.id, userId));
  const elapsedUsers = await db.select({ id: sxUsers.id }).from(sxUsers).where(and(...userConds));
  for (const row of elapsedUsers) affectedUserIds.add(row.id);

  for (const uid of affectedUserIds) {
    const [user] = await db.select().from(sxUsers).where(eq(sxUsers.id, uid)).limit(1);
    if (!user || user.status === "deleted" || user.status === "banned") continue;

    // Check remaining active restrictions for this user
    const remaining = await db
      .select()
      .from(sxAccountRestrictions)
      .where(and(eq(sxAccountRestrictions.userId, uid), eq(sxAccountRestrictions.status, "active")))
      .orderBy(desc(sxAccountRestrictions.createdAt));

    const remainingFull = remaining.find((r) =>
      ["block", "temporary_suspension", "permanent_ban"].includes(r.actionType),
    );
    const remainingFeatures = Array.from(
      new Set(
        remaining
          .filter((r) => r.actionType === "feature_restriction")
          .flatMap((r) => (Array.isArray(r.restrictedFeatures) ? (r.restrictedFeatures as string[]) : [])),
      ),
    ) as string[];

    if (!remainingFull) {
      const prevStatus = user.status;
      const messagingStillRestricted = remainingFeatures.includes("messaging");
      await db
        .update(sxUsers)
        .set({
          status: "active",
          suspensionReason: null,
          restrictionMessage:
            remainingFeatures.length > 0
              ? buildUserRestrictionMessage("active", remaining[0]?.reason ?? "Feature restriction", remaining[0]?.expiresAt ? new Date(remaining[0].expiresAt) : null, remainingFeatures)
              : null,
          suspendedUntil: null,
          restrictedFeatures: remainingFeatures,
          chatStatus: messagingStillRestricted ? "restricted" : "active",
          chatEnabled: true,
          updatedAt: now,
        })
        .where(eq(sxUsers.id, uid));

      if (prevStatus !== "active" || elapsed.some((e) => e.userId === uid)) {
        await db.insert(sxAccountRestrictions).values({
          userId: uid,
          actionType: "expired",
          reason: "Temporary restriction duration elapsed automatically",
          previousStatus: prevStatus,
          newStatus: "active",
          restrictedFeatures: remainingFeatures,
          adminId: "system",
          adminEmail: "system@socialx.app",
          adminRole: "system",
          status: "expired",
          startsAt: now,
        });
      }
    } else {
      await db
        .update(sxUsers)
        .set({ restrictedFeatures: remainingFeatures, updatedAt: now })
        .where(eq(sxUsers.id, uid));
    }
  }

  return affectedUserIds.size;
}

/**
 * Evaluates whether a SocialX account is allowed to perform a specific platform action.
 * This is the single source of truth used by both platform API enforcement and admin diagnostics.
 */
export function evaluateAccountAction(
  user: typeof sxUsers.$inferSelect,
  action: EnforcementAction,
): EnforcementVerdict {
  const expiresIso = user.suspendedUntil ? user.suspendedUntil.toISOString() : null;
  const reason = user.suspensionReason ?? "Platform safety policy violation";

  if (user.status === "deleted") {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "account_deleted",
      message: "This SocialX account has been permanently deleted.",
      expiresAt: null,
    };
  }
  if (user.status === "banned") {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "account_banned",
      message: user.restrictionMessage ?? buildUserRestrictionMessage("banned", reason, null),
      expiresAt: null,
    };
  }
  if (user.status === "blocked") {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "account_blocked",
      message: user.restrictionMessage ?? buildUserRestrictionMessage("blocked", reason, user.suspendedUntil),
      expiresAt: expiresIso,
    };
  }
  if (user.status === "suspended") {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "account_suspended",
      message: user.restrictionMessage ?? buildUserRestrictionMessage("suspended", reason, user.suspendedUntil),
      expiresAt: expiresIso,
    };
  }

  // Active account — enforce granular feature restrictions
  const features = Array.isArray(user.restrictedFeatures) ? user.restrictedFeatures : [];
  const deniedBy = (key: string) => features.includes(key);

  if (action === "post" && deniedBy("posting")) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: `Posting is currently restricted on your SocialX account.${user.restrictionMessage ? ` ${user.restrictionMessage}` : ""}`,
      expiresAt: expiresIso,
    };
  }
  if (action === "photo_upload" && (deniedBy("photo_uploads") || deniedBy("posting"))) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: "Photo uploads are currently restricted on your SocialX account.",
      expiresAt: expiresIso,
    };
  }
  if (
    (action === "video_upload" || action === "short_upload" || action === "story_upload") &&
    (deniedBy("video_uploads") || deniedBy("posting"))
  ) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: "Video, Shorts, and Story uploads are currently restricted on your SocialX account.",
      expiresAt: expiresIso,
    };
  }
  if (action === "comment" && deniedBy("comments")) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: "Commenting is currently restricted on your SocialX account.",
      expiresAt: expiresIso,
    };
  }
  if ((action === "like" || action === "share") && deniedBy("sharing")) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: "Liking and sharing are currently restricted on your SocialX account.",
      expiresAt: expiresIso,
    };
  }
  if (action === "message" && (deniedBy("messaging") || !user.chatEnabled || user.chatStatus !== "active")) {
    return {
      action,
      allowed: false,
      httpStatus: 403,
      code: "feature_restricted",
      message: "Messaging is currently restricted on your SocialX account.",
      expiresAt: expiresIso,
    };
  }

  return {
    action,
    allowed: true,
    httpStatus: 200,
    code: "allowed",
    message: "Permitted by SocialX enforcement policy.",
    expiresAt: null,
  };
}

/**
 * Real platform enforcement entrypoint used to verify & enforce restrictions on
 * user sessions and user actions (login, post, uploads, comment, like, share, message).
 */
export async function enforcePlatformAction(input: {
  userId: string;
  action: EnforcementAction;
  sessionId?: string;
}) {
  await expireElapsedRestrictions(input.userId);
  const [user] = await db.select().from(sxUsers).where(eq(sxUsers.id, input.userId)).limit(1);
  if (!user) throw new ApiFailure(404, "not_found", "SocialX user not found");

  // If a sessionId is supplied for a post-login action, verify the session wasn't invalidated
  if (input.sessionId && input.action !== "login") {
    const [session] = await db
      .select()
      .from(sxUserSessions)
      .where(and(eq(sxUserSessions.id, input.sessionId), eq(sxUserSessions.userId, input.userId)))
      .limit(1);
    if (!session || session.status !== "active") {
      throw new ApiFailure(
        401,
        "session_invalidated",
        "Your SocialX session has been invalidated due to an account restriction. Please sign in again when eligible.",
        { revokedReason: session?.revokedReason ?? "session_revoked" },
      );
    }
  }

  const verdict = evaluateAccountAction(user, input.action);
  if (!verdict.allowed) {
    throw new ApiFailure(verdict.httpStatus, verdict.code, verdict.message, {
      action: input.action,
      accountStatus: user.status,
      expiresAt: verdict.expiresAt,
      restrictedFeatures: user.restrictedFeatures,
    });
  }

  return {
    ok: true as const,
    allowed: true,
    action: input.action,
    userId: user.id,
    username: user.username,
    accountStatus: user.status,
    sessionVersion: user.sessionVersion,
  };
}

async function invalidateUserSessions(userId: string, reason: string): Promise<number> {
  const revoked = await db
    .update(sxUserSessions)
    .set({ status: "revoked", revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(sxUserSessions.userId, userId), eq(sxUserSessions.status, "active")))
    .returning({ id: sxUserSessions.id });
  return revoked.length;
}

async function requireUser(id: string) {
  await expireElapsedRestrictions(id);
  const rows = await db.select().from(sxUsers).where(eq(sxUsers.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Account not found on SocialX");
  return rows[0];
}

function shapeActiveRestriction(row: typeof sxAccountRestrictions.$inferSelect | null) {
  if (!row) return null;
  return {
    id: row.id,
    actionType: row.actionType,
    reason: row.reason,
    internalNote: row.internalNote,
    durationHours: row.durationHours,
    isPermanent: row.isPermanent,
    restrictedFeatures: Array.isArray(row.restrictedFeatures) ? row.restrictedFeatures : [],
    adminId: row.adminId,
    adminEmail: row.adminEmail,
    startsAt: row.startsAt.toISOString(),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    sessionsInvalidated: row.sessionsInvalidated,
    createdAt: row.createdAt.toISOString(),
  };
}

/* ----------------------------- summary ----------------------------- */

export async function getAccountSummary() {
  await expireElapsedRestrictions();
  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${sxUsers.status} = 'active')::int`,
      blocked: sql<number>`count(*) filter (where ${sxUsers.status} = 'blocked')::int`,
      suspended: sql<number>`count(*) filter (where ${sxUsers.status} = 'suspended')::int`,
      banned: sql<number>`count(*) filter (where ${sxUsers.status} = 'banned')::int`,
      featureRestricted: sql<number>`count(*) filter (where ${sxUsers.status} = 'active' and jsonb_array_length(${sxUsers.restrictedFeatures}) > 0)::int`,
      verified: sql<number>`count(*) filter (where ${sxUsers.verified})::int`,
      reported: sql<number>`count(*) filter (where ${sxUsers.reportsCount} > 0 or exists (select 1 from sx_reports r where r.target_id = sx_users.id) or exists (select 1 from sx_message_reports mr where mr.reported_user_id = sx_users.id))::int`,
    })
    .from(sxUsers);
  const [sessions] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxUserSessions)
    .where(eq(sxUserSessions.status, "active"));
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxAccountRestrictions)
    .where(gte(sxAccountRestrictions.createdAt, new Date(Date.now() - 86400000)));

  return {
    total: counts?.total ?? 0,
    active: counts?.active ?? 0,
    blocked: counts?.blocked ?? 0,
    suspended: counts?.suspended ?? 0,
    banned: counts?.banned ?? 0,
    featureRestricted: counts?.featureRestricted ?? 0,
    verified: counts?.verified ?? 0,
    reported: counts?.reported ?? 0,
    activeSessions: sessions?.n ?? 0,
    restrictionsLast24h: recent?.n ?? 0,
  };
}

/* -------------------------- list accounts -------------------------- */

export async function listAccounts(params: URLSearchParams) {
  await expireElapsedRestrictions();
  const page = normalizePage(params);
  const q = params.get("q")?.trim();
  const status = params.get("status");
  const filter = params.get("filter");
  const verified = params.get("verified");
  const reported = params.get("reported");

  const conds: SQL[] = [];
  if (q) {
    conds.push(
      or(
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        ilike(sxUsers.email, `%${q}%`),
        ilike(sxUsers.phone, `%${q}%`),
        sql`${sxUsers.id}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }

  const effectiveStatus = status && status !== "all" ? status : null;
  if (effectiveStatus) {
    if (effectiveStatus === "restricted") {
      conds.push(sql`jsonb_array_length(${sxUsers.restrictedFeatures}) > 0`);
    } else {
      conds.push(eq(sxUsers.status, effectiveStatus));
    }
  }
  if (filter === "active") conds.push(eq(sxUsers.status, "active"));
  if (filter === "blocked") conds.push(eq(sxUsers.status, "blocked"));
  if (filter === "suspended") conds.push(eq(sxUsers.status, "suspended"));
  if (filter === "banned") conds.push(eq(sxUsers.status, "banned"));
  if (filter === "restricted") conds.push(sql`jsonb_array_length(${sxUsers.restrictedFeatures}) > 0`);
  if (filter === "verified" || verified === "true") conds.push(eq(sxUsers.verified, true));
  if (verified === "false") conds.push(eq(sxUsers.verified, false));
  if (filter === "reported" || reported === "true") {
    conds.push(
      sql`(${sxUsers.reportsCount} > 0 or exists (select 1 from sx_reports r where r.target_id = sx_users.id) or exists (select 1 from sx_message_reports mr where mr.reported_user_id = sx_users.id))`,
    );
  }

  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxUsers, where);
  const sort = params.get("sort");
  const dir = params.get("dir");
  const sortCol =
    sort === "username"
      ? sxUsers.username
      : sort === "reports"
        ? sxUsers.reportsCount
        : sort === "lastActive"
          ? sxUsers.lastActiveAt
          : sxUsers.createdAt;

  const rows = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      email: sxUsers.email,
      phone: sxUsers.phone,
      avatarUrl: sxUsers.avatarUrl,
      status: sxUsers.status,
      suspensionReason: sxUsers.suspensionReason,
      restrictionMessage: sxUsers.restrictionMessage,
      suspendedUntil: sxUsers.suspendedUntil,
      restrictedFeatures: sxUsers.restrictedFeatures,
      sessionVersion: sxUsers.sessionVersion,
      verified: sxUsers.verified,
      verifiedTier: sxUsers.verifiedTier,
      accountType: sxUsers.accountType,
      followersCount: sxUsers.followersCount,
      followingCount: sxUsers.followingCount,
      postsCount: sxUsers.postsCount,
      reportsCount: sxUsers.reportsCount,
      chatStatus: sxUsers.chatStatus,
      lastActiveAt: sxUsers.lastActiveAt,
      createdAt: sxUsers.createdAt,
    })
    .from(sxUsers)
    .where(where)
    .orderBy(dir === "asc" ? asc(sortCol) : desc(sortCol))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const ids = rows.map((r) => r.id);
  const activeMap = new Map<string, typeof sxAccountRestrictions.$inferSelect>();
  const sessionCountMap = new Map<string, number>();
  if (ids.length > 0) {
    const [activeRows, sessionCounts] = await Promise.all([
      db
        .select()
        .from(sxAccountRestrictions)
        .where(and(inArray(sxAccountRestrictions.userId, ids), eq(sxAccountRestrictions.status, "active")))
        .orderBy(desc(sxAccountRestrictions.createdAt)),
      db
        .select({
          userId: sxUserSessions.userId,
          n: sql<number>`count(*)::int`,
        })
        .from(sxUserSessions)
        .where(and(inArray(sxUserSessions.userId, ids), eq(sxUserSessions.status, "active")))
        .groupBy(sxUserSessions.userId),
    ]);
    for (const r of activeRows) {
      if (!activeMap.has(r.userId)) activeMap.set(r.userId, r);
    }
    for (const s of sessionCounts) {
      sessionCountMap.set(s.userId, s.n);
    }
  }

  const data = rows.map((r) => ({
    ...r,
    activeSessionsCount: sessionCountMap.get(r.id) ?? 0,
    restrictedFeatures: Array.isArray(r.restrictedFeatures) ? r.restrictedFeatures : [],
    suspendedUntil: r.suspendedUntil ? r.suspendedUntil.toISOString() : null,
    lastActiveAt: r.lastActiveAt ? r.lastActiveAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    activeRestriction: shapeActiveRestriction(activeMap.get(r.id) ?? null),
  }));

  return { data, pagination: paginationMeta(page, total), filters: { q, status, filter, verified, reported } };
}

/* ------------------------- account details ------------------------- */

export async function getAccountDetail(id: string) {
  const user = await requireUser(id);
  const sessions = await db
    .select()
    .from(sxUserSessions)
    .where(eq(sxUserSessions.userId, id))
    .orderBy(desc(sxUserSessions.lastActiveAt))
    .limit(20);

  const historyRows = await db
    .select()
    .from(sxAccountRestrictions)
    .where(eq(sxAccountRestrictions.userId, id))
    .orderBy(desc(sxAccountRestrictions.createdAt))
    .limit(50);

  const activeRestriction = historyRows.find((r) => r.status === "active") ?? null;
  const activeSessionsCount = sessions.filter((s) => s.status === "active").length;

  const [removedPosts] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxPosts)
    .where(and(eq(sxPosts.authorId, id), eq(sxPosts.status, "removed")));

  const enforcementMatrix = ENFORCEMENT_ACTIONS.map((action) => evaluateAccountAction(user, action));

  return {
    account: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      status: user.status,
      suspensionReason: user.suspensionReason,
      restrictionMessage: user.restrictionMessage,
      suspendedUntil: user.suspendedUntil ? user.suspendedUntil.toISOString() : null,
      restrictedFeatures: Array.isArray(user.restrictedFeatures) ? user.restrictedFeatures : [],
      sessionVersion: user.sessionVersion,
      activeSessionsCount,
      verified: user.verified,
      verifiedTier: user.verifiedTier,
      accountType: user.accountType,
      followersCount: user.followersCount,
      followingCount: user.followingCount,
      postsCount: user.postsCount,
      reportsCount: user.reportsCount,
      chatStatus: user.chatStatus,
      activeRestriction: shapeActiveRestriction(activeRestriction),
      lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
    },
    sessions: sessions.map((s) => ({
      id: s.id,
      device: s.device,
      ip: s.ip,
      status: s.status,
      revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
      revokedReason: s.revokedReason,
      lastActiveAt: s.lastActiveAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
    })),
    history: historyRows.map((h) => ({
      id: h.id,
      userId: h.userId,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        status: user.status,
      },
      actionType: h.actionType,
      reason: h.reason,
      internalNote: h.internalNote,
      durationHours: h.durationHours,
      isPermanent: h.isPermanent,
      restrictedFeatures: Array.isArray(h.restrictedFeatures) ? h.restrictedFeatures : [],
      enforcementPolicy: h.enforcementPolicy,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      adminId: h.adminId,
      adminEmail: h.adminEmail,
      adminRole: h.adminRole,
      startsAt: h.startsAt.toISOString(),
      expiresAt: h.expiresAt ? h.expiresAt.toISOString() : null,
      status: h.status,
      unblockedBy: h.unblockedBy,
      unblockedById: h.unblockedById,
      unblockedAt: h.unblockedAt ? h.unblockedAt.toISOString() : null,
      unblockReason: h.unblockReason,
      sessionsInvalidated: h.sessionsInvalidated,
      createdAt: h.createdAt.toISOString(),
    })),
    enforcementMatrix,
    removedModerationPostsCount: removedPosts?.n ?? 0,
  };
}

/* --------------------- block / suspend / ban ----------------------- */

export async function blockAccount(
  id: string,
  input: {
    reason: string;
    internalNote?: string;
    durationHours?: number | null;
    isPermanent?: boolean;
    enforcementPolicy?: Record<string, boolean>;
  },
  ctx: AdminContext,
) {
  const user = await requireUser(id);
  if (user.status === "deleted") {
    throw new ApiFailure(409, "conflict", "Cannot block a permanently deleted account");
  }
  const previousStatus = user.status;
  const isPermanent = Boolean(input.isPermanent || !input.durationHours);
  const durationHours = isPermanent ? null : Math.max(1, input.durationHours ?? 24);
  const expiresAt = durationHours ? new Date(Date.now() + durationHours * 3600000) : null;
  const policy = { ...FULL_ENFORCEMENT_POLICY, ...(input.enforcementPolicy ?? {}) };
  const restrictionMessage = buildUserRestrictionMessage("blocked", input.reason, expiresAt);

  const sessionsInvalidated = policy.invalidateSessions
    ? await invalidateUserSessions(id, `account_blocked: ${input.reason}`)
    : 0;

  // Preserve existing account data and posts untouched per retention policy
  const [updated] = await db
    .update(sxUsers)
    .set({
      status: "blocked",
      suspensionReason: input.reason,
      restrictionMessage,
      suspendedUntil: expiresAt,
      sessionVersion: user.sessionVersion + 1,
      chatStatus: "disabled",
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();

  const [record] = await db
    .insert(sxAccountRestrictions)
    .values({
      userId: id,
      actionType: "block",
      reason: input.reason,
      internalNote: input.internalNote?.trim() || null,
      durationHours,
      isPermanent,
      restrictedFeatures: ["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"],
      enforcementPolicy: policy,
      previousStatus,
      newStatus: "blocked",
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      expiresAt,
      status: "active",
      sessionsInvalidated,
    })
    .returning();

  return { user: updated, record, sessionsInvalidated };
}

export async function temporarySuspendAccount(
  id: string,
  input: { reason: string; internalNote?: string; durationHours: number },
  ctx: AdminContext,
) {
  const user = await requireUser(id);
  if (user.status === "deleted") {
    throw new ApiFailure(409, "conflict", "Cannot suspend a permanently deleted account");
  }
  if (user.status === "banned") {
    throw new ApiFailure(409, "conflict", "Account is permanently banned; lift the ban before applying a temporary suspension");
  }
  const previousStatus = user.status;
  const durationHours = Math.max(1, input.durationHours);
  const expiresAt = new Date(Date.now() + durationHours * 3600000);
  const restrictionMessage = buildUserRestrictionMessage("suspended", input.reason, expiresAt);
  const sessionsInvalidated = await invalidateUserSessions(id, `temporary_suspension: ${input.reason}`);

  const [updated] = await db
    .update(sxUsers)
    .set({
      status: "suspended",
      suspensionReason: input.reason,
      restrictionMessage,
      suspendedUntil: expiresAt,
      sessionVersion: user.sessionVersion + 1,
      chatStatus: "restricted",
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();

  const [record] = await db
    .insert(sxAccountRestrictions)
    .values({
      userId: id,
      actionType: "temporary_suspension",
      reason: input.reason,
      internalNote: input.internalNote?.trim() || null,
      durationHours,
      isPermanent: false,
      restrictedFeatures: ["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"],
      enforcementPolicy: FULL_ENFORCEMENT_POLICY,
      previousStatus,
      newStatus: "suspended",
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      expiresAt,
      status: "active",
      sessionsInvalidated,
    })
    .returning();

  return { user: updated, record, sessionsInvalidated };
}

export async function permanentlyBanAccount(
  id: string,
  input: { reason: string; internalNote?: string; confirmPermanent: boolean },
  ctx: AdminContext,
) {
  if (!input.confirmPermanent) {
    throw new ApiFailure(400, "confirmation_required", "Explicit confirmation is required for a permanent ban");
  }
  const user = await requireUser(id);
  if (user.status === "deleted") {
    throw new ApiFailure(409, "conflict", "Account is already permanently deleted");
  }
  const previousStatus = user.status;
  const restrictionMessage = buildUserRestrictionMessage("banned", input.reason, null);
  const sessionsInvalidated = await invalidateUserSessions(id, `permanent_ban: ${input.reason}`);

  const [updated] = await db
    .update(sxUsers)
    .set({
      status: "banned",
      suspensionReason: input.reason,
      restrictionMessage,
      suspendedUntil: null,
      sessionVersion: user.sessionVersion + 1,
      chatStatus: "disabled",
      chatEnabled: false,
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();

  const [record] = await db
    .insert(sxAccountRestrictions)
    .values({
      userId: id,
      actionType: "permanent_ban",
      reason: input.reason,
      internalNote: input.internalNote?.trim() || null,
      durationHours: null,
      isPermanent: true,
      restrictedFeatures: ["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"],
      enforcementPolicy: FULL_ENFORCEMENT_POLICY,
      previousStatus,
      newStatus: "banned",
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      expiresAt: null,
      status: "active",
      sessionsInvalidated,
    })
    .returning();

  return { user: updated, record, sessionsInvalidated };
}

export async function restrictAccountFeatures(
  id: string,
  input: { features: string[]; reason: string; internalNote?: string; durationHours?: number | null },
  ctx: AdminContext,
) {
  const user = await requireUser(id);
  if (user.status === "deleted") {
    throw new ApiFailure(409, "conflict", "Cannot restrict features on a deleted account");
  }
  const previousStatus = user.status;
  const durationHours = input.durationHours && input.durationHours > 0 ? input.durationHours : null;
  const expiresAt = durationHours ? new Date(Date.now() + durationHours * 3600000) : null;
  const merged = Array.from(new Set([...(Array.isArray(user.restrictedFeatures) ? user.restrictedFeatures : []), ...input.features]));
  const restrictionMessage = buildUserRestrictionMessage(user.status, input.reason, expiresAt, merged);

  const [updated] = await db
    .update(sxUsers)
    .set({
      restrictedFeatures: merged,
      restrictionMessage,
      chatStatus: merged.includes("messaging") ? "restricted" : user.chatStatus,
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();

  const [record] = await db
    .insert(sxAccountRestrictions)
    .values({
      userId: id,
      actionType: "feature_restriction",
      reason: input.reason,
      internalNote: input.internalNote?.trim() || null,
      durationHours,
      isPermanent: !durationHours,
      restrictedFeatures: input.features,
      enforcementPolicy: Object.fromEntries(input.features.map((f) => [f, true])),
      previousStatus,
      newStatus: user.status,
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      expiresAt,
      status: "active",
      sessionsInvalidated: 0,
    })
    .returning();

  return { user: updated, record };
}

export async function unblockAccount(
  id: string,
  input: { reason?: string; internalNote?: string },
  ctx: AdminContext,
) {
  const user = await requireUser(id);
  if (user.status === "deleted") {
    throw new ApiFailure(409, "conflict", "Deleted accounts cannot be unblocked");
  }
  const existingFeatures = Array.isArray(user.restrictedFeatures) ? user.restrictedFeatures : [];
  const activeRestrictions = await db
    .select()
    .from(sxAccountRestrictions)
    .where(and(eq(sxAccountRestrictions.userId, id), eq(sxAccountRestrictions.status, "active")))
    .orderBy(desc(sxAccountRestrictions.createdAt));

  if (user.status === "active" && existingFeatures.length === 0 && activeRestrictions.length === 0) {
    throw new ApiFailure(409, "conflict", "Account is already active with no restrictions to lift");
  }

  const previousStatus = user.status;
  const unblockReason = input.reason?.trim() || "Account access restored by platform administration";
  const now = new Date();

  // Lift all active restrictions — never restore content independently removed by moderation!
  const lifted = await db
    .update(sxAccountRestrictions)
    .set({
      status: "lifted",
      unblockedBy: ctx.adminEmail,
      unblockedById: ctx.adminId,
      unblockedAt: now,
      unblockReason,
    })
    .where(and(eq(sxAccountRestrictions.userId, id), eq(sxAccountRestrictions.status, "active")))
    .returning();

  const [updated] = await db
    .update(sxUsers)
    .set({
      status: "active",
      suspensionReason: null,
      restrictionMessage: null,
      suspendedUntil: null,
      restrictedFeatures: [],
      chatEnabled: true,
      chatStatus: "active",
      updatedAt: now,
    })
    .where(eq(sxUsers.id, id))
    .returning();

  const [unblockRecord] = await db
    .insert(sxAccountRestrictions)
    .values({
      userId: id,
      actionType: "unblock",
      reason: unblockReason,
      internalNote: input.internalNote?.trim() || null,
      previousStatus,
      newStatus: "active",
      restrictedFeatures: [],
      adminId: ctx.adminId,
      adminEmail: ctx.adminEmail,
      adminRole: ctx.role,
      status: "lifted",
      unblockedBy: ctx.adminEmail,
      unblockedById: ctx.adminId,
      unblockedAt: now,
      unblockReason,
      sessionsInvalidated: 0,
    })
    .returning();

  return {
    user: updated,
    liftedCount: lifted.length,
    record: unblockRecord,
    previousBlock: activeRestrictions[0] ? shapeActiveRestriction(activeRestrictions[0]) : null,
  };
}

/* --------------------- restriction history ------------------------- */

export async function listRestrictionHistory(params: URLSearchParams) {
  await expireElapsedRestrictions();
  const page = normalizePage(params);
  const q = params.get("q")?.trim();
  const actionType = params.get("actionType");
  const status = params.get("status");
  const userId = params.get("userId")?.trim();

  const conds: SQL[] = [];
  if (actionType && actionType !== "all") conds.push(eq(sxAccountRestrictions.actionType, actionType));
  if (status && status !== "all") conds.push(eq(sxAccountRestrictions.status, status));
  if (userId) conds.push(eq(sxAccountRestrictions.userId, userId));
  if (q) {
    conds.push(
      or(
        ilike(sxAccountRestrictions.reason, `%${q}%`),
        ilike(sxAccountRestrictions.adminEmail, `%${q}%`),
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        sql`${sxAccountRestrictions.userId}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  const where = conds.length ? and(...conds) : undefined;
  const totalRows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxAccountRestrictions)
    .leftJoin(sxUsers, eq(sxAccountRestrictions.userId, sxUsers.id))
    .where(where);
  const total = totalRows[0]?.n ?? 0;

  const rows = await db
    .select({
      id: sxAccountRestrictions.id,
      userId: sxAccountRestrictions.userId,
      actionType: sxAccountRestrictions.actionType,
      reason: sxAccountRestrictions.reason,
      internalNote: sxAccountRestrictions.internalNote,
      durationHours: sxAccountRestrictions.durationHours,
      isPermanent: sxAccountRestrictions.isPermanent,
      restrictedFeatures: sxAccountRestrictions.restrictedFeatures,
      enforcementPolicy: sxAccountRestrictions.enforcementPolicy,
      previousStatus: sxAccountRestrictions.previousStatus,
      newStatus: sxAccountRestrictions.newStatus,
      adminId: sxAccountRestrictions.adminId,
      adminEmail: sxAccountRestrictions.adminEmail,
      adminRole: sxAccountRestrictions.adminRole,
      startsAt: sxAccountRestrictions.startsAt,
      expiresAt: sxAccountRestrictions.expiresAt,
      status: sxAccountRestrictions.status,
      unblockedBy: sxAccountRestrictions.unblockedBy,
      unblockedById: sxAccountRestrictions.unblockedById,
      unblockedAt: sxAccountRestrictions.unblockedAt,
      unblockReason: sxAccountRestrictions.unblockReason,
      sessionsInvalidated: sxAccountRestrictions.sessionsInvalidated,
      createdAt: sxAccountRestrictions.createdAt,
      user: {
        id: sxUsers.id,
        username: sxUsers.username,
        displayName: sxUsers.displayName,
        avatarUrl: sxUsers.avatarUrl,
        status: sxUsers.status,
      },
    })
    .from(sxAccountRestrictions)
    .leftJoin(sxUsers, eq(sxAccountRestrictions.userId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxAccountRestrictions.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);

  const data = rows.map((h) => ({
    ...h,
    restrictedFeatures: Array.isArray(h.restrictedFeatures) ? h.restrictedFeatures : [],
    startsAt: h.startsAt.toISOString(),
    expiresAt: h.expiresAt ? h.expiresAt.toISOString() : null,
    unblockedAt: h.unblockedAt ? h.unblockedAt.toISOString() : null,
    createdAt: h.createdAt.toISOString(),
  }));

  return { data, pagination: paginationMeta(page, total), filters: { q, actionType, status, userId } };
}

void sxReports;
