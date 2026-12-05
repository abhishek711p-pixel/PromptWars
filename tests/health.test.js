import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('health check', () => {
  it('responds with ok', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', storage: 'memory', persistent: false, progressStorage: 'browser' });
  });

  it('does not reveal the server framework', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('static frontend', () => {
  it('serves the tutor page with the problem panel and a strict CSP', async () => {
    const res = await request(createApp({ provider: null })).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('id="problem-array"');
    expect(res.text).toContain('Show solution');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
  });

  it('never ships an API key or provider URL to the browser', async () => {
    const res = await request(createApp({ provider: null })).get('/app.js');
    expect(res.status).toBe(200);
    expect(res.text).not.toMatch(/generativelanguage|GEMINI|api[_-]?key/i);
  });
});

describe('efficiency headers', () => {
  it('compresses API responses and revalidates the HTML page', async () => {
    const app = createApp({ provider: null });
    const lesson = await request(app).get('/api/lessons/hard').set('Accept-Encoding', 'gzip');
    expect(lesson.headers['content-encoding']).toBe('gzip');
    const page = await request(app).get('/');
    expect(page.headers['cache-control']).toBe('no-cache');
    const css = await request(app).get('/styles.css');
    expect(css.headers['cache-control']).toBe('no-cache');
    expect(css.headers.etag).toBeTruthy();
  });
});
