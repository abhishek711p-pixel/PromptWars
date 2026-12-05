import { describe, it, expect } from 'vitest';
import { encodeState, decodeState, InvalidTokenError } from '../src/engine/stateToken.js';
import { createRunState } from '../src/engine/flow.js';

const secret = 'test-secret-that-is-long-enough';

describe('signed run state token', () => {
  it('round-trips the run state', () => {
    const state = createRunState();
    expect(decodeState(encodeState(state, secret), secret)).toEqual(state);
  });

  it('rejects a token whose counters were tampered with', () => {
    const token = encodeState(createRunState(), secret);
    const [payload, signature] = token.split('.');
    const state = JSON.parse(Buffer.from(payload, 'base64url').toString());
    state.hintsGiven = -5;
    const forged = `${Buffer.from(JSON.stringify(state)).toString('base64url')}.${signature}`;
    expect(() => decodeState(forged, secret)).toThrow(InvalidTokenError);
  });

  it('rejects a token signed with a different secret', () => {
    const token = encodeState(createRunState(), 'another-secret-also-long-enough');
    expect(() => decodeState(token, secret)).toThrow(InvalidTokenError);
  });

  it.each([undefined, '', 'abc', 'a.b.c', 42])('rejects malformed token %j', (token) => {
    expect(() => decodeState(token, secret)).toThrow(InvalidTokenError);
  });

  it('rejects an expired run', () => {
    const state = { ...createRunState(), createdAt: Date.now() - 7 * 60 * 60 * 1000 };
    expect(() => decodeState(encodeState(state, secret), secret)).toThrow(/expired/);
  });
});
