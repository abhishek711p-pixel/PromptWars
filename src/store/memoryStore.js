/**
 * Development fallback used when DATABASE_URL is not set. Same interface as
 * the Postgres store, but data lives in this process only and is lost on
 * restart. `persistent: false` is reported to the browser so the UI can say
 * so honestly instead of pretending progress is saved permanently.
 */
export function createMemoryStore({ now = () => new Date() } = {}) {
  const sessions = new Map();

  function ensure(id) {
    let s = sessions.get(id);
    if (!s) {
      s = { difficulty: 'easy', createdAt: now().toISOString(), lessons: new Map(), attempts: [], runs: new Map(), custom: [] };
      sessions.set(id, s);
    }
    return s;
  }

  return {
    kind: 'memory',
    persistent: false,

    async getProfile(id) {
      const s = sessions.get(id);
      return s ? { difficulty: s.difficulty, createdAt: s.createdAt } : null;
    },
    async setDifficulty(id, difficulty) {
      ensure(id).difficulty = difficulty;
    },
    async completeStage(id, difficulty, stageId) {
      const key = `${difficulty}:${stageId}`;
      const s = ensure(id);
      if (!s.lessons.has(key)) s.lessons.set(key, { difficulty, stageId, at: now().toISOString() });
    },
    async recordAttempt(id, a) {
      ensure(id).attempts.push({ ...a, misconception: a.misconception ?? null, at: now().toISOString() });
    },
    async recordTutorRun(id, r) {
      const s = ensure(id);
      if (!s.runs.has(r.runId)) {
        const { runId, ...rest } = r;
        s.runs.set(runId, { ...rest, misconception: r.misconception ?? null, at: now().toISOString() });
      }
    },
    async saveCustomQuestion(id, c) {
      ensure(id).custom.push({ ...c, reference: c.reference ?? '', instructions: c.instructions ?? '', createdAt: now().toISOString() });
    },
    async listCustomQuestions(id, limit = 5) {
      return [...(sessions.get(id)?.custom ?? [])].reverse().slice(0, limit);
    },
    async completedStages(id, difficulty) {
      return [...(sessions.get(id)?.lessons.values() ?? [])].filter((l) => l.difficulty === difficulty).map((l) => l.stageId);
    },
    async practiceSummary(id, difficulty) {
      const out = new Map();
      for (const a of sessions.get(id)?.attempts ?? []) {
        if (a.difficulty !== difficulty) continue;
        const r = out.get(a.questionId) ?? { questionId: a.questionId, attempts: 0, correct: 0, solved: false };
        r.attempts += 1;
        if (a.correct) r.correct += 1;
        r.solved = r.correct > 0;
        out.set(a.questionId, r);
      }
      return [...out.values()].sort((x, y) => x.questionId.localeCompare(y.questionId));
    },
    async recentAttempts(id, difficulty, limit = 10) {
      return (sessions.get(id)?.attempts ?? [])
        .filter((a) => a.difficulty === difficulty)
        .slice(-limit)
        .map((a) => ({ questionId: a.questionId, correct: a.correct }));
    },
    async loadLearnerData(id) {
      const s = sessions.get(id);
      if (!s) return { profile: null, lessons: [], attempts: [], runs: [] };
      return {
        profile: { difficulty: s.difficulty, createdAt: s.createdAt },
        lessons: [...s.lessons.values()],
        attempts: [...s.attempts],
        runs: [...s.runs.values()],
      };
    },
    async deleteLearnerData(id) {
      sessions.delete(id);
    },
    async ping() {},
    async close() {},
  };
}
