/**
 * Admin Console configuration. Server-only: no privileged value is ever sent to
 * the browser bundle (nothing here is NEXT_PUBLIC_*).
 */
import { adminSessionSecret, socialxAudience, socialxIssuer, socialxSigningSecret } from "@/lib/secrets";

function substitutePort(value: string): string {
  return value.replace(/\$\{PORT\}/g, process.env.PORT ?? "3000");
}

function defaultPort(): string {
  return process.env.PORT ?? "3000";
}

/**
 * Resolve the SocialX API base URL.
 *
 * Next.js expands `${PORT}` while loading .env, which can yield a host with an
 * empty port (e.g. `http://127.0.0.1:/socialx-api/v1`). We repair that case and,
 * for loopback deployments without an explicit port, prefer the origin the
 * request actually arrived on so the console works on any serving port.
 * A real deployment simply sets SOCIALX_API_BASE_URL=https://api.socialx.example/v1
 * and that value is used verbatim.
 */
export function resolveSocialxBaseUrl(requestOrigin?: string): string {
  const FALLBACK_PATH = "/socialx-api/v1";
  const raw = process.env.SOCIALX_API_BASE_URL?.trim();
  if (!raw) {
    return `${requestOrigin ?? `http://127.0.0.1:${defaultPort()}`}${FALLBACK_PATH}`;
  }
  const substituted = substitutePort(raw).replace(/(https?:\/\/[^/\s:]+):(?=\/)/, `$1:${defaultPort()}`);
  try {
    const url = new URL(substituted);
    const path = url.pathname.replace(/\/$/, "");
    const loopback = ["127.0.0.1", "localhost", "0.0.0.0", "::1"].includes(url.hostname);
    if (loopback && !url.port) {
      const origin = requestOrigin ? new URL(requestOrigin).origin : `http://127.0.0.1:${defaultPort()}`;
      return `${origin}${path || FALLBACK_PATH}`;
    }
    return `${url.origin}${path || FALLBACK_PATH}`;
  } catch {
    return `${requestOrigin ?? `http://127.0.0.1:${defaultPort()}`}${FALLBACK_PATH}`;
  }
}

export const adminConfig = {
  socialxBaseUrl: resolveSocialxBaseUrl(),
  get signingSecret() {
    return socialxSigningSecret();
  },
  audience: socialxAudience(),
  issuer: socialxIssuer(),
  get sessionSecret() {
    return adminSessionSecret();
  },
  sessionCookie: process.env.ADMIN_SESSION_COOKIE ?? "sx_admin_session",
  csrfCookie: `${process.env.ADMIN_SESSION_COOKIE ?? "sx_admin_session"}.csrf`,
  idleTtlMinutes: Number.parseInt(process.env.ADMIN_IDLE_TTL_MINUTES ?? "30", 10),
  absoluteTtlMinutes: Number.parseInt(process.env.ADMIN_ABSOLUTE_TTL_MINUTES ?? "480", 10),
  loginMaxAttempts: Number.parseInt(process.env.ADMIN_LOGIN_MAX_ATTEMPTS ?? "5", 10),
  loginWindowMinutes: Number.parseInt(process.env.ADMIN_LOGIN_WINDOW_MINUTES ?? "10", 10),
  requestTimeoutMs: Number.parseInt(process.env.SOCIALX_API_TIMEOUT_MS ?? "15000", 10),
  safeRetries: Number.parseInt(process.env.SOCIALX_API_SAFE_RETRIES ?? "2", 10),
};

export function assertAdminConfig(): void {
  const missing: string[] = [];
  if (!adminConfig.socialxBaseUrl) missing.push("SOCIALX_API_BASE_URL");
  if (missing.length > 0) {
    throw new Error(`Missing required server configuration: ${missing.join(", ")}`);
  }
}
