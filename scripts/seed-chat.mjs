/**
 * Seeds real SocialX chat platform data (conversations, participants, messages,
 * reports, restrictions, settings, activity). Runs as the SocialX backend
 * bootstrap — the running Admin Console never touches these tables.
 *
 *   node scripts/seed-chat.mjs
 */
import crypto from "node:crypto";
import { config } from "dotenv";
import { Client } from "pg";

config();
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");

let seed = 424242;
function rand() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
const pick = (l) => l[Math.floor(rand() * l.length)];
const int = (a, b) => Math.floor(a + rand() * (b - a + 1));
const hoursAgo = (h) => new Date(Date.now() - h * 3600000);

const GROUP_NAMES = [
  "Weekend Shoot Crew", "Creators Collective", "Studio Ops", "Photo Walk Berlin",
  "Shorts Editors", "Coffee Club", "Launch War Room", "Trail Runners",
];
const MESSAGE_BODIES = [
  "Are we still on for tomorrow morning?",
  "Sending the raw files over now, give me two minutes",
  "That edit looks great, ship it",
  "Can someone cover the 6pm slot?",
  "Thanks for sorting this out so quickly",
  "I pushed the new build, let me know if anything breaks",
  "Meeting moved to Thursday, same time",
  "Did you get the invoice I sent?",
  "Perfect, that works for me",
  "Let me check and get back to you",
];
const SPAM_BODIES = [
  "CLICK HERE to claim your free prize now http://bit.ly/win-now-882",
  "URGENT: verify your account immediately at http://socialx-verify.co/login",
  "Make $5000/day from home, DM me for the secret method",
  "Your package is held, pay the fee here http://parcel-release.info/pay",
];
const REPORT_REASONS = [
  ["Spam or scam", "spam", "Unsolicited promotional links repeated across the group."],
  ["Harassment", "harassment", "Repeated unwanted messages after being asked to stop."],
  ["Hate speech", "abuse", "Targeted abusive language toward another member."],
  ["Malicious link", "malicious_link", "Link redirects to a credential phishing page."],
  ["Threats", "threat", "Message contains a credible threat of violence."],
  ["Financial scam", "scam", "Attempt to obtain payment details from members."],
];

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  await client.query(`insert into sx_chat_settings (id) values ('global') on conflict (id) do nothing`);

  const existing = await client.query(`select count(*)::int n from sx_conversations`);
  if (existing.rows[0].n > 0) {
    console.log("Chat data already seeded — skipping");
    await client.end();
    return;
  }

  const users = (await client.query(`select id, username, display_name from sx_users where status <> 'deleted' order by created_at`)).rows;
  if (users.length === 0) throw new Error("Seed SocialX users first (node scripts/seed.mjs)");

  /* ------------------------ conversations ------------------------ */
  const conversations = [];
  // individual
  for (let i = 0; i < 22; i += 1) {
    const a = users[i % users.length];
    const b = users[(i + 5) % users.length];
    const created = hoursAgo(int(24, 24 * 120));
    const r = await client.query(
      `insert into sx_conversations (type, creator_id, status, member_count, encrypted, last_activity_at, created_at)
       values ('individual', $1, 'active', 2, $2, $3, $4) returning id`,
      [a.id, i % 11 === 0, hoursAgo(int(0, 40)), created],
    );
    const id = r.rows[0].id;
    await client.query(
      `insert into sx_conversation_participants (conversation_id, user_id, role, joined_at) values ($1,$2,'owner',$4),($1,$3,'member',$4) on conflict do nothing`,
      [id, a.id, b.id, created],
    );
    conversations.push({ id, type: "individual", members: [a, b], created });
  }
  // groups
  for (let i = 0; i < GROUP_NAMES.length; i += 1) {
    const creator = users[(i * 3) % users.length];
    const size = int(4, 9);
    const members = [creator];
    for (let m = 1; m < size; m += 1) members.push(users[(i * 3 + m * 2) % users.length]);
    const unique = [...new Map(members.map((u) => [u.id, u])).values()];
    const created = hoursAgo(int(48, 24 * 200));
    const r = await client.query(
      `insert into sx_conversations (type, name, avatar_url, creator_id, status, member_count, encrypted, last_activity_at, created_at)
       values ('group', $1, $2, $3, $4, $5, false, $6, $7) returning id`,
      [
        GROUP_NAMES[i],
        `https://cdn.socialx.app/groups/${i}.jpg`,
        creator.id,
        i === 6 ? "disabled" : "active",
        unique.length,
        hoursAgo(int(0, 60)),
        created,
      ],
    );
    const id = r.rows[0].id;
    for (let m = 0; m < unique.length; m += 1) {
      await client.query(
        `insert into sx_conversation_participants (conversation_id, user_id, role, joined_at) values ($1,$2,$3,$4) on conflict do nothing`,
        [id, unique[m].id, m === 0 ? "owner" : m === 1 ? "admin" : "member", created],
      );
    }
    conversations.push({ id, type: "group", members: unique, created, name: GROUP_NAMES[i] });
  }

  /* --------------------------- messages -------------------------- */
  const messages = [];
  for (const conv of conversations) {
    const count = conv.type === "group" ? int(14, 34) : int(6, 18);
    for (let i = 0; i < count; i += 1) {
      const sender = conv.members[i % conv.members.length];
      const spam = rand() < 0.07;
      const link = spam || rand() < 0.12;
      const kind = spam ? "link" : rand() < 0.12 ? "image" : rand() < 0.05 ? "file" : "text";
      const statusRoll = rand();
      const status = statusRoll < 0.03 ? "failed" : statusRoll < 0.05 ? "pending" : "delivered";
      const created = new Date(conv.created.getTime() + (i + 1) * int(20, 300) * 60000);
      const r = await client.query(
        `insert into sx_chat_messages
          (conversation_id, sender_id, body, kind, status, delivery_error, attachment_url, attachment_mime_type,
           attachment_size_bytes, contains_link, spam_score, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
        [
          conv.id,
          sender.id,
          spam ? pick(SPAM_BODIES) : pick(MESSAGE_BODIES),
          kind,
          status,
          status === "failed" ? "Recipient device unreachable" : null,
          kind === "image" ? `https://cdn.socialx.app/chat/${conv.id.slice(0, 8)}-${i}.jpg` : kind === "file" ? `https://cdn.socialx.app/chat/${conv.id.slice(0, 8)}-${i}.pdf` : null,
          kind === "image" ? "image/jpeg" : kind === "file" ? "application/pdf" : null,
          kind === "image" ? int(200000, 4000000) : kind === "file" ? int(50000, 9000000) : null,
          link,
          spam ? int(72, 98) : int(0, 45),
          created > new Date() ? new Date() : created,
        ],
      );
      messages.push({ id: r.rows[0].id, conv, sender, spam, link, created });
      await client.query(
        `insert into sx_chat_activity_logs (event, conversation_id, message_id, user_id, metadata, created_at)
         values ($1,$2,$3,$4,$5,$6)`,
        [status === "failed" ? "message.failed" : "message.sent", conv.id, r.rows[0].id, sender.id, JSON.stringify({ kind, status }), created > new Date() ? new Date() : created],
      );
    }
    await client.query(
      `insert into sx_chat_activity_logs (event, conversation_id, user_id, metadata, created_at) values ($1,$2,$3,$4,$5)`,
      [conv.type === "group" ? "group.created" : "conversation.created", conv.id, conv.members[0].id, JSON.stringify({ type: conv.type, members: conv.members.length }), conv.created],
    );
  }

  /* ---------------------------- reports -------------------------- */
  const candidates = messages.filter((m) => m.spam || m.link).slice(0, 26);
  for (let i = 0; i < candidates.length; i += 1) {
    const msg = candidates[i];
    const [reason, category, details] = REPORT_REASONS[i % REPORT_REASONS.length];
    const reporter = msg.conv.members[(i + 1) % msg.conv.members.length];
    const status = i % 7 === 0 ? "resolved" : i % 11 === 0 ? "dismissed" : i % 13 === 0 ? "escalated" : i % 5 === 0 ? "under_review" : "pending";
    const priority = category === "threat" ? "critical" : category === "malicious_link" || category === "scam" ? "high" : i % 3 === 0 ? "medium" : "low";
    const createdAt = new Date(msg.created.getTime() + int(5, 240) * 60000);
    const r = await client.query(
      `insert into sx_message_reports
        (message_id, conversation_id, reporter_id, reported_user_id, reason, category, details, status, priority,
         assigned_to, resolution_note, internal_notes, reviewed_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [
        msg.id, msg.conv.id, reporter.id, msg.sender.id, reason, category, details, status, priority,
        status === "pending" ? null : "trust.moderator@socialxadmin.io",
        status === "resolved" ? "Confirmed violation; message removed and sender restricted." : null,
        JSON.stringify(status === "pending" ? [] : [{ author: "trust.moderator@socialxadmin.io", note: "Initial triage completed.", createdAt: new Date().toISOString() }]),
        status === "resolved" || status === "dismissed" ? hoursAgo(int(1, 40)) : null,
        createdAt > new Date() ? new Date() : createdAt,
      ],
    );
    await client.query(`update sx_conversations set report_count = report_count + 1 where id = $1`, [msg.conv.id]);
    await client.query(
      `insert into sx_chat_activity_logs (event, conversation_id, message_id, user_id, metadata, created_at) values ('message.reported',$1,$2,$3,$4,$5)`,
      [msg.conv.id, msg.id, reporter.id, JSON.stringify({ category, reportId: r.rows[0].id }), createdAt > new Date() ? new Date() : createdAt],
    );
    if (status === "resolved") {
      await client.query(
        `update sx_chat_messages set status='removed', removed_reason=$2, moderated_by='trust.moderator@socialxadmin.io', moderated_at=now() where id=$1`,
        [msg.id, reason],
      );
    }
  }

  /* ------------------------- restrictions ------------------------ */
  for (let i = 0; i < 4; i += 1) {
    const user = users[(i * 6 + 4) % users.length];
    const kind = i === 0 ? "disabled" : i === 3 ? "rate_limited" : "restricted";
    const hours = i === 0 ? null : int(24, 336);
    const lifted = i === 2;
    await client.query(
      `insert into sx_chat_restrictions
        (user_id, scope, kind, reason, admin_id, admin_email, duration_hours, rate_limit_per_minute, starts_at, expires_at, status, lifted_by, lifted_at, created_at)
       values ($1,'user',$2,$3,'seed-admin','trust.moderator@socialxadmin.io',$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        user.id, kind,
        kind === "disabled" ? "Repeated spam after prior warnings" : kind === "rate_limited" ? "Automated flood detected" : "Harassment report confirmed",
        hours, kind === "rate_limited" ? 10 : null,
        hoursAgo(int(24, 200)), hours ? new Date(Date.now() + hours * 3600000) : null,
        lifted ? "lifted" : "active",
        lifted ? "ops.admin@socialxadmin.io" : null, lifted ? hoursAgo(int(1, 20)) : null,
        hoursAgo(int(24, 200)),
      ],
    );
    if (!lifted) {
      await client.query(`update sx_users set chat_status=$2, chat_enabled=$3 where id=$1`, [user.id, kind === "disabled" ? "disabled" : "restricted", kind !== "disabled"]);
      await client.query(
        `insert into sx_chat_activity_logs (event, user_id, actor_id, metadata) values ('account.restricted',$1,'trust.moderator@socialxadmin.io',$2)`,
        [user.id, JSON.stringify({ kind })],
      );
    }
  }

  /* -------------------- recompute denormalised counts ------------- */
  await client.query(`
    update sx_conversations c set
      message_count = (select count(*) from sx_chat_messages m where m.conversation_id = c.id),
      member_count  = (select count(*) from sx_conversation_participants p where p.conversation_id = c.id),
      last_activity_at = coalesce((select max(created_at) from sx_chat_messages m where m.conversation_id = c.id), c.created_at)`);
  await client.query(`
    update sx_users u set
      conversation_count = (select count(*) from sx_conversation_participants p where p.user_id = u.id),
      message_count      = (select count(*) from sx_chat_messages m where m.sender_id = u.id),
      last_message_at    = (select max(created_at) from sx_chat_messages m where m.sender_id = u.id)`);

  const counts = await client.query(`
    select (select count(*) from sx_conversations) conversations,
           (select count(*) from sx_conversation_participants) participants,
           (select count(*) from sx_chat_messages) messages,
           (select count(*) from sx_message_reports) reports,
           (select count(*) from sx_chat_restrictions) restrictions,
           (select count(*) from sx_chat_activity_logs) activity`);
  console.log("SocialX chat seeded:", counts.rows[0]);
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
