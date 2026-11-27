import crypto from "node:crypto";

/** Minimal HS256 JWT helpers (no external deps). */
function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

type JwtPayload = Record<string, unknown> & { exp: number; iat: number };

export function signJwt(payload: Record<string, unknown>, secret: string, ttlSeconds: number): string {
  const iat = Math.floor(Date.now() / 1000);
  const body: JwtPayload = { ...payload, iat, exp: iat + ttlSeconds };
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify(body));
  const signature = crypto.createHmac("sha256", secret).update(`${header}.${claims}`).digest("base64url");
  return `${header}.${claims}.${signature}`;
}

export type VerifyResult = { ok: true; payload: Record<string, unknown> } | { ok: false; reason: string };

export function verifyJwt(
  token: string,
  secret: string,
  options: { issuer?: string; audience?: string; clockToleranceSeconds?: number } = {},
): VerifyResult {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed token" };
  const [header, claims, signature] = parts;
  const expected = crypto.createHmac("sha256", secret).update(`${header}.${claims}`).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: "bad signature" };
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(claims, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "invalid claims" };
  }
  const now = Math.floor(Date.now() / 1000);
  const tolerance = options.clockToleranceSeconds ?? 2;
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  const iat = typeof payload.iat === "number" ? payload.iat : 0;
  if (exp + tolerance < now) return { ok: false, reason: "token expired" };
  if (iat - tolerance > now) return { ok: false, reason: "token issued in the future" };
  if (options.issuer && payload.iss !== options.issuer) return { ok: false, reason: "bad issuer" };
  if (options.audience && payload.aud !== options.audience) return { ok: false, reason: "bad audience" };
  return { ok: true, payload };
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
