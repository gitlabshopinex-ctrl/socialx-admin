/**
 * Seeds realistic Bad Activities & Policy Violations data for SocialX Admin.
 * Covers all violation categories: obscene_post, banned_video, abuse, threat,
 * blackmail, harassment, fraud, fake_account, spam, hate_speech, repeated.
 *
 *   node scripts/seed-violations.mjs
 */
import { config } from "dotenv";
import { Client } from "pg";
config();
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL required");
const client = new Client({ connectionString: DATABASE_URL });
await client.connect();

const existing = (await client.query(`select count(*)::int n from sx_violations`)).rows[0].n;
if (existing > 0) {
  console.log("Violations already seeded — regenerating to reflect latest users/posts");
  await client.query(`delete from sx_warnings`);
  await client.query(`delete from sx_violations`);
}

const users = (await client.query(`select id, username, display_name from sx_users order by created_at`)).rows;
const posts = (await client.query(`select id, author_id, caption, is_sensitive, moderation_score from sx_posts order by created_at`)).rows;
const medias = (await client.query(`select id, owner_id, kind, url, thumbnail_url from sx_media order by created_at`)).rows;
const comments = (await client.query(`select id, post_id, author_id, body from sx_comments order by created_at`)).rows;
const chatMessages = (await client.query(`select id, conversation_id, sender_id, body from sx_chat_messages order by created_at limit 30`)).rows;
const chatReports = (await client.query(`select id, message_id, conversation_id from sx_message_reports limit 10`)).rows;
const reports = (await client.query(`select id, reporter_id, target_type, target_id from sx_reports limit 10`)).rows;

// Helper to pick deterministic
let seed = 12345;
function rand() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const int = (a,b) => Math.floor(a + rand()*(b-a+1));

const PEXELS_IMAGES = [
  "https://images.pexels.com/photos/18462155/pexels-photo-18462155.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  "https://images.pexels.com/photos/1722380/pexels-photo-1722380.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  "https://images.pexels.com/photos/17955862/pexels-photo-17955862.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
  "https://images.pexels.com/photos/18617747/pexels-photo-18617747.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200",
];
const PEXELS_VIDEOS = [
  { url: "https://videos.pexels.com/video-files/32347687/13800384_3840_2160_30fps.mp4", thumb: "https://images.pexels.com/videos/32347687/architecture-business-city-cityscape-32347687.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=630&w=1200" },
  { url: "https://videos.pexels.com/video-files/8064422/8064422-uhd_3840_2160_30fps.mp4", thumb: "https://images.pexels.com/videos/8064422/architecture-bridge-building-business-8064422.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=630&w=1200" },
];

const VIOLATION_TEMPLATES = [
  { category: "obscene_post", targetType: "post", title: "অশ্লীল ছবি পোস্ট — Community Guidelines §4.2", description: "User published explicit imagery violating Nudity & Sexual Content policy. Post contains uncensored explicit material flagged by AI and confirmed by moderator.", evidenceType: "image", isSensitive: true, severity: "critical" },
  { category: "banned_video", targetType: "media", title: "নিষিদ্ধ ভিডিও আপলোড — Prohibited Content §7.1", description: "User uploaded prohibited video content featuring graphic violence. Video violates Graphic Content policy.", evidenceType: "video", isSensitive: true, severity: "critical" },
  { category: "abuse", targetType: "comment", title: "গালিগালাজ — Harassment Policy §3.4", description: "User posted abusive language targeting another member with profanity and hate speech.", evidenceType: "text", isSensitive: false, severity: "high" },
  { category: "threat", targetType: "comment", title: "হুমকি — Threat Policy §2.1", description: "User issued credible threat of physical harm against another user.", evidenceType: "text", isSensitive: false, severity: "critical" },
  { category: "blackmail", targetType: "message", title: "ব্ল্যাকমেইল — Blackmail §2.3", description: "User attempted blackmail via direct message demanding payment to prevent disclosure.", evidenceType: "text", isSensitive: true, severity: "critical" },
  { category: "harassment", targetType: "post", title: "হয়রানি — Harassment §3.2", description: "Repeated targeted harassment campaign across multiple posts and comments.", evidenceType: "text", isSensitive: false, severity: "high" },
  { category: "fraud", targetType: "post", title: "প্রতারণা — Fraud & Scam §5.1", description: "User shared deceptive financial scam link promising unrealistic returns.", evidenceType: "link", isSensitive: false, severity: "high" },
  { category: "fake_account", targetType: "account", title: "Fake Account — Authenticity §1.1", description: "Account determined to be impersonating verified public figure with stolen identity.", evidenceType: "text", isSensitive: false, severity: "high" },
  { category: "spam", targetType: "post", title: "Spam — Platform Integrity §6.2", description: "Automated spam posting of identical promotional content across 12 posts.", evidenceType: "text", isSensitive: false, severity: "medium" },
  { category: "hate_speech", targetType: "comment", title: "Hate Speech — Hate Policy §3.1", description: "User posted hate speech targeting protected group characteristics.", evidenceType: "text", isSensitive: false, severity: "critical" },
];

const AI_RESULTS = [
  "Flagged: Nudity 92% — Manual review confirmed explicit content",
  "Flagged: Violence 88% — Graphic content detected",
  "Flagged: Toxicity 85% — Abusive language high confidence",
  "Flagged: Threat 91% — Credible threat detected",
  "Flagged: Scam 79% — Phishing link + financial fraud",
  "AI clean: 12% — No violation detected (user report only)",
  "Flagged: Harassment 87% — Repeated targeting pattern",
  "Flagged: Hate 94% — Protected characteristic attack",
];

let total = 0;
for (let i = 0; i < users.length; i++) {
  // 50% of users get 1-4 violations to create realistic violating accounts
  if (rand() < 0.5) continue;
  const numViols = int(1, 4);
  for (let v = 0; v < numViols; v++) {
    const tmpl = pick(VIOLATION_TEMPLATES);
    let targetId = users[i].id;
    let evidenceUrl = null;
    let thumbUrl = null;
    let postId = null, mediaId = null, commentId = null, messageId = null, reportId = null;

    if (tmpl.targetType === "post" && posts.length > 0) {
      const p = posts[(i * 3 + v) % posts.length];
      targetId = p.id;
      postId = p.id;
      evidenceUrl = PEXELS_IMAGES[(i + v) % PEXELS_IMAGES.length];
      thumbUrl = evidenceUrl;
    } else if (tmpl.targetType === "media" && medias.length > 0) {
      const m = medias[(i*2+v)%medias.length];
      targetId = m.id;
      mediaId = m.id;
      const vid = PEXELS_VIDEOS[(i + v) % PEXELS_VIDEOS.length];
      evidenceUrl = tmpl.evidenceType === "video" ? vid.url : PEXELS_IMAGES[(i + v) % PEXELS_IMAGES.length];
      thumbUrl = tmpl.evidenceType === "video" ? vid.thumb : evidenceUrl;
    } else if (tmpl.targetType === "comment" && comments.length > 0) {
      const c = comments[(i+v)%comments.length];
      targetId = c.id;
      commentId = c.id;
    } else if (tmpl.targetType === "message" && chatMessages.length > 0) {
      const cm = chatMessages[(i+v)%chatMessages.length];
      targetId = cm.id;
      messageId = cm.id;
    } else if (tmpl.targetType === "account") {
      targetId = users[i].id;
    }

    // Link random report if available
    if (v === 0 && reports.length > 0 && rand() < 0.5) reportId = pick(reports).id;
    if (tmpl.category === "blackmail" && chatReports.length > 0) reportId = pick(chatReports).id;

    const daysAgo = int(1, 40);
    const created = new Date(Date.now() - daysAgo * 86400000 - int(0, 86399000));

    await client.query(
      `insert into sx_violations
        (user_id, category, severity, target_type, target_id, title, description, evidence_url, evidence_thumbnail_url, evidence_type, is_sensitive, is_illegal, post_id, media_id, comment_id, message_id, report_id, ai_moderation_score, ai_moderation_result, user_report_reason, user_report_details, status, violation_date, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [
        users[i].id,
        tmpl.category,
        tmpl.severity,
        tmpl.targetType,
        targetId,
        tmpl.title,
        tmpl.description,
        evidenceUrl,
        thumbUrl,
        tmpl.evidenceType,
        tmpl.isSensitive,
        tmpl.category === "threat" || tmpl.category === "blackmail",
        postId, mediaId, commentId, messageId, reportId,
        int(70, 99),
        pick(AI_RESULTS),
        tmpl.category === "obscene_post" ? "Nudity & explicit content" : tmpl.category === "fraud" ? "Scam & fraud" : "Harassment & abuse",
        "Reported by 3 users via in-app report flow",
        "confirmed",
        created,
        created,
      ]
    );
    total++;
  }
}

// Create warnings for ~40% of violators
for (const u of users) {
  if (rand() < 0.6) continue;
  const userViols = await client.query(`select id, title from sx_violations where user_id=$1 limit 1`, [u.id]);
  if (userViols.rows.length===0) continue;
  const v = userViols.rows[0];
  await client.query(
    `insert into sx_warnings (user_id, violation_id, message, related_post_id, policy_violated, admin_id, admin_email, admin_role, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      u.id, v.id,
      `Warning issued for "${v.title}". Please review SocialX Community Guidelines. Repeated violations will result in suspension or permanent ban.`,
      null,
      "Community Guidelines §3 - Harassment & Safety",
      "seed-admin", "trust.moderator@socialxadmin.io", "moderator",
      new Date(Date.now() - int(1,10)*86400000)
    ]
  );
}

const warnCount = (await client.query(`select count(*)::int n from sx_warnings`)).rows[0].n;
console.log(`Seed complete: ${total} violations, ${warnCount} warnings across ${users.length} users`);
await client.end();
