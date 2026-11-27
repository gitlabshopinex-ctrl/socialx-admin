/**
 * Idempotent enrichment for SocialX chat data (v2):
 * Populates replies, edited messages, deleted-retained stubs, video/image
 * attachment metadata, read receipts, archived conversations, and group
 * membership history events so the Complete Message Viewer reflects all real
 * SocialX message capabilities.
 *
 *   node scripts/seed-chat-v2.mjs
 */
import { config } from "dotenv";
import { Client } from "pg";

config();
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  // 1. Mark 2 older individual conversations as archived (if none archived yet)
  const archivedCount = (await client.query(`select count(*)::int n from sx_conversations where status = 'archived'`)).rows[0].n;
  if (archivedCount === 0) {
    await client.query(`
      update sx_conversations
      set status = 'archived'
      where id in (
        select id from sx_conversations
        where type = 'individual' and encrypted = false and status = 'active'
        order by last_activity_at asc
        limit 2
      )
    `);
  }

  // 2. Populate replies, edits, deleted stubs, read receipts, and rich attachment names on existing messages
  const alreadyEnriched = (await client.query(`select count(*)::int n from sx_chat_messages where reply_to_id is not null or edited_at is not null`)).rows[0].n;
  if (alreadyEnriched === 0) {
    const convs = (await client.query(`select id, type, member_count from sx_conversations order by created_at`)).rows;
    let replyCount = 0;
    let editCount = 0;
    let deletedCount = 0;
    let videoCount = 0;

    for (const conv of convs) {
      const msgs = (
        await client.query(
          `select id, body, kind, status, attachment_url, created_at
           from sx_chat_messages
           where conversation_id = $1
           order by created_at asc`,
          [conv.id],
        )
      ).rows;

      for (let i = 0; i < msgs.length; i += 1) {
        const m = msgs[i];
        const isDelivered = m.status === "delivered";

        // Read receipts for most delivered messages
        if (isDelivered && i < msgs.length - 1) {
          const readAt = new Date(new Date(m.created_at).getTime() + (2 + (i % 9)) * 60000);
          const readBy = conv.type === "group" ? Math.max(1, Math.min(conv.member_count - 1, 2 + (i % 4))) : 1;
          await client.query(
            `update sx_chat_messages set read_at = $2, read_by_count = $3 where id = $1`,
            [m.id, readAt > new Date() ? new Date() : readAt, readBy],
          );
        }

        // Replies every 5th message
        if (i >= 2 && i % 5 === 0) {
          const target = msgs[i - 2];
          await client.query(`update sx_chat_messages set reply_to_id = $2 where id = $1`, [m.id, target.id]);
          replyCount += 1;
        }

        // Edited messages every 9th delivered text message
        if (isDelivered && m.kind === "text" && i % 9 === 3) {
          const editedAt = new Date(new Date(m.created_at).getTime() + 4 * 60000);
          await client.query(
            `update sx_chat_messages
             set original_body = $2,
                 body = $3,
                 edited_at = $4
             where id = $1`,
            [m.id, m.body, `${m.body} (updated schedule confirmed)`, editedAt > new Date() ? new Date() : editedAt],
          );
          editCount += 1;
        }

        // Retained deleted-by-sender message stub (a few across conversations)
        if (isDelivered && m.kind === "text" && i % 17 === 7 && deletedCount < 10) {
          const deletedAt = new Date(new Date(m.created_at).getTime() + 11 * 60000);
          await client.query(
            `update sx_chat_messages
             set status = 'deleted',
                 deleted_at = $2
             where id = $1`,
            [m.id, deletedAt > new Date() ? new Date() : deletedAt],
          );
          deletedCount += 1;
        }

        // Upgrade a handful of messages to video attachments & add realistic attachment names
        if (m.attachment_url) {
          const ext = m.kind === "image" ? "jpg" : "pdf";
          const name = m.kind === "image" ? `studio_capture_${i + 1}.${ext}` : `brief_v${i + 1}.${ext}`;
          await client.query(`update sx_chat_messages set attachment_name = $2 where id = $1`, [m.id, name]);
        } else if (isDelivered && m.kind === "text" && i % 13 === 4 && videoCount < 14) {
          await client.query(
            `update sx_chat_messages
             set kind = 'video',
                 attachment_url = $2,
                 attachment_name = $3,
                 attachment_mime_type = 'video/mp4',
                 attachment_size_bytes = $4
             where id = $1`,
            [
              m.id,
              `https://cdn.socialx.app/chat/clips/${conv.id.slice(0, 8)}_${i}.mp4`,
              `behind_the_scenes_${i + 1}.mp4`,
              8_500_000 + i * 750_000,
            ],
          );
          videoCount += 1;
        }
      }
    }
    console.log("Enriched messages:", { replyCount, editCount, deletedCount, videoCount });
  } else {
    console.log("Messages already enriched — skipping");
  }

  // 3. Populate group membership history events if empty
  const memCount = (await client.query(`select count(*)::int n from sx_group_membership_events`)).rows[0].n;
  if (memCount === 0) {
    const groups = (await client.query(`select id, creator_id, created_at from sx_conversations where type = 'group'`)).rows;
    let totalEvents = 0;
    for (const g of groups) {
      const parts = (
        await client.query(
          `select user_id, role, joined_at, left_at
           from sx_conversation_participants
           where conversation_id = $1
           order by joined_at asc`,
          [g.id],
        )
      ).rows;
      for (let i = 0; i < parts.length; i += 1) {
        const p = parts[i];
        await client.query(
          `insert into sx_group_membership_events (conversation_id, user_id, actor_id, event, role, created_at)
           values ($1, $2, $3, 'joined', $4, $5)`,
          [g.id, p.user_id, i === 0 ? p.user_id : g.creator_id, p.role, p.joined_at],
        );
        totalEvents += 1;
        if (p.role === "admin") {
          const promotedAt = new Date(new Date(p.joined_at).getTime() + 6 * 3600000);
          await client.query(
            `insert into sx_group_membership_events (conversation_id, user_id, actor_id, event, role, created_at)
             values ($1, $2, $3, 'promoted', 'admin', $4)`,
            [g.id, p.user_id, g.creator_id, promotedAt > new Date() ? new Date() : promotedAt],
          );
          totalEvents += 1;
        }
      }
      // Record one member leaving on the first 3 groups to show realistic membership churn
      if (parts.length >= 4 && totalEvents < 60) {
        const leaver = parts[parts.length - 1];
        const leftAt = new Date(new Date(leaver.joined_at).getTime() + 48 * 3600000);
        const safeLeftAt = leftAt > new Date() ? new Date() : leftAt;
        await client.query(
          `update sx_conversation_participants set left_at = $3 where conversation_id = $1 and user_id = $2`,
          [g.id, leaver.user_id, safeLeftAt],
        );
        await client.query(
          `insert into sx_group_membership_events (conversation_id, user_id, actor_id, event, role, created_at)
           values ($1, $2, $2, 'left', $3, $4)`,
          [g.id, leaver.user_id, leaver.role, safeLeftAt],
        );
        totalEvents += 1;
      }
    }
    console.log("Seeded group membership history events:", totalEvents);
  } else {
    console.log("Group membership history already seeded — skipping");
  }

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
