/**
 * SocialX platform service layer.
 * The ONLY module allowed to read/write SocialX tables. The Admin Console can
 * never import this — it can only reach these operations over HTTP.
 */
import { and, asc, count, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  sxComments,
  sxLikes,
  sxMedia,
  sxMessages,
  sxNotifications,
  sxPlatformSettings,
  sxPosts,
  sxReports,
  sxStories,
  sxUsers,
  sxVerificationRequests,
} from "@/db/schema";
import { ApiFailure } from "./policy";

export type PageQuery = { page: number; pageSize: number };

export function normalizePage(params: URLSearchParams): PageQuery {
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const requested = Number.parseInt(params.get("pageSize") ?? "20", 10) || 20;
  const pageSize = Math.min(100, Math.max(1, requested));
  return { page, pageSize };
}

export function paginationMeta({ page, pageSize }: PageQuery, total: number) {
  const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1 && totalPages > 0,
  };
}

function offset({ page, pageSize }: PageQuery) {
  return (page - 1) * pageSize;
}

function orderFor(sort: string | null, dir: string | null, map: Record<string, SQL | any>) {
  const key = sort && map[sort] ? sort : "createdAt";
  const column = map[key];
  return dir === "asc" ? asc(column) : desc(column);
}

async function countRows(table: any, where?: SQL) {
  const rows = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

const AUTHOR = {
  id: sxUsers.id,
  username: sxUsers.username,
  displayName: sxUsers.displayName,
};

/* ----------------------------- users ----------------------------- */

export async function listUsers(params: URLSearchParams) {
  const { expireElapsedRestrictions } = await import("./account-service");
  await expireElapsedRestrictions();
  const page = normalizePage(params);
  const q = params.get("q");
  const status = params.get("status");
  const verified = params.get("verified");
  const conds: SQL[] = [];
  if (q) {
    conds.push(
      or(
        ilike(sxUsers.username, `%${q}%`),
        ilike(sxUsers.email, `%${q}%`),
        ilike(sxUsers.phone, `%${q}%`),
        ilike(sxUsers.displayName, `%${q}%`),
        sql`${sxUsers.id}::text ilike ${`%${q}%`}`,
      ) as SQL,
    );
  }
  if (status && status !== "all") conds.push(eq(sxUsers.status, status));
  if (verified === "true") conds.push(eq(sxUsers.verified, true));
  if (verified === "false") conds.push(eq(sxUsers.verified, false));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxUsers, where);
  const data = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      email: sxUsers.email,
      phone: sxUsers.phone,
      displayName: sxUsers.displayName,
      avatarUrl: sxUsers.avatarUrl,
      status: sxUsers.status,
      suspensionReason: sxUsers.suspensionReason,
      restrictionMessage: sxUsers.restrictionMessage,
      suspendedUntil: sxUsers.suspendedUntil,
      restrictedFeatures: sxUsers.restrictedFeatures,
      verified: sxUsers.verified,
      verifiedTier: sxUsers.verifiedTier,
      accountType: sxUsers.accountType,
      followersCount: sxUsers.followersCount,
      followingCount: sxUsers.followingCount,
      postsCount: sxUsers.postsCount,
      reportsCount: sxUsers.reportsCount,
      storageBytes: sxUsers.storageBytes,
      lastActiveAt: sxUsers.lastActiveAt,
      createdAt: sxUsers.createdAt,
    })
    .from(sxUsers)
    .where(where)
    .orderBy(orderFor(params.get("sort"), params.get("dir"), {
      createdAt: sxUsers.createdAt,
      username: sxUsers.username,
      followersCount: sxUsers.followersCount,
      postsCount: sxUsers.postsCount,
      storageBytes: sxUsers.storageBytes,
      reportsCount: sxUsers.reportsCount,
    }))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { q, status, verified } };
}

export async function getUser(id: string) {
  const rows = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      email: sxUsers.email,
      displayName: sxUsers.displayName,
      bio: sxUsers.bio,
      avatarUrl: sxUsers.avatarUrl,
      country: sxUsers.country,
      status: sxUsers.status,
      suspensionReason: sxUsers.suspensionReason,
      suspendedUntil: sxUsers.suspendedUntil,
      verified: sxUsers.verified,
      verifiedTier: sxUsers.verifiedTier,
      accountType: sxUsers.accountType,
      followersCount: sxUsers.followersCount,
      followingCount: sxUsers.followingCount,
      postsCount: sxUsers.postsCount,
      reportsCount: sxUsers.reportsCount,
      storageBytes: sxUsers.storageBytes,
      lastActiveAt: sxUsers.lastActiveAt,
      createdAt: sxUsers.createdAt,
    })
    .from(sxUsers)
    .where(eq(sxUsers.id, id))
    .limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "User not found on SocialX");
  return rows[0];
}

async function requireUser(id: string) {
  const rows = await db.select().from(sxUsers).where(eq(sxUsers.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "User not found on SocialX");
  return rows[0];
}

export async function suspendUser(id: string, input: { reason: string; days?: number }) {
  const user = await requireUser(id);
  if (user.status === "banned") throw new ApiFailure(409, "conflict", "User is already permanently banned");
  const until = input.days && input.days > 0 ? new Date(Date.now() + input.days * 86_400_000) : null;
  const updated = await db
    .update(sxUsers)
    .set({
      status: "suspended",
      suspensionReason: input.reason,
      suspendedUntil: until,
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();
  await db
    .update(sxPosts)
    .set({ status: "archived", updatedAt: new Date() })
    .where(and(eq(sxPosts.authorId, id), eq(sxPosts.status, "published")));
  return updated[0];
}

export async function unsuspendUser(id: string) {
  const user = await requireUser(id);
  if (user.status === "active") throw new ApiFailure(409, "conflict", "User is not suspended");
  const updated = await db
    .update(sxUsers)
    .set({ status: "active", suspensionReason: null, suspendedUntil: null, updatedAt: new Date() })
    .where(eq(sxUsers.id, id))
    .returning();
  await db
    .update(sxPosts)
    .set({ status: "published", updatedAt: new Date() })
    .where(and(eq(sxPosts.authorId, id), eq(sxPosts.status, "archived")));
  return updated[0];
}

export async function deleteUser(id: string) {
  await requireUser(id);
  const updated = await db
    .update(sxUsers)
    .set({ status: "deleted", suspensionReason: "Deleted by platform administration", updatedAt: new Date() })
    .where(eq(sxUsers.id, id))
    .returning();
  await db.delete(sxStories).where(eq(sxStories.authorId, id));
  return updated[0];
}

export async function setVerification(id: string, input: { verified: boolean; tier?: string | null }) {
  await requireUser(id);
  const updated = await db
    .update(sxUsers)
    .set({
      verified: input.verified,
      verifiedTier: input.verified ? (input.tier ?? "blue") : null,
      updatedAt: new Date(),
    })
    .where(eq(sxUsers.id, id))
    .returning();
  return updated[0];
}

/* ----------------------------- posts ----------------------------- */

export async function listPosts(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const q = params.get("q");
  const status = params.get("status");
  const type = params.get("type");
  const authorId = params.get("authorId");
  if (q) conds.push(ilike(sxPosts.caption, `%${q}%`));
  if (status && status !== "all") conds.push(eq(sxPosts.status, status));
  if (type && type !== "all") conds.push(eq(sxPosts.type, type));
  if (authorId) conds.push(eq(sxPosts.authorId, authorId));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxPosts, where);
  const data = await db
    .select({
      id: sxPosts.id,
      type: sxPosts.type,
      caption: sxPosts.caption,
      status: sxPosts.status,
      visibility: sxPosts.visibility,
      moderationScore: sxPosts.moderationScore,
      isSensitive: sxPosts.isSensitive,
      likeCount: sxPosts.likeCount,
      commentCount: sxPosts.commentCount,
      shareCount: sxPosts.shareCount,
      viewCount: sxPosts.viewCount,
      removedReason: sxPosts.removedReason,
      createdAt: sxPosts.createdAt,
      author: AUTHOR,
    })
    .from(sxPosts)
    .innerJoin(sxUsers, eq(sxPosts.authorId, sxUsers.id))
    .where(where)
    .orderBy(orderFor(params.get("sort"), params.get("dir"), {
      createdAt: sxPosts.createdAt,
      moderationScore: sxPosts.moderationScore,
      likeCount: sxPosts.likeCount,
      viewCount: sxPosts.viewCount,
    }))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { q, status, type } };
}

async function requirePost(id: string) {
  const rows = await db.select().from(sxPosts).where(eq(sxPosts.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Post not found on SocialX");
  return rows[0];
}

export async function moderatePost(id: string, action: "approve" | "reject", note?: string) {
  const post = await requirePost(id);
  if (post.status === "removed") {
    throw new ApiFailure(409, "conflict", "Removed content must be restored before moderation");
  }
  const status = action === "approve" ? "approved" : "rejected";
  const updated = await db
    .update(sxPosts)
    .set({ status, moderationNote: note ?? null, updatedAt: new Date() })
    .where(eq(sxPosts.id, id))
    .returning();
  await db
    .insert(sxNotifications)
    .values({
      audience: "user",
      userId: post.authorId,
      title: action === "approve" ? "Your post was approved" : "Your post was rejected",
      body:
        action === "approve"
          ? `Your post "${post.caption.slice(0, 60)}" passed moderation and is now live.`
          : `Your post "${post.caption.slice(0, 60)}" violated the SocialX guidelines. ${note ?? ""}`.trim(),
      kind: "moderation",
      severity: action === "approve" ? "info" : "warning",
      sentBy: "moderation",
    })
    .catch(() => undefined);
  return updated[0];
}

export async function removePost(id: string, reason: string) {
  await requirePost(id);
  const updated = await db
    .update(sxPosts)
    .set({ status: "removed", removedReason: reason, updatedAt: new Date() })
    .where(eq(sxPosts.id, id))
    .returning();
  await db.delete(sxComments).where(eq(sxComments.postId, id));
  return updated[0];
}

export async function restorePost(id: string) {
  const post = await requirePost(id);
  if (post.status !== "removed") throw new ApiFailure(409, "conflict", "Post is not removed");
  const updated = await db
    .update(sxPosts)
    .set({ status: "published", removedReason: null, updatedAt: new Date() })
    .where(eq(sxPosts.id, id))
    .returning();
  return updated[0];
}

/* ----------------------------- media ----------------------------- */

export async function listMedia(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const kind = params.get("kind");
  const status = params.get("status");
  const q = params.get("q");
  if (kind && kind !== "all") conds.push(eq(sxMedia.kind, kind));
  if (status && status !== "all") conds.push(eq(sxMedia.status, status));
  if (q) conds.push(ilike(sxUsers.username, `%${q}%`));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxMedia, where);
  const data = await db
    .select({
      id: sxMedia.id,
      kind: sxMedia.kind,
      url: sxMedia.url,
      thumbnailUrl: sxMedia.thumbnailUrl,
      mimeType: sxMedia.mimeType,
      sizeBytes: sxMedia.sizeBytes,
      durationSeconds: sxMedia.durationSeconds,
      status: sxMedia.status,
      createdAt: sxMedia.createdAt,
      owner: AUTHOR,
    })
    .from(sxMedia)
    .innerJoin(sxUsers, eq(sxMedia.ownerId, sxUsers.id))
    .where(where)
    .orderBy(orderFor(params.get("sort"), params.get("dir"), {
      createdAt: sxMedia.createdAt,
      sizeBytes: sxMedia.sizeBytes,
    }))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { kind, status, q } };
}

export async function removeMedia(id: string, reason: string) {
  const rows = await db.select().from(sxMedia).where(eq(sxMedia.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Media object not found");
  const updated = await db
    .update(sxMedia)
    .set({ status: "removed" })
    .where(eq(sxMedia.id, id))
    .returning();
  const owner = updated[0];
  await db
    .update(sxUsers)
    .set({ storageBytes: sql`greatest(${sxUsers.storageBytes} - ${owner.sizeBytes}, 0)` })
    .where(eq(sxUsers.id, owner.ownerId));
  if (owner.postId) {
    await db
      .update(sxPosts)
      .set({ status: "removed", removedReason: reason, updatedAt: new Date() })
      .where(eq(sxPosts.id, owner.postId));
  }
  return updated[0];
}

/* ---------------------------- stories ---------------------------- */

export async function listStories(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  const q = params.get("q");
  if (status && status !== "all") conds.push(eq(sxStories.status, status));
  if (q) conds.push(ilike(sxUsers.username, `%${q}%`));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxStories, where);
  const data = await db
    .select({
      id: sxStories.id,
      caption: sxStories.caption,
      status: sxStories.status,
      viewCount: sxStories.viewCount,
      flagCount: sxStories.flagCount,
      expiresAt: sxStories.expiresAt,
      createdAt: sxStories.createdAt,
      author: AUTHOR,
    })
    .from(sxStories)
    .innerJoin(sxUsers, eq(sxStories.authorId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxStories.createdAt))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { status, q } };
}

export async function removeStory(id: string, reason: string) {
  const rows = await db.select().from(sxStories).where(eq(sxStories.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Story not found");
  const updated = await db
    .update(sxStories)
    .set({ status: "removed" })
    .where(eq(sxStories.id, id))
    .returning();
  void reason;
  return updated[0];
}

/* --------------------------- comments ---------------------------- */

export async function listComments(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  const q = params.get("q");
  const flagged = params.get("flagged");
  if (status && status !== "all") conds.push(eq(sxComments.status, status));
  if (flagged === "true") conds.push(eq(sxComments.flagged, true));
  if (q) conds.push(ilike(sxComments.body, `%${q}%`));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxComments, where);
  const data = await db
    .select({
      id: sxComments.id,
      body: sxComments.body,
      status: sxComments.status,
      likeCount: sxComments.likeCount,
      flagged: sxComments.flagged,
      createdAt: sxComments.createdAt,
      post: { id: sxPosts.id, caption: sxPosts.caption },
      author: AUTHOR,
    })
    .from(sxComments)
    .innerJoin(sxUsers, eq(sxComments.authorId, sxUsers.id))
    .innerJoin(sxPosts, eq(sxComments.postId, sxPosts.id))
    .where(where)
    .orderBy(desc(sxComments.createdAt))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { status, q, flagged } };
}

export async function moderateComment(id: string, action: "hide" | "restore" | "remove") {
  const rows = await db.select().from(sxComments).where(eq(sxComments.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Comment not found");
  const status = action === "hide" ? "hidden" : action === "remove" ? "removed" : "visible";
  const updated = await db.update(sxComments).set({ status }).where(eq(sxComments.id, id)).returning();
  return updated[0];
}

/* ---------------------------- reports ---------------------------- */

export async function listReports(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  const priority = params.get("priority");
  const targetType = params.get("targetType");
  const q = params.get("q");
  if (status && status !== "all") conds.push(eq(sxReports.status, status));
  if (priority && priority !== "all") conds.push(eq(sxReports.priority, priority));
  if (targetType && targetType !== "all") conds.push(eq(sxReports.targetType, targetType));
  if (q) conds.push(or(ilike(sxReports.reason, `%${q}%`), ilike(sxReports.details, `%${q}%`)) as SQL);
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxReports, where);
  const data = await db
    .select({
      id: sxReports.id,
      targetType: sxReports.targetType,
      targetId: sxReports.targetId,
      targetLabel: sxReports.targetLabel,
      reason: sxReports.reason,
      details: sxReports.details,
      status: sxReports.status,
      priority: sxReports.priority,
      assignedTo: sxReports.assignedTo,
      resolutionNote: sxReports.resolutionNote,
      resolvedAt: sxReports.resolvedAt,
      createdAt: sxReports.createdAt,
      reporter: AUTHOR,
    })
    .from(sxReports)
    .leftJoin(sxUsers, eq(sxReports.reporterId, sxUsers.id))
    .where(where)
    .orderBy(orderFor(params.get("sort"), params.get("dir"), {
      createdAt: sxReports.createdAt,
      priority: sxReports.priority,
    }))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { status, priority, targetType, q } };
}

async function requireReport(id: string) {
  const rows = await db.select().from(sxReports).where(eq(sxReports.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Report not found");
  return rows[0];
}

export async function resolveReport(
  id: string,
  input: { action: "resolve" | "dismiss" | "escalate" | "review"; note?: string; adminEmail: string },
) {
  const report = await requireReport(id);
  if (report.status === "resolved" || report.status === "dismissed") {
    throw new ApiFailure(409, "conflict", `Report already ${report.status}`);
  }
  const status =
    input.action === "resolve" ? "resolved" : input.action === "dismiss" ? "dismissed" : input.action === "escalate" ? "escalated" : "in_review";
  const updated = await db
    .update(sxReports)
    .set({
      status,
      assignedTo: input.adminEmail,
      resolutionNote: input.note ?? report.resolutionNote,
      resolvedAt: status === "resolved" || status === "dismissed" ? new Date() : null,
    })
    .where(eq(sxReports.id, id))
    .returning();
  return updated[0];
}

/* ------------------------- verification -------------------------- */

export async function listVerificationRequests(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const status = params.get("status");
  if (status && status !== "all") conds.push(eq(sxVerificationRequests.status, status));
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxVerificationRequests, where);
  const data = await db
    .select({
      id: sxVerificationRequests.id,
      requestedTier: sxVerificationRequests.requestedTier,
      status: sxVerificationRequests.status,
      documentUrl: sxVerificationRequests.documentUrl,
      note: sxVerificationRequests.note,
      reviewedBy: sxVerificationRequests.reviewedBy,
      reviewedAt: sxVerificationRequests.reviewedAt,
      createdAt: sxVerificationRequests.createdAt,
      user: {
        id: sxUsers.id,
        username: sxUsers.username,
        displayName: sxUsers.displayName,
        followersCount: sxUsers.followersCount,
        verified: sxUsers.verified,
      },
    })
    .from(sxVerificationRequests)
    .innerJoin(sxUsers, eq(sxVerificationRequests.userId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxVerificationRequests.createdAt))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { status } };
}

export async function decideVerification(
  id: string,
  input: { approve: boolean; note?: string; adminEmail: string },
) {
  const rows = await db.select().from(sxVerificationRequests).where(eq(sxVerificationRequests.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Verification request not found");
  const request = rows[0];
  if (request.status !== "pending") throw new ApiFailure(409, "conflict", `Request already ${request.status}`);
  const updated = await db
    .update(sxVerificationRequests)
    .set({
      status: input.approve ? "approved" : "rejected",
      reviewedBy: input.adminEmail,
      reviewedAt: new Date(),
      note: input.note ?? request.note,
    })
    .where(eq(sxVerificationRequests.id, id))
    .returning();
  await setVerification(request.userId, { verified: input.approve, tier: request.requestedTier });
  return updated[0];
}

/* ------------------------- notifications ------------------------- */

export async function listNotifications(params: URLSearchParams) {
  const page = normalizePage(params);
  const conds: SQL[] = [];
  const kind = params.get("kind");
  const q = params.get("q");
  if (kind && kind !== "all") conds.push(eq(sxNotifications.kind, kind));
  if (q) conds.push(or(ilike(sxNotifications.title, `%${q}%`), ilike(sxNotifications.body, `%${q}%`)) as SQL);
  const where = conds.length ? and(...conds) : undefined;
  const total = await countRows(sxNotifications, where);
  const data = await db
    .select({
      id: sxNotifications.id,
      audience: sxNotifications.audience,
      title: sxNotifications.title,
      body: sxNotifications.body,
      kind: sxNotifications.kind,
      severity: sxNotifications.severity,
      deliveredCount: sxNotifications.deliveredCount,
      readCount: sxNotifications.readCount,
      sentBy: sxNotifications.sentBy,
      createdAt: sxNotifications.createdAt,
    })
    .from(sxNotifications)
    .where(where)
    .orderBy(desc(sxNotifications.createdAt))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { kind, q } };
}

export async function broadcastNotification(input: {
  audience: string;
  userId?: string | null;
  title: string;
  body: string;
  kind: string;
  severity: string;
  sentBy: string;
}) {
  let recipients = 0;
  if (input.audience === "user" && input.userId) {
    recipients = 1;
  } else {
    const conds: SQL[] = [];
    if (input.audience === "verified") conds.push(eq(sxUsers.verified, true));
    if (input.audience === "creators") conds.push(eq(sxUsers.accountType, "creator"));
    if (input.audience === "suspended") conds.push(eq(sxUsers.status, "suspended"));
    const counted = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(sxUsers)
      .where(conds.length ? and(...conds) : undefined);
    recipients = counted[0]?.n ?? 0;
  }
  const inserted = await db
    .insert(sxNotifications)
    .values({
      audience: input.audience,
      userId: input.audience === "user" ? (input.userId ?? null) : null,
      title: input.title,
      body: input.body,
      kind: input.kind,
      severity: input.severity,
      deliveredCount: recipients,
      sentBy: input.sentBy,
    })
    .returning();
  return { notification: inserted[0], recipients };
}

export async function deleteNotification(id: string) {
  const deleted = await db.delete(sxNotifications).where(eq(sxNotifications.id, id)).returning();
  if (deleted.length === 0) throw new ApiFailure(404, "not_found", "Notification not found");
  return deleted[0];
}

/* ----------------------------- stats ----------------------------- */

const daySql = sql<string>`to_char(date_trunc('day', ${sxUsers.createdAt}), 'YYYY-MM-DD')`;

export async function getStatsOverview() {
  const settingsRow = await db.select().from(sxPlatformSettings).where(eq(sxPlatformSettings.id, "global")).limit(1);
  const settings = settingsRow[0];
  const [userTotals] = await db
    .select({
      users: sql<number>`count(*)::int`,
      activeUsers: sql<number>`count(*) filter (where ${sxUsers.status} = 'active')::int`,
      suspendedUsers: sql<number>`count(*) filter (where ${sxUsers.status} in ('suspended','banned'))::int`,
      verifiedUsers: sql<number>`count(*) filter (where ${sxUsers.verified})::int`,
      signupsLast24h: sql<number>`count(*) filter (where ${sxUsers.createdAt} > now() - interval '24 hours')::int`,
    })
    .from(sxUsers);
  const [postTotals] = await db
    .select({
      posts: sql<number>`count(*)::int`,
      pendingReview: sql<number>`count(*) filter (where ${sxPosts.status} in ('pending_review','rejected'))::int`,
      removedContent: sql<number>`count(*) filter (where ${sxPosts.status} = 'removed')::int`,
      postsLast24h: sql<number>`count(*) filter (where ${sxPosts.createdAt} > now() - interval '24 hours')::int`,
    })
    .from(sxPosts);
  const [commentTotals] = await db.select({ n: count() }).from(sxComments);
  const [storyTotals] = await db.select({ n: count() }).from(sxStories);
  const [reportTotals] = await db
    .select({
      openReports: sql<number>`count(*) filter (where ${sxReports.status} in ('open','in_review','escalated'))::int`,
      criticalReports: sql<number>`count(*) filter (where ${sxReports.priority} = 'critical' and ${sxReports.status} <> 'resolved')::int`,
      reportsLast24h: sql<number>`count(*) filter (where ${sxReports.createdAt} > now() - interval '24 hours')::int`,
    })
    .from(sxReports);
  const [notificationTotals] = await db.select({ n: count() }).from(sxNotifications);
  const [mediaTotals] = await db
    .select({
      photos: sql<number>`count(*) filter (where ${sxMedia.kind} = 'photo')::int`,
      videos: sql<number>`count(*) filter (where ${sxMedia.kind} = 'video')::int`,
      shorts: sql<number>`count(*) filter (where ${sxMedia.kind} = 'short')::int`,
      bytesStored: sql<number>`coalesce(sum(${sxMedia.sizeBytes}) filter (where ${sxMedia.status} <> 'removed'), 0)::float8`,
    })
    .from(sxMedia);
  const signupSeries = await db
    .select({ day: daySql, count: sql<number>`count(*)::int` })
    .from(sxUsers)
    .where(gte(sxUsers.createdAt, sql`now() - interval '14 days'`))
    .groupBy(sql`date_trunc('day', ${sxUsers.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxUsers.createdAt})`);
  const reportSeries = await db
    .select({ status: sxReports.status, count: sql<number>`count(*)::int` })
    .from(sxReports)
    .groupBy(sxReports.status);
  const topFlagged = await db
    .select({ id: sxPosts.id, caption: sxPosts.caption, moderationScore: sxPosts.moderationScore })
    .from(sxPosts)
    .where(or(eq(sxPosts.status, "pending_review"), gte(sxPosts.moderationScore, 50)))
    .orderBy(desc(sxPosts.moderationScore))
    .limit(5);

  const disabledFeatures = Object.entries({
    registration: settings?.registrationEnabled ?? true,
    posts: settings?.postsEnabled ?? true,
    photos: settings?.photoUploadsEnabled ?? true,
    videos: settings?.videoUploadsEnabled ?? true,
    shorts: settings?.shortsEnabled ?? true,
    stories: settings?.storiesEnabled ?? true,
    comments: settings?.commentsEnabled ?? true,
    likes: settings?.likesEnabled ?? true,
    sharing: settings?.sharingEnabled ?? true,
    messaging: settings?.messagingEnabled ?? true,
    notifications: settings?.notificationsEnabled ?? true,
  })
    .filter(([, enabled]) => !enabled)
    .map(([name]) => name);

  return {
    totals: {
      users: userTotals?.users ?? 0,
      activeUsers: userTotals?.activeUsers ?? 0,
      suspendedUsers: userTotals?.suspendedUsers ?? 0,
      verifiedUsers: userTotals?.verifiedUsers ?? 0,
      posts: postTotals?.posts ?? 0,
      pendingReview: postTotals?.pendingReview ?? 0,
      removedContent: postTotals?.removedContent ?? 0,
      comments: commentTotals?.n ?? 0,
      stories: storyTotals?.n ?? 0,
      openReports: reportTotals?.openReports ?? 0,
      criticalReports: reportTotals?.criticalReports ?? 0,
      notifications: notificationTotals?.n ?? 0,
    },
    content: {
      photos: mediaTotals?.photos ?? 0,
      videos: mediaTotals?.videos ?? 0,
      shorts: mediaTotals?.shorts ?? 0,
      bytesStored: mediaTotals?.bytesStored ?? 0,
    },
    growth: {
      signupsLast24h: userTotals?.signupsLast24h ?? 0,
      postsLast24h: postTotals?.postsLast24h ?? 0,
      reportsLast24h: reportTotals?.reportsLast24h ?? 0,
    },
    signupSeries,
    reportSeries,
    topFlagged,
    health: {
      maintenanceMode: settings?.maintenanceMode ?? false,
      emergencyLockdown: settings?.emergencyLockdown ?? false,
      disabledFeatures,
      apiVersion: "1.0.0",
      uptimeSeconds: Math.floor(process.uptime()),
    },
  };
}

/* ---------------------------- storage ---------------------------- */

export async function getStorageSummary() {
  const byKind = await db
    .select({
      kind: sxMedia.kind,
      bytes: sql<number>`coalesce(sum(${sxMedia.sizeBytes}), 0)::float8`,
      objects: sql<number>`count(*)::int`,
    })
    .from(sxMedia)
    .groupBy(sxMedia.kind);
  const topConsumers = await db
    .select({
      id: sxUsers.id,
      username: sxUsers.username,
      displayName: sxUsers.displayName,
      bytes: sxUsers.storageBytes,
    })
    .from(sxUsers)
    .orderBy(desc(sxUsers.storageBytes))
    .limit(10);
  const [totals] = await db
    .select({
      totalBytes: sql<number>`coalesce(sum(${sxMedia.sizeBytes}) filter (where ${sxMedia.status} <> 'removed'), 0)::float8`,
      removedBytes: sql<number>`coalesce(sum(${sxMedia.sizeBytes}) filter (where ${sxMedia.status} = 'removed'), 0)::float8`,
    })
    .from(sxMedia);
  const [messages] = await db
    .select({ bytes: sql<number>`coalesce(sum(${sxMessages.sizeBytes}), 0)::float8` })
    .from(sxMessages);
  return {
    totalBytes: (totals?.totalBytes ?? 0) + (messages?.bytes ?? 0),
    quotaBytes: 5_000_000_000_000,
    byKind,
    topConsumers,
    removedBytes: totals?.removedBytes ?? 0,
  };
}

/* --------------------------- audit logs -------------------------- */

export async function listAuditLogs(params: URLSearchParams) {
  const page = normalizePage(params);
  const { sxAuditLogs } = await import("@/db/schema");
  const conds: SQL[] = [];
  const q = params.get("q");
  const actor = params.get("actor");
  const action = params.get("action");
  if (q) conds.push(or(ilike(sxAuditLogs.action, `%${q}%`), ilike(sxAuditLogs.summary, `%${q}%`)) as SQL);
  if (actor) conds.push(ilike(sxAuditLogs.actorEmail, `%${actor}%`));
  if (action && action !== "all") conds.push(ilike(sxAuditLogs.action, `%${action}%`));
  const where = conds.length ? and(...conds) : undefined;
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
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { q, actor, action } };
}

/* ------------------------- policy reference ---------------------- */

export async function getPolicy() {
  const { ROLE_PERMISSIONS, PERMISSIONS } = await import("@/contracts/rbac");
  return {
    apiVersion: "1.0.0",
    permissions: PERMISSIONS,
    roles: ROLE_PERMISSIONS,
    rateLimit: { windowSeconds: 60, maxRequests: 300 },
    assertionTtlSeconds: 60,
  };
}

/* -------------------- moderation queue aggregate ----------------- */

export async function getModerationQueue(params: URLSearchParams) {
  const page = normalizePage(params);
  const minScore = Number.parseInt(params.get("minScore") ?? "40", 10) || 40;
  const conds: SQL[] = [
    or(eq(sxPosts.status, "pending_review"), gte(sxPosts.moderationScore, minScore)) as SQL,
  ];
  if (params.get("type") && params.get("type") !== "all") conds.push(eq(sxPosts.type, params.get("type") as string));
  const where = and(...conds);
  const total = await countRows(sxPosts, where);
  const data = await db
    .select({
      id: sxPosts.id,
      type: sxPosts.type,
      caption: sxPosts.caption,
      status: sxPosts.status,
      moderationScore: sxPosts.moderationScore,
      isSensitive: sxPosts.isSensitive,
      likeCount: sxPosts.likeCount,
      commentCount: sxPosts.commentCount,
      createdAt: sxPosts.createdAt,
      author: AUTHOR,
    })
    .from(sxPosts)
    .innerJoin(sxUsers, eq(sxPosts.authorId, sxUsers.id))
    .where(where)
    .orderBy(desc(sxPosts.moderationScore))
    .limit(page.pageSize)
    .offset(offset(page));
  return { data, pagination: paginationMeta(page, total), filters: { minScore } };
}

export async function purgeExpiredStories() {
  const deleted = await db
    .delete(sxStories)
    .where(and(eq(sxStories.status, "expired"), sql`${sxStories.expiresAt} < now() - interval '7 days'`))
    .returning({ id: sxStories.id });
  return { removed: deleted.length };
}

export async function recalculateStorage() {
  const rows = await db
    .select({ ownerId: sxMedia.ownerId, bytes: sql<number>`coalesce(sum(${sxMedia.sizeBytes}), 0)::float8` })
    .from(sxMedia)
    .where(inArray(sxMedia.status, ["ready", "processing", "blocked"]))
    .groupBy(sxMedia.ownerId);
  for (const row of rows) {
    await db.update(sxUsers).set({ storageBytes: Math.round(row.bytes) }).where(eq(sxUsers.id, row.ownerId));
  }
  await db.execute(sql`update sx_users set storage_bytes = 0 where status = 'deleted'`);
  const [likes] = await db.select({ n: count() }).from(sxLikes);
  return { recalculatedUsers: rows.length, totalLikes: likes?.n ?? 0 };
}
