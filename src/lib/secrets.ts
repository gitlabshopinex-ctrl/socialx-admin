/**
 * Server-side secret resolution.
 *
 * Both sides of the shared signing secret (the Admin Console client that mints
 * assertion tokens and the SocialX API that verifies them) resolve through this
 * module. Secrets must be configured explicitly and are never exposed to the
 * browser.
 */

function requiredSecret(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

/** Shared secret used to sign/verify the 60-second admin assertion tokens. */
export function socialxSigningSecret(): string {
  return requiredSecret("SOCIALX_API_SIGNING_SECRET");
}

/** Hashing pepper for the Admin Console's own session tokens. */
export function adminSessionSecret(): string {
  return requiredSecret("ADMIN_SESSION_SECRET");
}

export function socialxAudience(): string {
  return process.env.SOCIALX_API_AUDIENCE?.trim() || "socialx-api";
}

export function socialxIssuer(): string {
  return process.env.SOCIALX_API_ISSUER?.trim() || "socialx-admin-console";
}
