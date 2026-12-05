import { describe, it, expect, beforeAll } from 'vitest';
import { createMemoryStore } from '../src/store/memoryStore.js';

const A = '6f1c2a3b-1d2e-4f5a-8b6c-7d8e9f0a1b2c';
const B = '7a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d';
const RUN = '8b3c4d5e-6f7a-4b8c-ad9e-1f2a3b4c5d6e';

const backends = [['memory', async () => createMemoryStore()]];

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
