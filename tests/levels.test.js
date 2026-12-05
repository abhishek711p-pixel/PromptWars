import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { PROBLEMS, getProblem, publicProblem } from '../src/concept/problems.js';
import { verifyTrace } from '../src/concept/traceVerifier.js';
import { leaksAnswer } from '../src/ai/guards.js';
import { assessorSystem } from '../src/ai/prompts.js';
import { redirectMessage } from '../src/ai/redirects.js';

const quiet = { warn() {}, error() {} };
const app = () => createApp({ provider: null, secret: 'levels-test-secret-long', logger: quiet, rateLimitMax: 1000 });

describe('practice levels from the Concept Card', () => {
  it('keeps the official problem as the default', () => {
    expect(getProblem().id).toBe('official');
    expect(getProblem('nope').id).toBe('official');
  });

  it('uses only arrays and targets listed on the Concept Card', () => {
    expect(PROBLEMS.easy).toMatchObject({ array: [8], target: 8 });
    expect(PROBLEMS.medium).toMatchObject({ array: [2, 5, 9, 14, 18, 21, 27], target: 27 });
    expect(PROBLEMS.hard).toMatchObject({ array: [1, 4, 7, 10, 13], target: 6 });
    expect(PROBLEMS.hard.trace.index).toBe(-1);
  });

  it('never sends the trace (the answer) to the browser', () => {
    expect(publicProblem(PROBLEMS.hard)).not.toHaveProperty('trace');
  });
});

describe('verifier on each level', () => {
  it.each([
    ['easy', 'low = 0, high = 0. mid = 0, array[0] = 8, found at index 0. 1 middle element inspected.'],
    ['medium', 'low = 0, high = 6. mid = 3 (14), so low = 4. mid = 5 (21), so low = 6. mid = 6 (27), found at index 6. 3 middle elements inspected.'],
    ['hard', 'low = 0, high = 4. mid = 2 (7), 6 is smaller so high = 1. mid = 0 (1), so low = 1. mid = 1 (4), so low = 2. Now low > high, so 6 is not present, return -1. 3 middle elements inspected.'],
  ])('accepts a correct %s trace', (id, text) => {
    const v = verifyTrace(text, PROBLEMS[id]);
    expect(v.contradictions).toEqual([]);
    expect(v.allMet).toBe(true);
  });

  it('flags a claim that an absent target was found', () => {
    const v = verifyTrace('mid = 2, then it is found at index 1', PROBLEMS.hard);
    expect(v.suspectedMisconception).toBe('wrong_final_index');
  });
});

describe('guards and prompts follow the selected level', () => {
  it('blocks hints that reveal an absent target', () => {
    expect(leaksAnswer('So 6 is not present and you return -1.', PROBLEMS.hard)).toBe(true);
    expect(leaksAnswer('What is mid = floor((0 + 4) / 2), and how does it compare with 6?', PROBLEMS.hard)).toBe(false);
  });

  it('grounds the assessor in the selected problem', () => {
    const prompt = assessorSystem(PROBLEMS.medium);
    expect(prompt).toContain('[2, 5, 9, 14, 18, 21, 27]');
    expect(prompt).toContain('found at index 6');
  });

  it('redirects mention the selected target', () => {
    expect(redirectMessage('off_topic', PROBLEMS.hard)).toContain('6');
  });
});

describe('API with levels', () => {
  it('lists the levels and starts a run on the chosen one', async () => {
    const info = await request(app()).get('/api/problem').expect(200);
    expect(info.body.problems.map((p) => p.id)).toEqual(['official', 'easy', 'medium', 'hard']);
    expect(info.body.defaultProblemId).toBe('official');

    const a = app();
    const run = await request(a).post('/api/runs').send({ problemId: 'hard' }).expect(201);
    expect(run.body.state.problemId).toBe('hard');
    const res = await request(a).post('/api/runs/solution').send({ token: run.body.token });
    expect(res.body.solution).toMatchObject({ array: [1, 4, 7, 10, 13], target: 6, index: -1, inspected: 3 });
  });

  it('falls back to the official problem for an unknown level', async () => {
    const run = await request(app()).post('/api/runs').send({ problemId: 'expert' }).expect(201);
    expect(run.body.state.problemId).toBe('official');
  });
});
