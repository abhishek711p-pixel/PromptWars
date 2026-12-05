/** Small DOM and network helpers. All text is inserted with textContent, never as HTML. */

export const $ = (id) => document.getElementById(id);

export function make(tag, { className, text, attrs } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function icon(name, className = 'icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/** JSON fetch with a timeout. The session cookie travels automatically (same origin). */
export async function api(path, { method = 'GET', body, timeoutMs = 30_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || data.reason || 'Something went wrong. Please try again.', res.status, data);
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(err.name === 'AbortError' ? 'The request took too long. Please try again.' : 'Network problem. Check your connection and try again.', 0);
  } finally {
    clearTimeout(timer);
  }
}

// Question counts match the server bank (checked by tests/drills.test.js).
export const DIFFICULTY = Object.freeze({
  easy: { name: 'Easy', blurb: 'The idea, low, high and mid', questions: 12 },
  medium: { name: 'Medium', blurb: 'Full traces and why bounds move', questions: 13 },
  hard: { name: 'Hard', blurb: 'Missing targets, edges and traps', questions: 25 },
});

export const reducedMotion = () =>
  document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const scrollTo = (node, block = 'start') => node?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block });

export function setHidden(node, hidden) {
  if (node) node.hidden = hidden;
}

export function formatDate(isoDay) {
  const [y, m, d] = isoDay.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
