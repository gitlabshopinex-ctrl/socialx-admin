# SocialX Super Admin Control Center

An **external** administrative website for the SocialX social platform. It is a
separate application with its own frontend, its own backend, its own identity
store, its own permission system and its own audit logs. It controls SocialX
**only** through the SocialX platform API — it never opens a database connection
to SocialX.

```
Admin Website (browser)
        │  session cookie + CSRF header  (no privileged tokens)
        ▼
Admin Backend  ── /admin-api/**  ── sessions, RBAC, CSRF, rate limits, audit
        │  60s HS256 assertion token (server-side only)
        ▼
SocialX API  ── /socialx-api/v1/**  ── verifies token, enforces permissions,
        │                              feature flags, maintenance mode, lockdown
        ▼
SocialX database & object storage   (reachable only by the SocialX backend)
```

## Applications in this repository

| Surface | Route space | Purpose |
| --- | --- | --- |
| SocialX platform API | `/socialx-api/v1/**` | The SocialX backend administrative API. Own auth, own enforcement, own audit trail, OpenAPI 3.0 document. |
| SocialX API docs | `/socialx-api/docs`, `/socialx-api/v1/openapi.json` | Public API reference generated from the real route table. |
| Admin Console UI | `/admin/**` | Login + dashboard + 15 management pages. Black / white / gray / SocialX-red. |
| Admin backend | `/admin-api/**` | Gateway: session + CSRF + permission checks, SocialX proxying, admin audit logging. |
| Public landing | `/` | Architecture overview. |

Code separation:

- `src/socialx-api/**` — SocialX backend (policy enforcement, service layer,
  router, OpenAPI). The **only** code allowed to touch `sx_*` tables.
- `src/admin/**` — Admin Console backend (config, sessions, passwords, CSRF,
  rate limiting, audit, the centralized SocialX HTTP client).
- `src/contracts/**` — the shared API contract (zod schemas + RBAC matrix) so
  both sides validate the same shapes without sharing a database.
- `src/db/schema.ts` — `sx_*` tables (SocialX) and `admin_*` tables (console),
  deliberately separated.

## Environment

```bash
DATABASE_URL=postgresql://...                     # Admin Console datastore
SOCIALX_API_BASE_URL=https://api.socialx.example/v1  # the existing SocialX backend
SOCIALX_API_SIGNING_SECRET=<shared secret>        # verifies admin assertion tokens
SOCIALX_API_AUDIENCE=socialx-api
SOCIALX_API_ISSUER=socialx-admin-console
ADMIN_SESSION_SECRET=<random>
ADMIN_IDLE_TTL_MINUTES=30
ADMIN_ABSOLUTE_TTL_MINUTES=480
ADMIN_LOGIN_MAX_ATTEMPTS=5
ADMIN_LOGIN_WINDOW_MINUTES=10
ADMIN_ALLOWED_ORIGIN=https://admin.socialx.example  # exact CORS/CSRF origin
ADMIN_PHONE_NUMBER=01409514273
NISHCHIT_API_KEY=<server-side Nishchit API key>

# Optional open access (login removed; defaults to false)
ADMIN_OPEN_ACCESS=false
ADMIN_OPEN_ACCESS_EMAIL=socialxadmin@gmail.com      # identity the console acts as
```

`SOCIALX_API_SIGNING_SECRET` and `ADMIN_SESSION_SECRET` are required and have no
built-in defaults. Generate separate, high-entropy values for each deployment.

`SOCIALX_API_BASE_URL` is the real integration point. When it points at a
loopback host without an explicit port, the console resolves it against the
origin the request arrived on (useful in single-process deployments); a remote
SocialX deployment is used verbatim. Nothing privileged is ever exposed to the
browser: no `NEXT_PUBLIC_*` secrets exist in this project.

## Open access (login removed)

`ADMIN_OPEN_ACCESS=true` removes the login step. `/admin/login` redirects straight
to the dashboard, no session cookie is required, there is no idle expiry, and the
console acts as `ADMIN_OPEN_ACCESS_EMAIL`. CSRF is skipped (there is no session
cookie to forge) and the exact-origin guard still applies.

Open access is disabled by default. Setting `ADMIN_OPEN_ACCESS=true` grants
Super Admin access to anyone who can reach the console URL; only enable it for
isolated private or demo deployments. The console shows a persistent red banner
while it is active, and the Sign out button and session clock are hidden because
they would have no effect.

The separation from SocialX is unchanged in both modes: `/socialx-api/v1/**`
still demands a signed assertion token that a browser cannot mint, and still
enforces every permission, feature flag and lockdown server-side.

## Authentication & authorization

1. Administrators sign in at `/admin/login` with a six-digit SMS code sent to
   `ADMIN_PHONE_NUMBER` through Nishchit. `NISHCHIT_API_KEY` stays server-side.
   Nishchit sends messages; this app generates, hashes, expires and verifies OTPs
   in `admin_otp_challenges`.
   Before enabling login, apply `drizzle/0001_admin_otp_challenges.sql` and
   `drizzle/0002_admin_auth_tables.sql` to the same PostgreSQL database configured
   as `DATABASE_URL`; Cloudflare deploys do not execute database migrations
   automatically. Ensure an active `super_admin` exists, then check `/api/health`
   for the database, OTP table, and administrator readiness checks.
2. Codes expire after five minutes, allow five verification attempts, enforce a
   60-second resend delay and a three-send hourly limit per number. Login attempts
   are also rate limited and recorded.
3. Sessions are server-side rows in `admin_sessions`: 30-minute idle expiry,
   8-hour absolute expiry, revocation on logout / role change / password reset /
   disable. The cookie is `httpOnly`, `SameSite=Lax`, `Secure` in production.
4. Every mutating `/admin-api` call requires a double-submit CSRF header
   (`x-admin-csrf`) verified against the session's hashed token.
5. Each request mints a **60-second** HS256 assertion token containing the admin
   id, email, role and permission scope. SocialX verifies the signature, issuer,
   audience and expiry, then resolves the required permission itself. Headers,
   query parameters and client-supplied roles are never trusted.
6. Roles: `super_admin`, `admin`, `moderator`, `support` — see
   `src/contracts/rbac.ts` for the enforced matrix. The console hides controls a
   role lacks; SocialX rejects them independently (verified in testing).

## Managed capabilities (all executed by SocialX)

Dashboard statistics · users (suspend / restore / verify / message / GDPR
delete) · posts (approve / reject / remove / restore) · photos, videos and
shorts · stories (remove / purge expired) · comments (hide / restore / delete) ·
reports (claim / resolve / dismiss / escalate) · moderation queue · verification
requests · notifications (broadcast / retract) · storage (summary /
recalculate) · platform settings · global feature switches · maintenance mode ·
emergency lockdown · dual audit trails · administrator management.

Every action: confirmation dialog → `POST/PATCH/DELETE /admin-api/socialx/…` →
SocialX executes and returns a `MutationResult` → toast with the SocialX summary
→ affected data refreshed → UI updated. Failures surface the SocialX error code
and required permission; the UI never fakes success.

Global enforcement in SocialX: while `emergencyLockdown` or `maintenanceMode` is
engaged, the platform API returns `503` for every mutating call except the ones
needed to lift the restriction, and disabled features (e.g. notifications off)
return `409 feature_disabled`.

## Account Control & Block/Ban Management

A dedicated **Account Control** sidebar section backed by 11 real SocialX backend endpoints
(`src/socialx-api/account-service.ts` + `account-router.ts`, tables `sx_user_sessions` and
`sx_account_restrictions`):

| Page | Route |
| --- | --- |
| All Accounts (Block / Suspend / Ban / Restrict / Unblock) | `/admin/accounts` |
| Block & Restriction History | `/admin/accounts/history` |

- **Enforcement**: Blocking, suspending, or banning invalidates active sessions in `sx_user_sessions`,
  increments `session_version`, preserves all existing user data and content (no auto-deletion),
  and enforces `403` / `401` rejections across `login`, `post`, `photo_upload`, `video_upload`,
  `short_upload`, `story_upload`, `comment`, `like`, `share`, and `message`.
- **Automatic expiration**: Elapsed temporary blocks, suspensions, and feature restrictions
  automatically expire on the SocialX backend and restore access.
- **Unblock preservation**: Unblocking lifts active restrictions and restores access without
  automatically restoring content that was independently removed by moderation.
- **Permissions & lockout protection**: `accounts:read`, `accounts:block`, `accounts:unblock`,
  `accounts:ban` (Admin/Super Admin only), `accounts:restrict_features`, `accounts:history:read`.
  Support cannot block, ban, restrict, or unblock accounts (`403 forbidden`). Disabling or demoting
  the last active Super Admin is blocked (`409 last_super_admin`).
- **UI**: Sharp zero-border-radius (`0px`) architectural SaaS aesthetic with a Day (White) / Night
  (Black) theme switcher embedded in the patterned top header.

## Chat Control Center

A dedicated sidebar section with ten subsections, all backed by real SocialX chat APIs
(`src/socialx-api/chat-service.ts` + `chat-router.ts`, tables `sx_conversations`,
`sx_conversation_participants`, `sx_chat_messages`, `sx_message_reports`,
`sx_chat_restrictions`, `sx_chat_settings`, `sx_chat_activity_logs`, `sx_chat_content_access`).

| Page | Route |
| --- | --- |
| Chat Overview | `/admin/chat` |
| All Conversations & Message Viewer | `/admin/chat/all` |
| Chat Accounts | `/admin/chat/accounts` |
| Conversations | `/admin/chat/conversations` (+ `/[id]` complete viewer) |
| User Profile & Chat History | `/admin/users/[id]?tab=chat` |
| Group Chats | `/admin/chat/groups` |
| Reported Messages | `/admin/chat/reports` |
| Message Moderation | `/admin/chat/moderation` |
| Chat Restrictions | `/admin/chat/restrictions` |
| Chat Activity | `/admin/chat/activity` |
| Chat Settings | `/admin/chat/settings` |
| Chat Audit Logs | `/admin/chat/audit` |

### Privacy & Complete Message Visibility (enforced in the SocialX backend)

- Conversation lists and activity logs return **metadata only**.
- Full conversation message history (`GET /chat/conversations/:id/messages`), cross-conversation
  message search (`GET /chat/messages/search`), and user message history
  (`GET /chat/users/:id/history?includeMessages=true`) require the Super-Admin-only
  `chat:messages:read` permission and an explicit access reason (≥ 8 chars). Admin, Moderator,
  and Support roles receive `403 forbidden`.
- Moderators remain scoped to reported-message review (`GET /chat/messages/:id/review`,
  requiring `chat:content:review`, a matching `reportId`, and a ≥ 20 char justification).
- End-to-end encrypted conversations always return `403 encrypted_content` and are excluded
  from plaintext search — no encryption backdoor exists.
- An immutable row is written to `sx_chat_content_access` **before** content is returned,
  recording `adminId`, `adminEmail`, `adminRole`, `accessType`, `conversationId`, `messageId`,
  `accessedRange`, `justification` (reason), `ip`, and `createdAt`.
- SocialX discloses administrative message review in its privacy policy and displays
  transparent notices in the control center.

### Chat permissions

`chat:read`, `chat:accounts:read`, `chat:accounts:write`, `chat:restrict`,
`chat:conversations:read`, `chat:groups:read`, `chat:groups:write`, `chat:reports:read`,
`chat:reports:resolve`, `chat:moderate`, `chat:content:review`, `chat:settings:read`,
`chat:settings:write`, `chat:audit:read`.

Global messaging disable is enforced server-side (`409 chat_disabled` on chat content
mutations); restriction and settings operations stay available so service can be restored.

Seed chat data with `node scripts/seed-chat.mjs`.

## API integration plan / contract

`GET /socialx-api/v1/openapi.json` is generated from the live route table and
includes method, path, request body, permission requirement and every error
response. `/socialx-api/docs` renders it. The console validates every SocialX
response against `src/contracts/api.ts` before rendering.

## Local commands

```bash
npx drizzle-kit push     # create/refresh tables
node scripts/seed.mjs    # seed SocialX demo platform + administrator accounts
npm run build && npm start
```

Seeded administrator accounts:

| Role | Email | Required password variable |
| --- | --- | --- |
| **Super Admin** | `socialxadmin@gmail.com` | `SEED_SUPER_ADMIN_PASSWORD` |
| Super Admin | `root@socialxadmin.io` | `SEED_ROOT_ADMIN_PASSWORD` |
| Admin | `ops.admin@socialxadmin.io` | `SEED_OPS_ADMIN_PASSWORD` |
| Moderator | `trust.moderator@socialxadmin.io` | `SEED_MODERATOR_PASSWORD` |
| Support | `help.support@socialxadmin.io` | `SEED_SUPPORT_PASSWORD` |

Set all five password variables to unique values before running the seed. The
primary Super Admin email can be overridden with `SEED_SUPER_ADMIN_EMAIL`.

## Verified end to end

Admin login · unauthorized access rejection (401) · cross-role permission
rejection (403 from SocialX) · CSRF rejection · user suspension + restore ·
post removal · moderation approval · report resolution · verification decision ·
comment hiding · global feature switches · notification broadcast blocked while
the feature is disabled · emergency lockdown blocking writes (503) · Super-Admin
only lockdown lift · session expiry · login rate limiting (429) · tampered
assertion token rejection · pagination, search and filters · OpenAPI document.


## API Integration Generator (two-key website keys)

`/admin/api-integration` ("API Integration Generator") issues the two credentials
every third-party website uses to connect with SocialX — nothing else. No Client ID,
Client Secret or Application ID is involved.

- **API Base URL** — public endpoint of the SocialX platform API (`/socialx-api/v1`).
- **API Key** — `sxk_<48-hex>` secret, stored as SHA-256 hash only. Shown exactly once
  at creation/rotation. Identify the website by hash; SocialX logs every request and
  enforces the granted permission scope on every endpoint.

### Website lifecycle
- Create website (name, origin, permission scope) → two keys returned once.
- Managed websites list shows masked key prefix, permission count, usage, last-used
  and request counts. Rotate the key (old key dies immediately) or revoke/reactivate.
- Website requests are logged to `sx_website_requests` (method, path, permission,
  HTTP status, IP, timestamp) and counted on the website record.

### Prompt generator
The same page generates a ready-to-paste integration prompt (Copy / Select All /
Download Prompt) that walks a coding agent through architecture, the two keys, the
per-website permission binding, the real endpoint contract, error envelope, rate
limits, safety rails and a delivery checklist. The prompt never embeds credentials —
it references `SOCIALX_API_BASE_URL` and `SOCIALX_API_KEY` as env vars.
