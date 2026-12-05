/**
 * Practice drills engine (pure functions, unit tested).
 * Order per level: multiple-choice questions first, then input questions.
 * A wrong answer brings the same question back three questions later,
 * so the learner repeats exactly what they got wrong.
 */

export const REPEAT_GAP = 3;

export function buildQueue(questions, track) {
  const mine = questions.filter((q) => q.track === track).sort((a, b) => a.order - b.order);
  return [...mine.filter((q) => q.type === 'mcq'), ...mine.filter((q) => q.type !== 'mcq')].map((q) => q.id);
}

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const parseList = (v) => String(v ?? '').split(/[\s,]+/).filter(Boolean).map(Number);

/** Fields the learner must fill in for an input question, derived from the answer. */
export function inputFields(q) {
  if (q.type === 'numeric') return [{ key: 'value', kind: 'number' }];
  return Object.entries(q.answer).map(([key, value]) => ({
    key,
    kind: Array.isArray(value) ? 'list' : typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'text',
  }));
}

export function checkAnswer(q, response) {
  if (q.type === 'mcq') return response === q.answer;
  if (q.type === 'numeric') return response?.value !== '' && Number(response?.value) === q.answer;
  return Object.entries(q.answer).every(([key, expected]) => {
    const given = response?.[key];
    if (Array.isArray(expected)) {
      const list = parseList(given);
      return list.length === expected.length && list.every((n, i) => n === expected[i]);
    }
    if (typeof expected === 'boolean') return norm(given) === String(expected);
    if (typeof expected === 'number') return given !== '' && given !== undefined && Number(given) === expected;
    return norm(given).replace(/\s/g, '') === norm(expected).replace(/\s/g, '');
  });
}

export function newSession(questions, track) {
  return { track, queue: buildQueue(questions, track), position: 0, results: {}, wrong: 0, repeats: 0, totalMs: 0 };
}

/** Records an answer and returns the updated session (never mutates). */
export function submit(session, questionId, correct, ms) {
  const prev = session.results[questionId] ?? { attempts: 0, wrong: 0, solved: false, ms: [] };
  const result = { attempts: prev.attempts + 1, wrong: prev.wrong + (correct ? 0 : 1), solved: prev.solved || correct, ms: [...prev.ms, Math.round(ms)] };
  const queue = [...session.queue];
  let repeats = session.repeats;
  if (!correct) {
    queue.splice(Math.min(queue.length, session.position + 1 + REPEAT_GAP), 0, questionId);
  }
  if (prev.attempts > 0) repeats += 1;
  return {
    ...session,
    queue,
    results: { ...session.results, [questionId]: result },
    wrong: session.wrong + (correct ? 0 : 1),
    repeats,
    totalMs: session.totalMs + Math.round(ms),
  };
}

export function advance(session) {
  return { ...session, position: Math.min(session.position + 1, session.queue.length) };
}

export function currentId(session) {
  return session.queue[session.position] ?? null;
}

export function sessionStats(session) {
  const answered = Object.values(session.results);
  const attempts = answered.reduce((a, r) => a + r.attempts, 0);
  return {
    done: answered.filter((r) => r.solved).length,
    total: new Set(session.queue).size,
    wrong: session.wrong,
    repeats: session.repeats,
    avgMs: attempts ? Math.round(session.totalMs / attempts) : 0,
  };
}
