/**
 * Learner progress kept in this browser (localStorage). No database is used.
 * Data is validated on every load; corrupted or unknown data is discarded
 * instead of crashing, and quota errors are reported, not hidden.
 * Nothing security-sensitive lives here: answers are still checked and the
 * Tutor Challenge is still enforced by the server.
 */

const KEY = 'bl-progress-v1';
const LEVELS = ['easy', 'medium', 'hard'];
const LABELS = ['Demonstrated Understanding', 'Developing', 'Getting Started'];
const MAX_ATTEMPTS = 2000;
const MAX_RUNS = 500;

const isIso = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

const valid = {
  lesson: (l) => l && LEVELS.includes(l.difficulty) && isText(l.stageId, 40) && isIso(l.at),
  attempt: (a) =>
    a && LEVELS.includes(a.difficulty) && isText(a.questionId, 20) && isText(a.topic, 40) && typeof a.correct === 'boolean' && Number.isInteger(a.timeMs) && isIso(a.at),
  run: (r) => r && isText(r.problemId, 40) && LABELS.includes(r.label) && Number.isInteger(r.hintsUsed) && Number.isInteger(r.turnsUsed) && isIso(r.at),
};

const empty = () => ({ v: 1, difficulty: null, lessons: [], attempts: [], runs: [] });

export const storageStatus = { available: true, recovered: false, full: false };

function read() {
  let raw;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    storageStatus.available = false;
    return empty();
  }
  if (raw === null) return empty();
  try {
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !Array.isArray(d.lessons) || !Array.isArray(d.attempts) || !Array.isArray(d.runs)) throw new Error('bad shape');
    const clean = {
      v: 1,
      difficulty: LEVELS.includes(d.difficulty) ? d.difficulty : null,
      lessons: d.lessons.filter(valid.lesson),
      attempts: d.attempts.filter(valid.attempt).slice(-MAX_ATTEMPTS),
      runs: d.runs.filter(valid.run).slice(-MAX_RUNS),
    };
    if (clean.lessons.length !== d.lessons.length || clean.attempts.length !== d.attempts.length || clean.runs.length !== d.runs.length) storageStatus.recovered = true;
    return clean;
  } catch {
    storageStatus.recovered = true;
    return empty();
  }
}

let data = read();

function save() {
  if (!storageStatus.available) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    storageStatus.full = false;
    return true;
  } catch (err) {
    // QuotaExceededError: keep working in memory and say so.
    storageStatus.full = err?.name === 'QuotaExceededError' || err?.code === 22;
    if (!storageStatus.full) storageStatus.available = false;
    return false;
  }
}

export const localProgress = {
  snapshot: () => ({ lessons: data.lessons, attempts: data.attempts, runs: data.runs }),
  difficulty: () => data.difficulty,
  setDifficulty(d) {
    if (!LEVELS.includes(d)) return false;
    data.difficulty = d;
    return save();
  },
  completedStages: (difficulty) => data.lessons.filter((l) => l.difficulty === difficulty).map((l) => l.stageId),
  completeStage(difficulty, stageId) {
    if (data.lessons.some((l) => l.difficulty === difficulty && l.stageId === stageId)) return true;
    data.lessons.push({ difficulty, stageId, at: new Date().toISOString() });
    return save();
  },
  /** Only results returned by the server's answer check are recorded. */
  recordAttempt({ difficulty, questionId, topic, correct, timeMs }) {
    data.attempts.push({ difficulty, questionId, topic, correct, timeMs: Math.max(0, Math.min(3_600_000, Math.round(timeMs) || 0)), at: new Date().toISOString() });
    data.attempts = data.attempts.slice(-MAX_ATTEMPTS);
    return save();
  },
  practiceStatus(difficulty) {
    const out = new Map();
    for (const a of data.attempts) {
      if (a.difficulty !== difficulty) continue;
      const s = out.get(a.questionId) ?? { attempts: 0, correct: 0 };
      s.attempts += 1;
      if (a.correct) s.correct += 1;
      out.set(a.questionId, s);
    }
    return out;
  },
  recordRun({ problemId, label, hintsUsed, turnsUsed }) {
    data.runs.push({ problemId, label, hintsUsed, turnsUsed, at: new Date().toISOString() });
    data.runs = data.runs.slice(-MAX_RUNS);
    return save();
  },
  clear() {
    data = empty();
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing stored */
    }
  },
};
