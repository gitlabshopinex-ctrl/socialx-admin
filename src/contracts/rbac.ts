/**
 * Shared contract between the SocialX platform API and the SocialX Super Admin
 * Control Center.
 *
 * `PERMISSIONS` is the single source of truth:
 *  - the SocialX API enforces it server-side on EVERY request (src/socialx-api/policy.ts)
 *  - the Admin Console mirrors it only to hide controls in the UI
 */
import { z } from "zod";

export const ADMIN_ROLES = ["super_admin", "admin", "moderator", "support"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  moderator: "Moderator",
  support: "Support",
};

export const PERMISSIONS = [
  "stats:read",
  "users:read",
  "users:suspend",
  "users:unsuspend",
  "users:verify",
  "users:delete",
  "users:message",
  "content:read",
  "content:delete",
  "content:moderate",
  "content:restore",
  "comments:read",
  "comments:moderate",
  "reports:read",
  "reports:resolve",
  "moderation:read",
  "moderation:decide",
  "verification:read",
  "verification:decide",
  "notifications:read",
  "notifications:send",
  "storage:read",
  "settings:read",
  "settings:write",
  "features:read",
  "features:write",
  "emergency:read",
  "emergency:execute",
  "audit:read",
  "admins:read",
  "admins:write",
  // ---- Chat Control Center ----
  "chat:read",
  "chat:accounts:read",
  "chat:accounts:write",
  "chat:restrict",
  "chat:conversations:read",
  "chat:groups:read",
  "chat:groups:write",
  "chat:reports:read",
  "chat:reports:resolve",
  "chat:moderate",
  "chat:content:review",
  "chat:messages:read",
  "chat:settings:read",
  "chat:settings:write",
  "chat:audit:read",
  // ---- Account Control & Block/Ban Management ----
  "accounts:read",
  "accounts:block",
  "accounts:unblock",
  "accounts:ban",
  "accounts:restrict_features",
  "accounts:history:read",
  "violations:read",
  "violations:write",
  "violations:ban",
  // ---- Website registry & API keys ----
  "websites:read",
  "websites:write",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS] as Permission[];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  super_admin: ALL,
  admin: ALL.filter((p) => p !== "admins:write" && p !== "emergency:execute" && p !== "chat:messages:read"),
  moderator: [
    "stats:read",
    "users:read",
    "users:suspend",
    "users:unsuspend",
    "content:read",
    "content:delete",
    "content:moderate",
    "content:restore",
    "comments:read",
    "comments:moderate",
    "reports:read",
    "reports:resolve",
    "moderation:read",
    "moderation:decide",
    "verification:read",
    "verification:decide",
    "notifications:read",
    "storage:read",
    "settings:read",
    "features:read",
    "emergency:read",
    "audit:read",
    "admins:read",
    "chat:read",
    "chat:accounts:read",
    "chat:accounts:write",
    "chat:restrict",
    "chat:conversations:read",
    "chat:groups:read",
    "chat:groups:write",
    "chat:reports:read",
    "chat:reports:resolve",
    "chat:moderate",
    "chat:content:review",
    "chat:settings:read",
    "chat:audit:read",
    "accounts:read",
    "accounts:block",
    "accounts:unblock",
    "accounts:restrict_features",
    "accounts:history:read",
    "violations:read",
    "violations:write",
    "violations:ban",
    "websites:read",
  ],
  support: [
    "stats:read",
    "users:read",
    "users:message",
    "content:read",
    "comments:read",
    "reports:read",
    "moderation:read",
    "verification:read",
    "notifications:read",
    "notifications:send",
    "storage:read",
    "settings:read",
    "features:read",
    "emergency:read",
    "audit:read",
    "admins:read",
    "chat:read",
    "chat:accounts:read",
    "chat:conversations:read",
    "chat:groups:read",
    "chat:reports:read",
    "chat:settings:read",
    "chat:audit:read",
    "accounts:read",
    "accounts:history:read",
    "violations:read",
  ],
};

/**
 * Chat privacy model enforced by the SocialX backend:
 *  - conversation lists / activity logs expose METADATA ONLY, never message bodies
 *  - message content is reachable only through the reported-content review
 *    endpoint, which needs `chat:content:review`, a valid report id and a written
 *    justification, and writes an immutable access record
 *  - Support has no content-review permission at all
 */
export const CHAT_PRIVILEGED_PERMISSIONS: Permission[] = ["chat:content:review", "chat:messages:read"];

export function roleHasPermission(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function permissionsForRole(role: AdminRole): Permission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);
}

/** Payload of the short-lived assertion token the Admin Console mints per request. */
export const AssertionClaimsSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  sub: z.string().min(1),
  email: z.string().email(),
  role: z.enum(ADMIN_ROLES),
  scope: z.array(z.string()),
  jti: z.string().min(8),
  iat: z.number(),
  exp: z.number(),
});
export type AssertionClaims = z.infer<typeof AssertionClaimsSchema>;

/** Standard SocialX API error envelope. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requiredPermission: z.string().optional(),
    missing: z.array(z.string()).optional(),
  }),
  requestId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export function paginated<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    data: z.array(item),
    pagination: z.object({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1),
      total: z.number().int().min(0),
      totalPages: z.number().int().min(0),
      hasNext: z.boolean(),
      hasPrevious: z.boolean(),
    }),
    filters: z.record(z.string(), z.unknown()).optional(),
  });
}
export type Paginated<T> = {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
  filters?: Record<string, unknown>;
};
