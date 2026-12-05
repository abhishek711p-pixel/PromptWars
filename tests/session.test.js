import { describe, it, expect } from 'vitest';
import { parseCookies, signSessionId, verifySessionValue } from '../src/session/anonymousSession.js';

const secret = 'session-test-secret-long-enough';
const id = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('anonymous session cookie', () => {
  it('verifies a value it signed', () => {
    expect(verifySessionValue(signSessionId(id, secret), secret)).toBe(id);
  });

  it('rejects a changed id, a changed signature and a different secret', () => {
    const value = signSessionId(id, secret);
    const otherId = 'a8098c1a-f86e-41a1-91a0-1f6c1e8e8f8a';
    expect(verifySessionValue(`${otherId}${value.slice(id.length)}`, secret)).toBeNull();
    expect(verifySessionValue(`${value.slice(0, -2)}xx`, secret)).toBeNull();
    expect(verifySessionValue(value, 'another-secret-long-enough')).toBeNull();
  });

  it('rejects malformed values', () => {
    for (const bad of [undefined, '', 'abc', `${id}`, `not-a-uuid.${'x'.repeat(43)}`, 'x'.repeat(500)]) {
      expect(verifySessionValue(bad, secret)).toBeNull();
    }
  });

  it('parses cookie headers safely', () => {
    expect(parseCookies('a=1; bl_sid=x.y; bad; c=%E0%A4')).toEqual({ a: '1', bl_sid: 'x.y', c: '' });
    expect(parseCookies(undefined)).toEqual({});
  });
});
