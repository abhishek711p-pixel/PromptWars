import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Anonymous learner sessions. No accounts, no personal data.
 *
 * The browser holds one HttpOnly cookie: "<uuid>.<hmac>". The HMAC is keyed
 * with a server secret, so a client cannot invent or alter a session id to
 * read another learner's data. Every data route reads the session id only
 * from this verified cookie, never from the request body or URL.
 */

export const SESSION_COOKIE = 'bl_sid';
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A separate key for cookies, derived from the main secret. */
function sessionKey(secret) {
  return createHmac('sha256', secret).update('binary-learners/session-cookie/v1').digest();
}

export function signSessionId(id, secret) {
  return `${id}.${createHmac('sha256', sessionKey(secret)).update(id).digest('base64url')}`;
}

/** Returns the session id if the cookie value is authentic, otherwise null. */
export function verifySessionValue(value, secret) {
  if (typeof value !== 'string' || value.length > 200) return null;
  const dot = value.indexOf('.');
  if (dot < 0) return null;
  const id = value.slice(0, dot);
  if (!UUID.test(id)) return null;
  const expected = Buffer.from(signSessionId(id, secret));
  const actual = Buffer.from(value);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return id;
}

export function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key || key in out) continue;
    try {
      out[key] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      out[key] = '';
    }
  }
  return out;
}

/**
 * Express middleware: attaches req.sessionId (verified or newly issued).
 * A missing or forged cookie simply gets a fresh, empty session.
 */
export function anonymousSession({ secret, secure = false } = {}) {
  if (!secret) throw new Error('anonymousSession needs a secret');
  return (req, res, next) => {
    const existing = verifySessionValue(parseCookies(req.headers.cookie)[SESSION_COOKIE], secret);
    req.sessionId = existing ?? randomUUID();
    req.isNewSession = !existing;
    if (!existing) {
      const attrs = [`${SESSION_COOKIE}=${signSessionId(req.sessionId, secret)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${MAX_AGE_SECONDS}`];
      if (secure) attrs.push('Secure');
      res.append('Set-Cookie', attrs.join('; '));
    }
    next();
  };
}
