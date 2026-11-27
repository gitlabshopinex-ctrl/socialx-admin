/**
 * Centralized HTTP client for the SocialX platform API.
 *
 * This is the ONLY channel the Admin Console uses to read or mutate SocialX
 * state. No SocialX table is ever queried from the Admin Console.
 *
 * Responsibilities: base URL configuration, short-lived assertion token minting,
 * request timeout, retry handling for safe (idempotent) requests, response
 * validation against the shared contract, and typed error propagation.
 */
import { signJwt } from "@/lib/jwt";
import { permissionsForRole, type Permission } from "@/contracts/rbac";
import { ROUTES } from "@/socialx-api/router";
import { adminConfig, resolveSocialxBaseUrl } from "./config";
import type { AdminIdentity } from "./auth";

export class SocialxApiError extends Error {
  status: number;
  code: string;
  requiredPermission?: string;
  missing?: string[];
  retriable: boolean;
  constructor(
    status: number,
    code: string,
    message: string,
    options: { requiredPermission?: string; missing?: string[]; retriable?: boolean } = {},
  ) {
    super(message);
    this.name = "SocialxApiError";
    this.status = status;
    this.code = code;
    this.requiredPermission = options.requiredPermission;
    this.missing = options.missing;
    this.retriable = options.retriable ?? false;
  }
}

export type SocialxQuery = Record<string, string | number | boolean | undefined>;

export function buildQuery(query?: SocialxQuery): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "" || value === null) continue;
    params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

/**
 * Mint the 60-second HS256 assertion token SocialX verifies on every request.
 * The admin's role and permissions are signed, not transmitted as plain claims,
 * so they cannot be tampered with from the browser.
 */
export function mintAssertionToken(admin: AdminIdentity): string {
  return signJwt(
    {
      iss: adminConfig.issuer,
      aud: adminConfig.audience,
      sub: admin.id,
      email: admin.email,
      role: admin.role,
      scope: permissionsForRole(admin.role),
      jti: `${admin.id}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
    },
    adminConfig.signingSecret,
    60,
  );
}

export type SocialxRequest = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  admin: AdminIdentity;
  query?: SocialxQuery;
  body?: unknown;
  schema?: { safeParse: (value: unknown) => { success: boolean; data?: unknown; error?: { issues: { message: string; path: (string | number)[] }[] } } };
  timeoutMs?: number;
  /** Origin the admin request arrived on (used to resolve a loopback base URL). */
  origin?: string;
};

const RETRIABLE_STATUS = [408, 429, 500, 502, 503, 504];

async function executeOnce(options: SocialxRequest, attempt: number) {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? adminConfig.requestTimeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${resolveSocialxBaseUrl(options.origin)}/${options.path}${options.method === "GET" ? buildQuery(options.query) : ""}`;
  try {
    const response = await fetch(url, {
      method: options.method,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        authorization: `Bearer ${mintAssertionToken(options.admin)}`,
        "content-type": "application/json",
        "x-socialx-admin-role": options.admin.role,
        "x-request-source": "socialx-admin-console",
      },
      body: options.method === "GET" || options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    const text = await response.text();
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { raw: text };
      }
    }

    if (!response.ok) {
      const envelope = (payload as { error?: { code?: string; message?: string; requiredPermission?: string; missing?: string[] } })?.error;
      throw new SocialxApiError(
        response.status,
        envelope?.code ?? "socialx_error",
        envelope?.message ?? `SocialX API responded with ${response.status}`,
        {
          requiredPermission: envelope?.requiredPermission,
          missing: envelope?.missing,
          retriable: RETRIABLE_STATUS.includes(response.status),
        },
      );
    }

    if (options.schema) {
      const parsed = options.schema.safeParse(payload);
      if (!parsed.success) {
        throw new SocialxApiError(502, "invalid_response", "SocialX API returned an unexpected payload shape", {
          missing: parsed.error?.issues.slice(0, 5).map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`),
        });
      }
      return parsed.data as unknown;
    }
    return payload;
  } catch (error) {
    if (error instanceof SocialxApiError) {
      if (error.retriable && options.method === "GET" && attempt < adminConfig.safeRetries) return null;
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new SocialxApiError(504, "timeout", `SocialX API did not respond within ${timeoutMs}ms`, {
        retriable: options.method === "GET",
      });
    }
    throw new SocialxApiError(502, "network_error", "SocialX API is unreachable from the Admin Console backend", {
      retriable: options.method === "GET",
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Perform a SocialX API call with timeout + retry handling for safe requests. */
export async function socialxRequest<T = unknown>(options: SocialxRequest): Promise<T> {
  const maxAttempts = options.method === "GET" ? adminConfig.safeRetries + 1 : 1;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    const result = await executeOnce(options, attempt);
    if (result !== null) return result as T;
    lastError = new SocialxApiError(503, "unavailable", "SocialX API is temporarily unavailable", { retriable: true });
  }
  throw lastError ?? new SocialxApiError(502, "network_error", "SocialX API request failed");
}

export function permissionForEndpoint(method: string, path: string): Permission | null {
  const segments = path.split("/").filter(Boolean);
  for (const route of ROUTES) {
    if (route.method !== method.toUpperCase()) continue;
    const pattern = route.path.split("/");
    if (pattern.length !== segments.length) continue;
    let matched = true;
    for (let i = 0; i < pattern.length; i += 1) {
      if (pattern[i].startsWith(":")) continue;
      if (pattern[i] !== segments[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return route.permission;
  }
  return null;
}
