/**
 * Postgres implementation of the learner store (Neon in production).
 * Every statement is parameterised and every query is scoped by the session
 * id taken from the verified cookie. Writes create the session row in the
 * same statement, so each write is one round trip.
 */

const ENSURE_SESSION = `INSERT INTO learner_sessions (id) VALUES ($1)
  ON CONFLICT (id) DO UPDATE SET last_seen_at = now()`;

export function createPostgresStore(db, { onClose } = {}) {
  const q = (text, params) => db.query(text, params);

  return {
    kind: 'postgres',
    persistent: true,

    async getProfile(sessionId) {
      const { rows } = await q('SELECT difficulty, created_at FROM learner_sessions WHERE id = $1', [sessionId]);
      return rows[0] ? { difficulty: rows[0].difficulty, createdAt: new Date(rows[0].created_at).toISOString() } : null;
    },

    async setDifficulty(sessionId, difficulty) {
      await q(
        `INSERT INTO learner_sessions (id, difficulty) VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET difficulty = EXCLUDED.difficulty, last_seen_at = now()`,
        [sessionId, difficulty],
      );
    },

    async completeStage(sessionId, difficulty, stageId) {
      await q(
        `WITH s AS (${ENSURE_SESSION})
         INSERT INTO lesson_progress (session_id, difficulty, stage_id) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [sessionId, difficulty, stageId],
      );
    },

    async recordAttempt(sessionId, a) {
      await q(
        `WITH s AS (${ENSURE_SESSION})
         INSERT INTO practice_attempts (session_id, difficulty, question_id, topic, misconception, correct, time_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [sessionId, a.difficulty, a.questionId, a.topic, a.misconception ?? null, a.correct, a.timeMs],
      );
    },

    async recordTutorRun(sessionId, r) {
      await q(
        `WITH s AS (${ENSURE_SESSION})
         INSERT INTO tutor_runs (run_id, session_id, problem_id, label, outcome, hints_used, turns_used, misconception)
         VALUES ($2, $1, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (run_id) DO NOTHING`,
        [sessionId, r.runId, r.problemId, r.label, r.outcome, r.hintsUsed, r.turnsUsed, r.misconception ?? null],
      );
    },

    async saveCustomQuestion(sessionId, c) {
      await q(
        `WITH s AS (${ENSURE_SESSION})
         INSERT INTO custom_questions (session_id, question, reference, instructions, array_values, target)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [sessionId, c.question, c.reference || null, c.instructions || null, c.array, c.target],
      );
    },

    async listCustomQuestions(sessionId, limit = 5) {
      const { rows } = await q(
        `SELECT question, reference, instructions, array_values, target, created_at
         FROM custom_questions WHERE session_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
        [sessionId, limit],
      );
      return rows.map((r) => ({
        question: r.question,
        reference: r.reference ?? '',
        instructions: r.instructions ?? '',
        array: r.array_values.map(Number),
        target: Number(r.target),
        createdAt: new Date(r.created_at).toISOString(),
      }));
    },

    async completedStages(sessionId, difficulty) {
      const { rows } = await q('SELECT stage_id FROM lesson_progress WHERE session_id = $1 AND difficulty = $2', [sessionId, difficulty]);
      return rows.map((r) => r.stage_id);
    },

    /** Per-question attempt counts for one difficulty. */
    async practiceSummary(sessionId, difficulty) {
      const { rows } = await q(
        `SELECT question_id, count(*)::int AS attempts, (count(*) FILTER (WHERE correct))::int AS correct
         FROM practice_attempts WHERE session_id = $1 AND difficulty = $2 GROUP BY question_id ORDER BY question_id`,
        [sessionId, difficulty],
      );
      return rows.map((r) => ({ questionId: r.question_id, attempts: r.attempts, correct: r.correct, solved: r.correct > 0 }));
    },

    /** The most recent answers at one difficulty, oldest first. */
    async recentAttempts(sessionId, difficulty, limit = 10) {
      const { rows } = await q(
        `SELECT question_id, correct FROM (
           SELECT question_id, correct, created_at, id FROM practice_attempts
           WHERE session_id = $1 AND difficulty = $2 ORDER BY created_at DESC, id DESC LIMIT $3
         ) recent ORDER BY created_at, id`,
        [sessionId, difficulty, limit],
      );
      return rows.map((r) => ({ questionId: r.question_id, correct: r.correct }));
    },

    /** Everything the progress page needs, fetched in parallel. */
    async loadLearnerData(sessionId) {
      const [profile, lessons, attempts, runs] = await Promise.all([
        this.getProfile(sessionId),
        q('SELECT difficulty, stage_id, completed_at FROM lesson_progress WHERE session_id = $1', [sessionId]),
        q(
          `SELECT difficulty, question_id, topic, misconception, correct, time_ms, created_at
           FROM practice_attempts WHERE session_id = $1 ORDER BY created_at, id LIMIT 2000`,
          [sessionId],
        ),
        q(
          `SELECT problem_id, label, outcome, hints_used, turns_used, misconception, created_at
           FROM tutor_runs WHERE session_id = $1 ORDER BY created_at LIMIT 500`,
          [sessionId],
        ),
      ]);
      return {
        profile,
        lessons: lessons.rows.map((r) => ({ difficulty: r.difficulty, stageId: r.stage_id, at: new Date(r.completed_at).toISOString() })),
        attempts: attempts.rows.map((r) => ({
          difficulty: r.difficulty,
          questionId: r.question_id,
          topic: r.topic,
          misconception: r.misconception,
          correct: r.correct,
          timeMs: r.time_ms,
          at: new Date(r.created_at).toISOString(),
        })),
        runs: runs.rows.map((r) => ({
          problemId: r.problem_id,
          label: r.label,
          outcome: r.outcome,
          hintsUsed: r.hints_used,
          turnsUsed: r.turns_used,
          misconception: r.misconception,
          at: new Date(r.created_at).toISOString(),
        })),
      };
    },

    async deleteLearnerData(sessionId) {
      await q('DELETE FROM learner_sessions WHERE id = $1', [sessionId]);
    },

    async ping() {
      await q('SELECT 1');
    },

    async close() {
      await onClose?.();
    },
  };
}
