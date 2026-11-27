/**
 * Idempotent seed for SocialX Account Control (v3):
 *  - Adds phone numbers to existing SocialX users
 *  - Seeds active user sessions (sx_user_sessions) so session invalidation is real
 *  - Seeds realistic account restriction history (blocked, suspended, banned,
 *    feature-restricted, and lifted history) without deleting user content
 *
 *   node scripts/seed-accounts-v3.mjs
 */
import { config } from "dotenv";
import { Client } from "pg";

config();
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");

const DEVICES = [
  "iPhone 16 Pro · SocialX iOS 4.8",
  "Pixel 9 · SocialX Android 4.8",
  "Chrome 131 · macOS Web",
  "Safari 18 · iPadOS",
  "Firefox 133 · Windows Web",
];

const COUNTRY_CODES = {
  US: "+1",
  CA: "+1",
  BR: "+55",
  DE: "+49",
  IN: "+91",
  NG: "+234",
  JP: "+81",
  ES: "+34",
};

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  const users = (
    await client.query(`select id, username, country, status, suspension_reason, suspended_until, created_at from sx_users order by created_at asc`)
  ).rows;

  // 1. Populate phone numbers where missing
  let phoneUpdated = 0;
  for (let i = 0; i < users.length; i += 1) {
    const u = users[i];
    const cc = COUNTRY_CODES[u.country] ?? "+1";
    const num = `${cc}-555-${String(100 + i * 7).slice(-3)}-${String(1000 + i * 137).slice(-4)}`;
    const res = await client.query(`update sx_users set phone = $2 where id = $1 and phone is null`, [u.id, num]);
    phoneUpdated += res.rowCount ?? 0;
  }

  // 2. Seed active user sessions if empty
  const existingSessions = (await client.query(`select count(*)::int n from sx_user_sessions`)).rows[0].n;
  let sessionsSeeded = 0;
  if (existingSessions === 0) {
    for (let i = 0; i < users.length; i += 1) {
      const u = users[i];
      if (u.status === "deleted") continue;
      const isRestricted = u.status === "banned" || u.status === "suspended" || u.status === "blocked";
      const sessionCount = isRestricted ? 1 : (i % 3) + 1;
      for (let s = 0; s < sessionCount; s += 1) {
        const device = DEVICES[(i + s) % DEVICES.length];
        const ip = `198.51.${10 + (i % 200)}.${20 + ((i * 7 + s * 13) % 220)}`;
        await client.query(
          `insert into sx_user_sessions (user_id, device, ip, status, revoked_at, revoked_reason, last_active_at, created_at)
           values ($1, $2, $3, $4, $5, $6, now() - ($7 || ' hours')::interval, now() - ($8 || ' days')::interval)`,
          [
            u.id,
            device,
            ip,
            isRestricted ? "revoked" : "active",
            isRestricted ? new Date(Date.now() - 12 * 3600000) : null,
            isRestricted ? `account_${u.status}` : null,
            String((i + s) % 48),
            String(2 + ((i + s) % 30)),
          ],
        );
        sessionsSeeded += 1;
      }
    }
  }

  // 3. Seed realistic account restriction records if empty
  const existingRestrictions = (await client.query(`select count(*)::int n from sx_account_restrictions`)).rows[0].n;
  let restrictionsSeeded = 0;
  if (existingRestrictions === 0) {
    const activeUsers = users.filter((u) => u.status === "active");

    // Record existing suspended & banned accounts in sx_account_restrictions
    for (const u of users) {
      if (u.status === "suspended") {
        await client.query(
          `insert into sx_account_restrictions
            (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, sessions_invalidated, created_at)
           values ($1, 'temporary_suspension', $2, 'Initial platform enforcement sync', 168, false, $3, 'active', 'suspended', 'seed-admin', 'ops.admin@socialxadmin.io', 'admin', now() - interval '2 days', coalesce($4, now() + interval '5 days'), 'active', 1, now() - interval '2 days')`,
          [
            u.id,
            u.suspension_reason ?? "Repeated guideline violations",
            JSON.stringify(["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"]),
            u.suspended_until,
          ],
        );
        restrictionsSeeded += 1;
      } else if (u.status === "banned") {
        await client.query(
          `insert into sx_account_restrictions
            (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, sessions_invalidated, created_at)
           values ($1, 'permanent_ban', $2, 'Confirmed severe repeat offense', null, true, $3, 'active', 'banned', 'seed-super', 'socialxadmin@gmail.com', 'super_admin', now() - interval '9 days', null, 'active', 2, now() - interval '9 days')`,
          [
            u.id,
            u.suspension_reason ?? "Permanent ban after repeated violations",
            JSON.stringify(["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"]),
          ],
        );
        restrictionsSeeded += 1;
      }
    }

    // Block 2 active accounts (one 7-day block, one permanent block)
    if (activeUsers.length >= 6) {
      const b1 = activeUsers[activeUsers.length - 1];
      const b1Expires = new Date(Date.now() + 7 * 86400000);
      await client.query(
        `update sx_users set status = 'blocked', suspension_reason = $2, restriction_message = $3, suspended_until = $4, session_version = session_version + 1, chat_status = 'disabled' where id = $1`,
        [
          b1.id,
          "Automated spam posting and suspicious link distribution",
          `Your SocialX account is blocked until ${b1Expires.toUTCString()}. Reason: Automated spam posting and suspicious link distribution.`,
          b1Expires,
        ],
      );
      await client.query(`update sx_user_sessions set status = 'revoked', revoked_at = now(), revoked_reason = 'account_blocked' where user_id = $1 and status = 'active'`, [b1.id]);
      await client.query(
        `insert into sx_account_restrictions
          (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, sessions_invalidated, created_at)
         values ($1, 'block', 'Automated spam posting and suspicious link distribution', 'Flagged by anti-spam pipeline', 168, false, $2, 'active', 'blocked', 'seed-super', 'socialxadmin@gmail.com', 'super_admin', now() - interval '6 hours', $3, 'active', 2, now() - interval '6 hours')`,
        [
          b1.id,
          JSON.stringify(["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"]),
          b1Expires,
        ],
      );
      restrictionsSeeded += 1;

      const b2 = activeUsers[activeUsers.length - 2];
      await client.query(
        `update sx_users set status = 'blocked', suspension_reason = $2, restriction_message = $3, suspended_until = null, session_version = session_version + 1, chat_status = 'disabled' where id = $1`,
        [
          b2.id,
          "Impersonation of a verified public creator",
          "Your SocialX account is permanently blocked. Reason: Impersonation of a verified public creator.",
        ],
      );
      await client.query(`update sx_user_sessions set status = 'revoked', revoked_at = now(), revoked_reason = 'account_blocked' where user_id = $1 and status = 'active'`, [b2.id]);
      await client.query(
        `insert into sx_account_restrictions
          (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, sessions_invalidated, created_at)
         values ($1, 'block', 'Impersonation of a verified public creator', 'Verified identity mismatch report #441', null, true, $2, 'active', 'blocked', 'seed-super', 'socialxadmin@gmail.com', 'super_admin', now() - interval '1 day', null, 'active', 1, now() - interval '1 day')`,
        [
          b2.id,
          JSON.stringify(["login", "posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"]),
        ],
      );
      restrictionsSeeded += 1;

      // Apply granular feature restriction to 2 active accounts
      const f1 = activeUsers[activeUsers.length - 3];
      const f1Expires = new Date(Date.now() + 72 * 3600000);
      await client.query(
        `update sx_users set restricted_features = $2, restriction_message = $3 where id = $1`,
        [
          f1.id,
          JSON.stringify(["video_uploads", "comments"]),
          "Some SocialX features (video uploads, comments) are restricted on your account for 72 hours.",
        ],
      );
      await client.query(
        `insert into sx_account_restrictions
          (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, sessions_invalidated, created_at)
         values ($1, 'feature_restriction', 'Repeated off-topic comment flooding and unverified video uploads', 'Warning-level granular restriction', 72, false, $2, 'active', 'active', 'seed-mod', 'trust.moderator@socialxadmin.io', 'moderator', now() - interval '5 hours', $3, 'active', 0, now() - interval '5 hours')`,
        [f1.id, JSON.stringify(["video_uploads", "comments"]), f1Expires],
      );
      restrictionsSeeded += 1;

      // Historical unblocked account record
      const h1 = activeUsers[0];
      await client.query(
        `insert into sx_account_restrictions
          (user_id, action_type, reason, internal_note, duration_hours, is_permanent, restricted_features, previous_status, new_status, admin_id, admin_email, admin_role, starts_at, expires_at, status, unblocked_by, unblocked_by_id, unblocked_at, unblock_reason, sessions_invalidated, created_at)
         values ($1, 'block', 'Temporary lock during compromised credential investigation', 'Account owner verified via support ticket', 24, false, $2, 'active', 'blocked', 'seed-admin', 'ops.admin@socialxadmin.io', 'admin', now() - interval '14 days', now() - interval '13 days', 'lifted', 'socialxadmin@gmail.com', 'seed-super', now() - interval '13 days 18 hours', 'Owner confirmed password reset and 2FA enabled', 3, now() - interval '14 days')`,
        [h1.id, JSON.stringify(["login", "posting", "messaging"])],
      );
      restrictionsSeeded += 1;
    }
  }

  console.log("Account Control seed complete:", { phoneUpdated, sessionsSeeded, restrictionsSeeded });
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
