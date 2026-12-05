import { isDifficulty, isStage } from '../content/lessons.js';
import { getQuestion } from '../content/practiceBank.js';
import { LABELS } from '../engine/constants.js';

/**
 * Validates progress records sent by the browser before they are summarised.
 * Unknown or malformed records are dropped. Question topics and difficulty
 * come from the server's own bank, never from the client.
 */

const LIMITS = { lessons: 200, attempts: 2000, runs: 500 };
const VALID_LABELS = new Set(Object.values(LABELS));

const isIsoDate = (v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const lastN = (v, n) => (Array.isArray(v) ? v.slice(-n) : []);

function cleanLesson(l) {
  return l && isDifficulty(l.difficulty) && isStage(l.difficulty, l.stageId) && isIsoDate(l.at)
    ? { difficulty: l.difficulty, stageId: l.stageId, at: l.at }
    : null;
}

function cleanAttempt(a) {
  const q = getQuestion(a?.questionId);
  if (!q || a.difficulty !== q.difficulty || typeof a.correct !== 'boolean' || !isIsoDate(a.at)) return null;
  return { difficulty: q.difficulty, questionId: q.id, topic: q.topic, correct: a.correct, timeMs: 0, at: a.at };
}

function cleanRun(r) {
  if (!r || typeof r.problemId !== 'string' || r.problemId.length > 40 || !VALID_LABELS.has(r.label) || !Number.isInteger(r.hintsUsed) || !isIsoDate(r.at)) {
    return null;
  }
  return {
    problemId: r.problemId,
    label: r.label,
    hintsUsed: Math.max(0, Math.min(2, r.hintsUsed)),
    turnsUsed: Number.isInteger(r.turnsUsed) ? Math.max(0, Math.min(3, r.turnsUsed)) : 0,
    misconception: null,
    at: r.at,
  };
}

export function sanitiseBrowserRecords(body = {}) {
  const keep = (list, limit, clean) => lastN(list, limit).map(clean).filter(Boolean);
  return {
    lessons: keep(body.lessons, LIMITS.lessons, cleanLesson),
    attempts: keep(body.attempts, LIMITS.attempts, cleanAttempt),
    runs: keep(body.runs, LIMITS.runs, cleanRun),
  };
}

/** Accepts a Date#getTimezoneOffset value (minutes); anything else means UTC. */
export function parseTimezoneOffset(value) {
  const tz = Number(value);
  return Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 0;
}
