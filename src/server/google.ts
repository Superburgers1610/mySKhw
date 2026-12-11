import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Google OAuth and Calendar API over plain fetch; no Google SDK needed for five calls.

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';

/** Google answered with an error: `status` and Google's reason (e.g. invalid_grant). */
export class GoogleError extends Error {
  constructor(
    public status: number,
    public reason: string,
  ) {
    super(`google ${status} ${reason}`);
  }
}

const redirectUri = (origin: string) => `${origin}/api/integrations/google/callback`;

/** The consent URL: offline access, the narrow calendar scope, PKCE. */
export function consentUrl(origin: string, state: string, challenge: string, loginHint?: string) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: `openid email ${CALENDAR_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenCall(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...body,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new GoogleError(res.status, json.error ?? 'token');
  return json as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope: string;
    id_token?: string;
  };
}

export const exchangeCode = (origin: string, code: string, verifier: string) =>
  tokenCall({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri(origin),
  });

export const refreshAccess = async (refreshToken: string) =>
  (await tokenCall({ grant_type: 'refresh_token', refresh_token: refreshToken })).access_token;

export const revoke = (token: string) =>
  fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: 'POST',
  }).catch(() => {});

/**
 * The ID token's claims. It came straight from Google's token endpoint over TLS, so the signature
 * needn't be checked (OIDC Core 3.1.3.7); the audience and issuer still are.
 */
export function idClaims(idToken: string) {
  const claims = JSON.parse(Buffer.from(idToken.split('.')[1]!, 'base64url').toString()) as {
    aud: string;
    iss: string;
    sub: string;
    email: string;
  };
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID || !claims.iss.endsWith('accounts.google.com'))
    throw new Error('bad id token');
  return claims;
}

/** Calendar API call with the user's access token. 404/410 on delete count as done. */
export async function api<T = unknown>(
  access: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T | null> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok)
    throw new GoogleError(
      res.status,
      json?.error?.errors?.[0]?.reason ?? json?.error?.status ?? '',
    );
  return json as T;
}

// Refresh tokens at rest: AES-256-GCM, key from GOOGLE_TOKEN_ENC_KEY (32 bytes, base64).
const KEY_ID = 'k1';
const key = () => Buffer.from(process.env.GOOGLE_TOKEN_ENC_KEY!, 'base64');

export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final(), c.getAuthTag()]);
  return { ciphertext: data, iv, keyId: KEY_ID };
}

export function decrypt(data: Buffer, iv: Buffer) {
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(data.subarray(-16));
  return Buffer.concat([d.update(data.subarray(0, -16)), d.final()]).toString('utf8');
}

/** Postgres bytea travels as '\x…' hex through PostgREST. */
export const toBytea = (b: Buffer) => `\\x${b.toString('hex')}`;
export const fromBytea = (s: string) => Buffer.from(s.replace(/^\\x/, ''), 'hex');
