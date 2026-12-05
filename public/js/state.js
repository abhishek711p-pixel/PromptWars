/**
 * Shared client state. Holds only display state; the server owns progress.
 * Modules subscribe to changes (for example, the active difficulty).
 */
const listeners = new Set();

export const state = {
  difficulty: 'easy',
  storage: { kind: 'memory', persistent: false, available: true },
};

export function setState(patch) {
  const changed = Object.keys(patch).filter((k) => state[k] !== patch[k]);
  Object.assign(state, patch);
  if (changed.length) for (const fn of listeners) fn(state, changed);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Browser-only UI preferences (not learning data). */
export const prefs = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(`bl-${key}`);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`bl-${key}`, JSON.stringify(value));
    } catch {
      /* storage blocked: the preference lasts for this visit */
    }
  },
};
