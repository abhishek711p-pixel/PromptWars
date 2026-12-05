/**
 * Practice queue (pure functions, unit tested). Questions are served in
 * order; a wrong answer brings the same question back after two others, so
 * the learner repeats exactly what they got wrong. Correctness is decided by
 * the server, never here.
 */

export const REPEAT_GAP = 2;

/** Unsolved questions first, in order. When everything is solved, the whole set again. */
export function newQueue(questionIds, solvedIds = new Set()) {
  const open = questionIds.filter((id) => !solvedIds.has(id));
  return { queue: open.length ? open : [...questionIds], position: 0, review: open.length === 0 };
}

/** Records an answer and returns the updated queue (never mutates). */
export function submit(session, questionId, correct) {
  if (correct) return session;
  const queue = [...session.queue];
  queue.splice(Math.min(queue.length, session.position + 1 + REPEAT_GAP), 0, questionId);
  return { ...session, queue };
}

export function advance(session) {
  return { ...session, position: Math.min(session.position + 1, session.queue.length) };
}

export function currentId(session) {
  return session.queue[session.position] ?? null;
}
