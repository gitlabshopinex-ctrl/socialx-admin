/**
 * Seeds the SocialX platform datastore and the separate Admin Console identity
 * store. Run after `npx drizzle-kit push`.
 *
 *   node scripts/seed.mjs
 *
 * The SocialX tables (sx_*) are only touched here because this script *is* the
 * SocialX backend bootstrap; the running Admin Console never touches them.
 */
import crypto from "node:crypto";
import { config } from "dotenv";
import { Client } from "pg";

config();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");

const adminAccounts = [
  {
    email: (process.env.SEED_SUPER_ADMIN_EMAIL ?? "socialxadmin@gmail.com").toLowerCase(),
    name: "Samir",
    password: process.env.SEED_SUPER_ADMIN_PASSWORD,
    envName: "SEED_SUPER_ADMIN_PASSWORD",
    role: "super_admin",
  },
  {
    email: "root@socialxadmin.io",
    name: "Platform Owner",
    password: process.env.SEED_ROOT_ADMIN_PASSWORD,
    envName: "SEED_ROOT_ADMIN_PASSWORD",
    role: "super_admin",
  },
  {
    email: "ops.admin@socialxadmin.io",
    name: "Ops Admin",
    password: process.env.SEED_OPS_ADMIN_PASSWORD,
    envName: "SEED_OPS_ADMIN_PASSWORD",
    role: "admin",
  },
  {
    email: "trust.moderator@socialxadmin.io",
    name: "Trust & Safety",
    password: process.env.SEED_MODERATOR_PASSWORD,
    envName: "SEED_MODERATOR_PASSWORD",
    role: "moderator",
  },
  {
    email: "help.support@socialxadmin.io",
    name: "Support Desk",
    password: process.env.SEED_SUPPORT_PASSWORD,
    envName: "SEED_SUPPORT_PASSWORD",
    role: "support",
  },
];

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt}$${derived.toString("hex")}`;
}

let seed = 987654321;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function pick(list) {
  return list[Math.floor(rand() * list.length)];
}
function int(min, max) {
  return Math.floor(min + rand() * (max - min + 1));
}
function daysAgo(days) {
  return new Date(Date.now() - days * 86400000);
}

const FIRST = ["Aria", "Kai", "Nova", "Luis", "Mira", "Zane", "Ivy", "Omar", "Sasha", "Theo", "Lena", "Ravi", "Nina", "Cole", "Maya", "Ezra", "Jade", "Felix", "Ruby", "Iris"];
const LAST = ["Kim", "Osei", "Reyes", "Novak", "Haddad", "Larsen", "Patel", "Okafor", "Silva", "Moreau", "Tan", "Bishop", "Costa", "Adeyemi", "Vogel"];
const CAPTIONS = [
  "Golden hour on the rooftop, no filter needed",
  "New short is live — behind the scenes of the studio build",
  "Three months of training, one conclusion: consistency wins",
  "Unboxing the smallest camera I have ever used",
  "Hot take: feed algorithms should show you who you follow",
  "Coffee tasting notes from the new roaster downtown",
  "Dropping a tutorial on lighting for phone creators tomorrow",
  "Weekend hike, 14km, absolutely worth it",
  "My desk setup after two years of iteration",
  "Answering your questions about going full-time",
  "Street food tour, part four of the series",
  "The gear I actually use every single day",
  "How I edit shorts in under ten minutes",
  "Reading your comments out loud again",
  "Behind the scenes of the biggest shoot we have done",
];
const REPORT_REASONS = ["Spam or scam", "Harassment", "Hate speech", "Misinformation", "Nudity", "Impersonation", "Violence", "Copyright"];
const SUSPENSION_REASONS = ["Repeated guideline violations", "Verified report of harassment", "Bypassing previous enforcement", "Coordinated spam network"];

async function main() {
  const missingPasswords = adminAccounts.filter((account) => !account.password).map((account) => account.envName);
  if (missingPasswords.length > 0) {
    throw new Error(`Missing required seed passwords: ${missingPasswords.join(", ")}`);
  }

  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  /* ---------------- Admin Console identities ---------------- */
  for (const account of adminAccounts) {
    await client.query(
      `insert into admin_users (email, name, password_hash, role)
       values ($1, $2, $3, $4)
       on conflict (email) do update set name = excluded.name, role = excluded.role`,
      [account.email, account.name, hashPassword(account.password), account.role],
    );
  }
  console.log(`admin_users ready (${adminAccounts.length} accounts)`);

  /* ---------------- SocialX platform settings ---------------- */
  await client.query(
    `insert into sx_platform_settings (id) values ('global') on conflict (id) do nothing`,
  );

  const existing = await client.query(`select count(*)::int as n from sx_users`);
  if (existing.rows[0].n > 0) {
    console.log("SocialX data already seeded — skipping content generation");
    await client.end();
    return;
  }

  /* ---------------- SocialX users ---------------- */
  const userIds = [];
  for (let i = 0; i < 26; i += 1) {
    const first = FIRST[i % FIRST.length];
    const last = pick(LAST);
    const username = `${first.toLowerCase()}.${last.toLowerCase()}${i}`;
    const status = i === 4 || i === 11 ? "suspended" : i === 7 ? "banned" : i === 19 ? "deleted" : "active";
    const verified = i % 5 === 0;
    const accountType = i % 4 === 0 ? "creator" : i % 9 === 0 ? "business" : "user";
    const result = await client.query(
      `insert into sx_users
        (username, email, display_name, bio, country, status, suspension_reason, suspended_until, verified, verified_tier,
         account_type, followers_count, following_count, posts_count, reports_count, storage_bytes, last_active_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
      [
        username,
        `${username}@socialx.app`,
        `${first} ${last}`,
        pick(["Creator of short-form video", "Photographer & storyteller", "Tech reviews every week", "Travel diaries", "Food, coffee and cities"]),
        pick(["US", "BR", "DE", "IN", "NG", "JP", "ES", "CA"]),
        status,
        status === "suspended" ? pick(SUSPENSION_REASONS) : status === "banned" ? "Permanent ban after repeated violations" : null,
        status === "suspended" ? new Date(Date.now() + int(3, 30) * 86400000) : null,
        verified,
        verified ? (i % 10 === 0 ? "gold" : "blue") : null,
        accountType,
        int(120, 480000),
        int(40, 1200),
        int(3, 180),
        int(0, 6),
        int(50_000_000, 9_000_000_000),
        daysAgo(rand() * 2),
        daysAgo(int(5, 900)),
      ],
    );
    userIds.push({ id: result.rows[0].id, status, accountType, verified });
  }

  /* ---------------- Posts ---------------- */
  const postIds = [];
  for (let i = 0; i < 64; i += 1) {
    const author = userIds[i % userIds.length];
    const type = pick(["text", "photo", "video", "short"]);
    const roll = rand();
    const status = roll < 0.12 ? "pending_review" : roll < 0.2 ? "removed" : roll < 0.28 ? "rejected" : roll < 0.36 ? "approved" : "published";
    const result = await client.query(
      `insert into sx_posts
        (author_id, type, caption, body, visibility, status, moderation_score, is_sensitive, like_count, comment_count,
         share_count, view_count, removed_reason, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [
        author.id,
        type,
        CAPTIONS[i % CAPTIONS.length],
        status === "pending_review" ? null : "Full story in the attached content.",
        pick(["public", "public", "followers", "private"]),
        status,
        status === "pending_review" ? int(45, 96) : int(0, 55),
        rand() < 0.15,
        int(0, 42000),
        int(0, 3200),
        int(0, 900),
        int(120, 900000),
        status === "removed" ? pick(["Community guidelines violation", "Removed at rights holder request", "Spam network"]) : null,
        daysAgo(int(0, 120)),
      ],
    );
    postIds.push(result.rows[0].id);
  }

  /* ---------------- Media ---------------- */
  const mediaIds = [];
  for (let i = 0; i < 58; i += 1) {
    const owner = userIds[i % userIds.length];
    const kind = pick(["photo", "video", "short", "audio"]);
    const status = i % 17 === 0 ? "removed" : i % 13 === 0 ? "blocked" : i % 11 === 0 ? "processing" : "ready";
    const postId = i < postIds.length && rand() < 0.7 ? postIds[i] : null;
    const result = await client.query(
      `insert into sx_media
        (owner_id, post_id, kind, url, thumbnail_url, mime_type, size_bytes, duration_seconds, width, height, status, checksum, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [
        owner.id,
        postId,
        kind,
        `https://cdn.socialx.app/objects/${kind}/${i}.bin`,
        `https://cdn.socialx.app/objects/${kind}/${i}_thumb.jpg`,
        kind === "photo" ? "image/jpeg" : kind === "audio" ? "audio/mp4" : "video/mp4",
        int(400_000, 4_200_000_000),
        kind === "photo" ? null : int(4, 900),
        kind === "audio" ? null : int(720, 2160),
        kind === "audio" ? null : int(960, 3840),
        status,
        crypto.randomBytes(12).toString("hex"),
        daysAgo(int(0, 150)),
      ],
    );
    mediaIds.push(result.rows[0].id);
  }

  /* ---------------- Stories ---------------- */
  for (let i = 0; i < 22; i += 1) {
    const author = userIds[i % userIds.length];
    const status = i % 9 === 0 ? "expired" : i % 15 === 0 ? "removed" : "active";
    await client.query(
      `insert into sx_stories (author_id, media_id, caption, status, view_count, flag_count, expires_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        author.id,
        mediaIds[i % mediaIds.length],
        i % 3 === 0 ? pick(CAPTIONS) : null,
        status,
        int(10, 90000),
        rand() < 0.2 ? int(1, 14) : 0,
        new Date(Date.now() + (status === "expired" ? -int(2, 20) : int(1, 22)) * 3600000),
        daysAgo(int(0, 3)),
      ],
    );
  }

  /* ---------------- Comments + likes ---------------- */
  const commentIds = [];
  for (let i = 0; i < 48; i += 1) {
    const author = userIds[(i + 3) % userIds.length];
    const status = i % 12 === 0 ? "hidden" : i % 21 === 0 ? "removed" : "visible";
    const result = await client.query(
      `insert into sx_comments (post_id, author_id, body, status, like_count, flagged, created_at)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [
        postIds[i % postIds.length],
        author.id,
        pick([
          "This is exactly what I needed today, thank you",
          "What camera did you use for this shot?",
          "First!",
          "Please make a longer version of this",
          "The colours in the second half are unreal",
          "Unfollowing, this is spam",
          "How much did the whole setup cost?",
        ]),
        status,
        int(0, 900),
        rand() < 0.18,
        daysAgo(int(0, 60)),
      ],
    );
    commentIds.push(result.rows[0].id);
  }
  for (let i = 0; i < 90; i += 1) {
    await client.query(
      `insert into sx_likes (post_id, user_id, created_at) values ($1,$2,$3) on conflict do nothing`,
      [postIds[i % postIds.length], userIds[(i * 5) % userIds.length].id, daysAgo(int(0, 90))],
    );
  }

  /* ---------------- Reports ---------------- */
  for (let i = 0; i < 18; i += 1) {
    const targetType = pick(["post", "comment", "user", "story"]);
    const targetId =
      targetType === "post" ? postIds[i % postIds.length] : targetType === "comment" ? commentIds[i % commentIds.length] : userIds[i % userIds.length].id;
    const status = i % 6 === 0 ? "resolved" : i % 7 === 0 ? "dismissed" : i % 11 === 0 ? "escalated" : i % 5 === 0 ? "in_review" : "open";
    await client.query(
      `insert into sx_reports
        (reporter_id, target_type, target_id, target_label, reason, details, status, priority, assigned_to, resolution_note, resolved_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        userIds[(i + 2) % userIds.length].id,
        targetType,
        targetId,
        `${targetType} ${i + 1}`,
        pick(REPORT_REASONS),
        rand() < 0.6 ? "Reported through the in-app reporting flow." : null,
        status,
        pick(["critical", "high", "medium", "low"]),
        status === "in_review" || status === "resolved" ? "trust.moderator@socialxadmin.io" : null,
        status === "resolved" ? "Confirmed violation, content removed." : null,
        status === "resolved" || status === "dismissed" ? daysAgo(int(0, 10)) : null,
        daysAgo(int(0, 45)),
      ],
    );
  }

  /* ---------------- Verification requests ---------------- */
  for (let i = 0; i < 9; i += 1) {
    const user = userIds[(i * 3) % userIds.length];
    const status = i % 5 === 0 ? "approved" : i % 7 === 0 ? "rejected" : "pending";
    await client.query(
      `insert into sx_verification_requests (user_id, requested_tier, status, document_url, note, reviewed_by, reviewed_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        user.id,
        i % 3 === 0 ? "gold" : "blue",
        status,
        `https://cdn.socialx.app/kyc/${i}.pdf`,
        status === "pending" ? "Public figure, requesting the blue badge." : null,
        status === "pending" ? null : "trust.moderator@socialxadmin.io",
        status === "pending" ? null : daysAgo(int(0, 20)),
        daysAgo(int(1, 40)),
      ],
    );
  }

  /* ---------------- Notifications + messages ---------------- */
  const notificationBodies = [
    ["Scheduled maintenance tonight", "SocialX will be briefly offline between 02:00 and 02:30 UTC.", "system", "info", "all"],
    ["New creator program", "Applications for the SocialX creator fund are open for verified accounts.", "announcement", "info", "verified"],
    ["Guidelines update", "We clarified our policy on synthetic media. Please review the updated rules.", "announcement", "warning", "all"],
    ["Shorts revenue sharing", "Creators can now enable revenue sharing for shorts in studio settings.", "announcement", "info", "creators"],
  ];
  for (const [title, body, kind, severity, audience] of notificationBodies) {
    await client.query(
      `insert into sx_notifications (audience, title, body, kind, severity, delivered_count, read_count, sent_by, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [audience, title, body, kind, severity, int(1200, 90000), int(100, 40000), "ops.admin@socialxadmin.io", daysAgo(int(1, 60))],
    );
  }
  for (let i = 0; i < 40; i += 1) {
    await client.query(
      `insert into sx_messages (sender_id, recipient_id, body, status, size_bytes, created_at)
       values ($1,$2,$3,$4,$5,$6)`,
      [userIds[i % userIds.length].id, userIds[(i + 7) % userIds.length].id, "Hey, are you joining the collab next week?", "delivered", int(60, 400), daysAgo(int(0, 30))],
    );
  }

  const counts = await client.query(
    `select (select count(*) from sx_users) users, (select count(*) from sx_posts) posts,
            (select count(*) from sx_media) media, (select count(*) from sx_stories) stories,
            (select count(*) from sx_comments) comments, (select count(*) from sx_reports) reports,
            (select count(*) from sx_verification_requests) verifications,
            (select count(*) from sx_notifications) notifications`,
  );
  console.log("SocialX data seeded:", counts.rows[0]);
  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
