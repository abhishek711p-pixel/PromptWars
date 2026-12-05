/**
 * Learner analytics, kept only in this browser (no personal data, no server).
 * Pure functions so they can be unit tested; the page wires them to storage.
 */

export const STORAGE_KEY = 'bst-analytics-v1';
const LEVEL_ORDER = ['easy', 'official', 'medium', 'hard'];

export function emptyStats() {
  return { runs: [] };
}

/** Wrong attempts in a run: every turn that did not end in a correct answer, minus a Show Solution click. */
export function wrongAttempts({ turnsUsed, label, usedShowSolution }) {
  if (label !== 'Getting Started') return Math.max(0, turnsUsed - 1);
  return Math.max(0, turnsUsed - (usedShowSolution ? 1 : 0));
}

export function recordRun(stats, run) {
  const entry = {
    problemId: run.problemId,
    label: run.label,
    hints: run.hints,
    turns: run.turnsUsed,
    wrong: wrongAttempts(run),
    ms: Math.max(0, Math.round(run.ms)),
    at: run.at ?? Date.now(),
  };
  return { runs: [...stats.runs, entry].slice(-200) };
}

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function summarise(stats) {
  const runs = stats.runs;
  const solved = runs.filter((r) => r.label !== 'Getting Started');
  const byLevel = {};
  for (const r of runs) {
    const l = (byLevel[r.problemId] ??= { attempts: 0, solved: 0, bestMs: null, lastMs: null, lastLabel: null, repeats: 0 });
    l.attempts += 1;
    if (r.label !== 'Getting Started') {
      l.solved += 1;
      l.bestMs = l.bestMs === null ? r.ms : Math.min(l.bestMs, r.ms);
    }
    l.lastMs = r.ms;
    l.lastLabel = r.label;
  }
  for (const l of Object.values(byLevel)) l.repeats = Math.max(0, l.attempts - 1);

  return {
    total: runs.length,
    solved: solved.length,
    wrong: runs.reduce((a, r) => a + r.wrong, 0),
    hints: runs.reduce((a, r) => a + r.hints, 0),
    repeats: Object.values(byLevel).reduce((a, l) => a + l.repeats, 0),
    avgMs: Math.round(avg(runs.map((r) => r.ms))),
    accuracy: runs.length ? Math.round((solved.length / runs.length) * 100) : 0,
    byLevel,
  };
}

/**
 * Which level to practise next.
 * A level the learner struggled with (needed the solution, or took far longer
 * than their average) comes back after they have done at least one other run.
 * Otherwise they move to the next level they have not yet solved.
 */
export function nextSuggestion(stats) {
  const runs = stats.runs;
  if (runs.length === 0) return { problemId: 'easy', reason: 'Start with the easiest level.' };

  const average = avg(runs.map((r) => r.ms));
  for (let i = runs.length - 2; i >= 0; i -= 1) {
    const r = runs[i];
    const struggled = r.label === 'Getting Started' || (runs.length >= 3 && r.ms > average * 1.5);
    const retriedSince = runs.slice(i + 1).some((later) => later.problemId === r.problemId);
    if (struggled && !retriedSince) {
      return {
        problemId: r.problemId,
        reason: r.label === 'Getting Started' ? 'You needed the solution here. Try it again now.' : 'This one took you much longer than usual. Try it again.',
        isRepeat: true,
      };
    }
  }

  const { byLevel } = summarise(stats);
  const next = LEVEL_ORDER.find((id) => !(byLevel[id]?.solved > 0));
  if (next) return { problemId: next, reason: 'Next level you have not solved yet.' };
  return { problemId: 'official', reason: 'All levels solved. Try the official problem without any hints.' };
}

/** Compares this run with the previous run on the same level. */
export function compareWithPrevious(stats) {
  const runs = stats.runs;
  const last = runs.at(-1);
  if (!last) return null;
  const previous = runs.slice(0, -1).reverse().find((r) => r.problemId === last.problemId);
  if (!previous) return null;
  const diff = Math.round((previous.ms - last.ms) / 1000);
  if (diff > 0) return `${diff} s faster than your last try on this level.`;
  if (diff < 0) return `${-diff} s slower than your last try on this level.`;
  return 'Same time as your last try on this level.';
}

export function formatMs(ms) {
  if (!ms) return '0 s';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
