import { readFileSync } from 'node:fs';

/**
 * The 50-question practice bank. It lives on the server: the browser only
 * ever receives questions without answers, explanations or traces, and every
 * answer is checked here, so a client cannot fake a correct result.
 *
 * Difficulty mapping: Easy = Foundations (level 1), Medium = Single Steps
 * (level 2), Hard = Full Traces and Edge Cases plus Advanced Applications
 * (levels 3 and 4).
 */

const LEVEL_TO_DIFFICULTY = { 1: 'easy', 2: 'medium', 3: 'hard', 4: 'hard' };
const MAX_FIELD_LENGTH = 200;

const raw = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));

export const QUESTIONS = Object.freeze(
  raw.questions
    .map((q) => Object.freeze({ ...q, difficulty: LEVEL_TO_DIFFICULTY[q.level] }))
    .sort((a, b) => a.order - b.order),
);
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

export const getQuestion = (id) => (typeof id === 'string' ? BY_ID.get(id) ?? null : null);
export const questionsFor = (difficulty) => QUESTIONS.filter((q) => q.difficulty === difficulty);
export const questionCount = (difficulty) => questionsFor(difficulty).length;

const FIELD_LABELS = {
  binarySearchChecks: 'Binary Search comparisons',
  checks: 'Middle elements checked',
  col: 'Column',
  count: 'Count',
  finalHigh: 'Final high',
  finalLow: 'Final low',
  firstIndex: 'First index',
  firstOccurrenceIndex: 'Index of the first occurrence',
  flatIndex: 'Flat index',
  foundAtIndex: 'Index where it is found',
  high: 'high',
  index: 'Index',
  isFirstOccurrence: 'Is it the first occurrence?',
  lastIndex: 'Last index',
  linearScanChecks: 'Linear scan checks',
  low: 'low',
  mid: 'mid',
  midSequence: 'Mid indexes in order',
  moveLowWhen: 'Condition that moves low',
  newHigh: 'New high',
  newLow: 'New low',
  returnedIndex: 'Returned index',
  returns: 'Return value',
  row: 'Row',
  value: 'Your answer',
};

/** The input boxes a question needs, derived from the shape of its answer. */
export function inputFields(q) {
  if (q.type === 'mcq') return [];
  if (q.type === 'numeric') return [{ key: 'value', kind: 'number', label: FIELD_LABELS.value }];
  return Object.entries(q.answer).map(([key, value]) => ({
    key,
    label: FIELD_LABELS[key] ?? key,
    kind: Array.isArray(value) ? 'list' : typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'text',
  }));
}

/** What the browser may see: no answer, explanation, trace or misconception tag. */
export function publicQuestion(q) {
  return {
    id: q.id,
    order: q.order,
    difficulty: q.difficulty,
    levelName: q.levelName,
    type: q.type,
    topic: q.topic,
    question: q.question,
    ...(Array.isArray(q.array) ? { array: q.array } : {}),
    ...(q.type === 'mcq' ? { options: q.options.map((o) => ({ id: o.id, text: o.text })) } : {}),
    fields: inputFields(q),
    hints: q.hints,
  };
}

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const parseList = (v) => String(v ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
const isNumberText = (v) => typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v));

/**
 * Validates the shape of a learner response. Returns a clean response or
 * null when it is malformed, so bad input is rejected before checking.
 */
export function sanitiseResponse(q, response) {
  if (q.type === 'mcq') {
    return typeof response === 'string' && q.options.some((o) => o.id === response) ? response : null;
  }
  if (!response || typeof response !== 'object' || Array.isArray(response)) return null;
  const clean = {};
  for (const { key } of inputFields(q)) {
    const value = response[key];
    if (value === undefined || value === null) clean[key] = '';
    else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') clean[key] = String(value).slice(0, MAX_FIELD_LENGTH);
    else return null;
  }
  return clean;
}

/** True when the response matches the stored answer. Partial answers are wrong. */
export function checkAnswer(q, response) {
  if (q.type === 'mcq') return response === q.answer;
  if (q.type === 'numeric') return isNumberText(response.value) && Number(response.value) === q.answer;
  return Object.entries(q.answer).every(([key, expected]) => {
    const given = response[key];
    if (Array.isArray(expected)) {
      const list = parseList(given);
      return list.length === expected.length && list.every((n, i) => n === expected[i]);
    }
    if (typeof expected === 'boolean') return norm(given) === String(expected) || norm(given) === (expected ? 'yes' : 'no');
    if (typeof expected === 'number') return isNumberText(given) && Number(given) === expected;
    return norm(given).replace(/\s/g, '') === norm(expected).replace(/\s/g, '');
  });
}

/** The answer in readable form, shown only after the learner has answered. */
export function answerText(q) {
  if (q.type === 'mcq') return q.options.find((o) => o.id === q.answer)?.text ?? q.answer;
  if (q.type === 'numeric') return String(q.answer);
  return Object.entries(q.answer)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : v}`)
    .join('; ');
}
