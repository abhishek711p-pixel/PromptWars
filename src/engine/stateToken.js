import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Run state travels between browser and server as an HMAC-signed token.
 * The client can read it but cannot change turn or hint counters without
 * breaking the signature. This keeps the server stateless, so it works on
 * free hosting that may restart or run several instances.
 */

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export class InvalidTokenError extends Error {
  constructor(message = 'Run state is invalid or expired. Start a new run.') {
    super(message);
    this.name = 'InvalidTokenError';
  }
}

let warnedAboutSecret = false;
let fallbackSecret;

export function resolveSecret(env = process.env) {
  if (env.STATE_SECRET && env.STATE_SECRET.length >= 16) return env.STATE_SECRET;
  if (!fallbackSecret) fallbackSecret = randomBytes(32).toString('hex');
  if (!warnedAboutSecret && env.NODE_ENV !== 'test') {
    console.warn('STATE_SECRET is not set (min 16 chars). Using a random per-process secret.');
    warnedAboutSecret = true;
  }
  return fallbackSecret;
}

function sign(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function encodeState(state, secret = resolveSecret()) {
  const payload = Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function decodeState(token, secret = resolveSecret(), now = Date.now()) {
  if (typeof token !== 'string' || token.length > 60000) throw new InvalidTokenError();

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) throw new InvalidTokenError();

  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new InvalidTokenError();
  }

  let state;
  try {
    state = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidTokenError();
  }

  if (!state || state.v !== 1 || typeof state.createdAt !== 'number') throw new InvalidTokenError();
  if (now - state.createdAt > MAX_AGE_MS) throw new InvalidTokenError('This run has expired. Start a new run.');

  return state;
}
