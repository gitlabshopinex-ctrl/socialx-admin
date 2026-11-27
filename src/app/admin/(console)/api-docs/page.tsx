"use client";

import { useEffect, useState } from "react";
import { adminFetch } from "@/admin/api";
import { Badge, Card, PageHeader, Skeleton } from "@/admin/ui";
import { useSession } from "@/admin/components/session-context";
import { ROLE_LABELS, ADMIN_ROLES } from "@/contracts/rbac";

type Policy = {
  policy: {
    apiVersion: string;
    roles: Record<string, string[]>;
    permissions: string[];
    rateLimit: { windowSeconds: number; maxRequests: number };
    assertionTtlSeconds: number;
  };
  localPermissions: string[];
};

const ENDPOINTS: { method: string; path: string; permission: string; mutating: boolean; summary: string }[] = [
  { method: "GET", path: "/stats/overview", permission: "stats:read", mutating: false, summary: "Dashboard statistics" },
  { method: "GET", path: "/users", permission: "users:read", mutating: false, summary: "Searchable user directory" },
  { method: "GET", path: "/users/:id", permission: "users:read", mutating: false, summary: "User profile" },
  { method: "POST", path: "/users/:id/suspend", permission: "users:suspend", mutating: true, summary: "Suspend a user and archive posts" },
  { method: "POST", path: "/users/:id/unsuspend", permission: "users:unsuspend", mutating: true, summary: "Lift a suspension" },
  { method: "DELETE", path: "/users/:id", permission: "users:delete", mutating: true, summary: "GDPR account erasure" },
  { method: "POST", path: "/users/:id/verification", permission: "users:verify", mutating: true, summary: "Grant or revoke a badge" },
  { method: "POST", path: "/users/:id/message", permission: "users:message", mutating: true, summary: "Official platform message" },
  { method: "GET", path: "/posts", permission: "content:read", mutating: false, summary: "Post index" },
  { method: "POST", path: "/posts/:id/moderate", permission: "content:moderate", mutating: true, summary: "Approve or reject a post" },
  { method: "POST", path: "/posts/:id/remove", permission: "content:delete", mutating: true, summary: "Remove a post and its comments" },
  { method: "POST", path: "/posts/:id/restore", permission: "content:restore", mutating: true, summary: "Restore a removed post" },
  { method: "GET", path: "/media", permission: "content:read", mutating: false, summary: "Photos, videos and shorts" },
  { method: "POST", path: "/media/:id/remove", permission: "content:delete", mutating: true, summary: "Remove a media object" },
  { method: "GET", path: "/stories", permission: "content:read", mutating: false, summary: "Story index" },
  { method: "POST", path: "/stories/:id/remove", permission: "content:delete", mutating: true, summary: "Remove a story" },
  { method: "POST", path: "/stories/purge-expired", permission: "content:delete", mutating: true, summary: "Purge expired stories" },
  { method: "GET", path: "/comments", permission: "comments:read", mutating: false, summary: "Comment index" },
  { method: "POST", path: "/comments/:id/moderate", permission: "comments:moderate", mutating: true, summary: "Hide, restore or delete a comment" },
  { method: "GET", path: "/reports", permission: "reports:read", mutating: false, summary: "Abuse reports" },
  { method: "POST", path: "/reports/:id/resolve", permission: "reports:resolve", mutating: true, summary: "Resolve, dismiss, escalate or claim" },
  { method: "GET", path: "/moderation/queue", permission: "moderation:read", mutating: false, summary: "Auto-moderation queue" },
  { method: "GET", path: "/verification-requests", permission: "verification:read", mutating: false, summary: "Verification queue" },
  { method: "POST", path: "/verification-requests/:id/decide", permission: "verification:decide", mutating: true, summary: "Approve or reject verification" },
  { method: "GET", path: "/notifications", permission: "notifications:read", mutating: false, summary: "Sent notifications" },
  { method: "POST", path: "/notifications/broadcast", permission: "notifications:send", mutating: true, summary: "Broadcast an announcement" },
  { method: "DELETE", path: "/notifications/:id", permission: "notifications:send", mutating: true, summary: "Retract a notification" },
  { method: "GET", path: "/storage", permission: "storage:read", mutating: false, summary: "Storage summary" },
  { method: "POST", path: "/storage/recalculate", permission: "settings:write", mutating: true, summary: "Recompute per-user storage" },
  { method: "GET", path: "/settings", permission: "settings:read", mutating: false, summary: "Platform settings and feature switches" },
  { method: "PATCH", path: "/settings", permission: "settings:write", mutating: true, summary: "Patch settings / feature switches" },
  { method: "POST", path: "/settings/emergency", permission: "emergency:execute", mutating: true, summary: "Engage or lift emergency lockdown" },
  { method: "GET", path: "/audit-logs", permission: "audit:read", mutating: false, summary: "Server-side audit trail" },
  // ---- Chat Control Center ----
  { method: "GET", path: "/chat/overview", permission: "chat:read", mutating: false, summary: "Chat statistics and time series" },
  { method: "GET", path: "/chat/accounts", permission: "chat:accounts:read", mutating: false, summary: "Chat accounts and restriction status" },
  { method: "GET", path: "/chat/accounts/:id", permission: "chat:accounts:read", mutating: false, summary: "Chat account detail and history" },
  { method: "POST", path: "/chat/accounts/:id/messaging", permission: "chat:accounts:write", mutating: true, summary: "Enable or disable account messaging" },
  { method: "POST", path: "/chat/accounts/:id/restrict", permission: "chat:restrict", mutating: true, summary: "Apply a messaging restriction" },
  { method: "POST", path: "/chat/accounts/:id/unrestrict", permission: "chat:restrict", mutating: true, summary: "Lift active restrictions" },
  { method: "GET", path: "/chat/conversations", permission: "chat:conversations:read", mutating: false, summary: "Conversation metadata (no bodies)" },
  { method: "GET", path: "/chat/conversations/:id", permission: "chat:conversations:read", mutating: false, summary: "Conversation detail, participants and group membership history" },
  { method: "GET", path: "/chat/conversations/:id/messages", permission: "chat:messages:read", mutating: true, summary: "Complete chronological message history (Super Admin only, reason required, logged, refuses E2EE)" },
  { method: "GET", path: "/chat/messages/search", permission: "chat:messages:read", mutating: true, summary: "Server-side search across all non-encrypted conversations & messages (Super Admin only, logged)" },
  { method: "GET", path: "/chat/users/:id/history", permission: "chat:accounts:read", mutating: false, summary: "User chat history (conversations, groups, activity, reports, restrictions; optional Super Admin messages)" },
  { method: "GET", path: "/chat/groups", permission: "chat:groups:read", mutating: false, summary: "Group chat metadata" },
  { method: "POST", path: "/chat/groups/:id/status", permission: "chat:groups:write", mutating: true, summary: "Disable or re-enable a group" },
  { method: "GET", path: "/chat/reports", permission: "chat:reports:read", mutating: false, summary: "Reported messages queue" },
  { method: "GET", path: "/chat/reports/:id", permission: "chat:reports:read", mutating: false, summary: "Single message report" },
  { method: "POST", path: "/chat/reports/:id/decide", permission: "chat:reports:resolve", mutating: true, summary: "Review, resolve, dismiss, escalate" },
  { method: "POST", path: "/chat/reports/:id/note", permission: "chat:reports:resolve", mutating: true, summary: "Add internal moderation note" },
  { method: "GET", path: "/chat/messages/:id/review", permission: "chat:content:review", mutating: true, summary: "Restricted reported-content review (justification + report required, logged)" },
  { method: "POST", path: "/chat/messages/:id/remove", permission: "chat:moderate", mutating: true, summary: "Remove a reported message (report id required)" },
  { method: "POST", path: "/chat/messages/:id/restore", permission: "chat:moderate", mutating: true, summary: "Restore a removed message" },
  { method: "GET", path: "/chat/moderation", permission: "chat:reports:read", mutating: false, summary: "Spam / link / delivery signals" },
  { method: "GET", path: "/chat/moderation/history", permission: "chat:reports:read", mutating: false, summary: "Moderation decision history" },
  { method: "GET", path: "/chat/restrictions", permission: "chat:restrict", mutating: false, summary: "Restriction history" },
  { method: "POST", path: "/chat/restrictions/global", permission: "chat:settings:write", mutating: true, summary: "Platform-wide messaging switch" },
  { method: "GET", path: "/chat/settings", permission: "chat:settings:read", mutating: false, summary: "Chat settings" },
  { method: "PATCH", path: "/chat/settings", permission: "chat:settings:write", mutating: true, summary: "Patch chat settings" },
  { method: "GET", path: "/chat/activity", permission: "chat:read", mutating: false, summary: "Chat activity events (no content)" },
  { method: "GET", path: "/chat/audit-logs", permission: "chat:audit:read", mutating: false, summary: "Chat administrative audit trail" },
  { method: "GET", path: "/chat/content-access", permission: "chat:audit:read", mutating: false, summary: "Private content access log" },
  // ---- Account Control & Block/Ban Management ----
  { method: "GET", path: "/accounts/summary", permission: "accounts:read", mutating: false, summary: "Real-time counts of active, blocked, suspended, banned, and feature-restricted accounts" },
  { method: "GET", path: "/accounts", permission: "accounts:read", mutating: false, summary: "All registered SocialX accounts with search (username, name, email, phone, user ID) & filters" },
  { method: "GET", path: "/accounts/:id", permission: "accounts:read", mutating: false, summary: "Full account details, active sessions, restriction history, and enforcement matrix" },
  { method: "POST", path: "/accounts/:id/block", permission: "accounts:block", mutating: true, summary: "Block an account (24h, 3d, 7d, 30d, custom, or permanent) and invalidate active sessions" },
  { method: "POST", path: "/accounts/:id/suspend", permission: "accounts:block", mutating: true, summary: "Apply a temporary suspension with automatic expiration and session invalidation" },
  { method: "POST", path: "/accounts/:id/ban", permission: "accounts:ban", mutating: true, summary: "Permanently ban an account until explicitly reversed (requires confirmation)" },
  { method: "POST", path: "/accounts/:id/restrict-features", permission: "accounts:restrict_features", mutating: true, summary: "Apply granular feature restrictions (posting, photo/video uploads, comments, messaging, sharing)" },
  { method: "POST", path: "/accounts/:id/unblock", permission: "accounts:unblock", mutating: true, summary: "Unblock account and lift active restrictions without restoring moderation-removed content" },
  { method: "GET", path: "/accounts/restrictions/history", permission: "accounts:history:read", mutating: false, summary: "Paginated account block, suspension, ban, feature restriction, expiration, and unblock history" },
  { method: "POST", path: "/accounts/:id/enforce-check", permission: "accounts:read", mutating: false, summary: "Verify real SocialX backend enforcement verdict for any user platform action" },
  { method: "POST", path: "/platform/actions/:action", permission: "accounts:read", mutating: false, summary: "Real SocialX platform enforcement gate (returns HTTP 403/401 when account or session is restricted)" },
];

export default function ApiDocsPage() {
  const session = useSession();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const payload = await adminFetch<Policy>("/admin-api/auth/policy");
        if (!cancelled) setPolicy(payload);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Could not load the SocialX policy document");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="API contract"
        description="The real contract between this console and the SocialX platform. Permissions are enforced by SocialX, not by this UI."
        actions={
          <a
            href="/socialx-api/v1/openapi.json"
            target="_blank"
            className="rounded-md border border-socialx-border px-3 py-2 text-xs text-zinc-200 hover:border-socialx-red"
          >
            OpenAPI 3.0 document ↗
          </a>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-white">Runtime policy reported by SocialX</h2>
          {error ? <p className="mt-3 text-xs text-socialx-red">{error}</p> : null}
          {policy ? (
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex flex-wrap gap-4 text-xs text-zinc-400">
                <span>API version: <span className="font-mono text-zinc-200">{policy.policy.apiVersion}</span></span>
                <span>Assertion TTL: <span className="font-mono text-zinc-200">{policy.policy.assertionTtlSeconds}s</span></span>
                <span>
                  Rate limit:{" "}
                  <span className="font-mono text-zinc-200">
                    {policy.policy.rateLimit.maxRequests}/{policy.policy.rateLimit.windowSeconds}s
                  </span>
                </span>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-zinc-500">Permissions granted to your session</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {policy.localPermissions.map((permission) => (
                    <Badge key={permission} tone="success">
                      {permission}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-white">Request flow</h2>
          <ol className="mt-3 space-y-2 text-xs text-zinc-400">
            {[
              "Browser posts to /admin-api with the session cookie + CSRF header",
              "Admin backend validates the server-side session and role permission",
              "Backend mints a 60-second HS256 assertion token",
              "SocialX verifies the signature, resolves the required permission and enforces feature flags",
              "SocialX writes the mutation to its own database and audit trail",
              "Console refreshes the affected data and updates the UI",
            ].map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-socialx-red/15 text-[10px] text-socialx-red">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card>
        <div className="border-b border-socialx-border px-5 py-3">
          <h2 className="text-sm font-semibold text-white">Administrative endpoints</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-socialx-border text-[11px] uppercase tracking-wide text-zinc-500">
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Endpoint</th>
                <th className="px-5 py-3 font-medium">Required permission</th>
                <th className="px-5 py-3 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-socialx-border">
              {ENDPOINTS.map((endpoint) => {
                const granted = session.permissions.includes(endpoint.permission as never);
                return (
                  <tr key={`${endpoint.method}${endpoint.path}`}>
                    <td className="px-5 py-3">
                      <Badge tone={endpoint.mutating ? "danger" : "info"}>{endpoint.method}</Badge>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-zinc-300">/socialx-api/v1{endpoint.path}</td>
                    <td className="px-5 py-3">
                      <span className={`font-mono text-xs ${granted ? "text-emerald-300" : "text-zinc-500"}`}>
                        {endpoint.permission}
                      </span>
                      {!granted ? <span className="ml-2 text-[10px] text-zinc-600">not granted</span> : null}
                    </td>
                    <td className="px-5 py-3 text-xs text-zinc-400">{endpoint.summary}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-white">Error handling contract</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {[
            ["401 unauthorized", "Assertion token missing, expired or signature invalid"],
            ["403 forbidden", "Signed role lacks the required permission (mirrored in the UI before the call)"],
            ["400 validation_failed", "Body/query failed SocialX validation"],
            ["404 not_found", "Target does not exist on SocialX"],
            ["409 conflict", "Illegal state transition or globally disabled feature"],
            ["429 rate_limited", "Console login limit or SocialX administrative rate limit"],
            ["503 maintenance_mode", "SocialX write operations are globally blocked"],
            ["503 emergency_lockdown", "SocialX platform kill switch engaged"],
          ].map(([code, meaning]) => (
            <div key={code} className="rounded-lg border border-socialx-border bg-black/40 px-4 py-3">
              <p className="font-mono text-xs text-socialx-red">{code}</p>
              <p className="mt-1 text-xs text-zinc-400">{meaning}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-zinc-600">
          Signed in as {ROLE_LABELS[session.role]} — the console hides controls you cannot use, and SocialX independently
          rejects any request your role is not allowed to perform ({ADMIN_ROLES.length} roles in the enforced matrix).
        </p>
      </Card>
    </div>
  );
}
