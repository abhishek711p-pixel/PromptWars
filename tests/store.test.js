import { describe, it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createPostgresStore } from '../src/store/postgresStore.js';
import { createMemoryStore } from '../src/store/memoryStore.js';
import { runMigrations } from '../src/store/migrate.js';

const A = '6f1c2a3b-1d2e-4f5a-8b6c-7d8e9f0a1b2c';
const B = '7a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d';
const RUN = '8b3c4d5e-6f7a-4b8c-ad9e-1f2a3b4c5d6e';

async function postgres() {
  const db = new PGlite();
  const adapter = { query: (t, p) => db.query(t, p), exec: (t) => db.exec(t) };
  await runMigrations(adapter, { logger: {} });
  return { store: createPostgresStore(adapter), adapter };
}

// The same contract runs against real Postgres (PGlite) and the memory fallback.
const backends = [
  ['postgres (PGlite)', async () => (await postgres()).store],
  ['memory', async () => createMemoryStore()],
];

describe.each(backends)('learner store contract: %s', (_name, make) => {
  let store;
  beforeAll(async () => {
    store = await make();
  });

  it('has no profile for an unknown session', async () => {
    expect(await store.getProfile(A)).toBeNull();
    expect(await store.loadLearnerData(A)).toMatchObject({ lessons: [], attempts: [], runs: [] });
  });

  it('stores difficulty, lessons, attempts, runs and custom questions per session', async () => {
    await store.setDifficulty(A, 'medium');
    await store.completeStage(A, 'medium', 'bounds');
    await store.completeStage(A, 'medium', 'bounds');
    await store.recordAttempt(A, { difficulty: 'medium', questionId: 'BS-L2-01', topic: 'mid_formula', correct: false, timeMs: 900 });
    await store.recordAttempt(A, { difficulty: 'medium', questionId: 'BS-L2-01', topic: 'mid_formula', correct: true, timeMs: 700 });
    const run = { runId: RUN, problemId: 'official', label: 'Developing', outcome: 'correct', hintsUsed: 1, turnsUsed: 2, misconception: 'wrong_boundary_update' };
    await store.recordTutorRun(A, run);
    await store.recordTutorRun(A, run);
    await store.saveCustomQuestion(A, { question: 'Find 9 in [1, 9]', array: [1, 9], target: 9 });

    expect(await store.getProfile(A)).toMatchObject({ difficulty: 'medium' });
    expect(await store.completedStages(A, 'medium')).toEqual(['bounds']);
    expect(await store.completedStages(A, 'easy')).toEqual([]);
    expect(await store.practiceSummary(A, 'medium')).toEqual([{ questionId: 'BS-L2-01', attempts: 2, correct: 1, solved: true }]);
    expect(await store.recentAttempts(A, 'medium', 5)).toEqual([
      { questionId: 'BS-L2-01', correct: false },
      { questionId: 'BS-L2-01', correct: true },
    ]);
    const data = await store.loadLearnerData(A);
    expect(data.lessons).toHaveLength(1);
    expect(data.attempts).toHaveLength(2);
    expect(data.runs).toHaveLength(1);
    expect((await store.listCustomQuestions(A))[0]).toMatchObject({ array: [1, 9], target: 9 });
  });

  it('never returns one session’s data to another', async () => {
    expect(await store.getProfile(B)).toBeNull();
    expect(await store.practiceSummary(B, 'medium')).toEqual([]);
    expect(await store.listCustomQuestions(B)).toEqual([]);
  });

  it('deletes a session and everything it owns', async () => {
    await store.deleteLearnerData(A);
    expect(await store.loadLearnerData(A)).toMatchObject({ lessons: [], attempts: [], runs: [] });
  });
});

describe('postgres schema constraints', () => {
  it('migrations are idempotent', async () => {
    const { adapter } = await postgres();
    expect(await runMigrations(adapter, { logger: {} })).toEqual([]);
  });

  it('rejects invalid difficulty, time and label values', async () => {
    const { store } = await postgres();
    await expect(store.setDifficulty(A, 'expert')).rejects.toThrow();
    await expect(store.recordAttempt(A, { difficulty: 'easy', questionId: 'x', topic: 't', correct: true, timeMs: -5 })).rejects.toThrow();
    await expect(store.recordTutorRun(A, { runId: RUN, problemId: 'official', label: 'Genius', outcome: 'correct', hintsUsed: 0, turnsUsed: 1 })).rejects.toThrow();
  });

  it('treats injected SQL as plain data', async () => {
    const { store } = await postgres();
    const evil = "Find 2 in [1,2]'); DROP TABLE practice_attempts; --";
    await store.saveCustomQuestion(A, { question: evil, array: [1, 2], target: 2 });
    expect((await store.listCustomQuestions(A))[0].question).toBe(evil);
    await store.recordAttempt(A, { difficulty: 'easy', questionId: 'BS-L1-01', topic: 'precondition', correct: true, timeMs: 1 });
    expect(await store.practiceSummary(A, 'easy')).toHaveLength(1);
  });
});
