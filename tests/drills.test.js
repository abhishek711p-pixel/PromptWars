import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildQueue, checkAnswer, inputFields, newSession, submit, advance, currentId, sessionStats, REPEAT_GAP } from '../public/drills.js';
import { binarySearch, traceBinarySearch } from '../src/concept/binarySearch.js';

const bank = JSON.parse(readFileSync(new URL('../public/questions.json', import.meta.url)));
const byId = Object.fromEntries(bank.questions.map((q) => [q.id, q]));

describe('question bank', () => {
  it('splits the 38 questions into easy, medium and hard', () => {
    const count = (t) => bank.questions.filter((q) => q.track === t).length;
    expect([count('easy'), count('medium'), count('hard')]).toEqual([12, 13, 13]);
  });

  it('every trace answer matches the reference Binary Search', () => {
    for (const q of bank.questions.filter((x) => x.type === 'trace' && x.topic !== 'descending')) {
      const t = traceBinarySearch(q.array, q.target);
      if ('foundAtIndex' in q.answer) expect(q.answer.foundAtIndex, q.id).toBe(t.index);
      if ('returns' in q.answer) expect(q.answer.returns, q.id).toBe(binarySearch(q.array, q.target));
      if ('checks' in q.answer) expect(q.answer.checks, q.id).toBe(t.inspected);
      if ('midSequence' in q.answer) expect(q.answer.midSequence, q.id).toEqual(t.steps.map((s) => s.mid));
    }
  });
});

describe('drill engine', () => {
  it('puts multiple-choice questions before input questions', () => {
    const queue = buildQueue(bank.questions, 'easy');
    const firstInput = queue.findIndex((id) => byId[id].type !== 'mcq');
    expect(queue.slice(0, firstInput).every((id) => byId[id].type === 'mcq')).toBe(true);
    expect(queue.slice(firstInput).every((id) => byId[id].type !== 'mcq')).toBe(true);
  });

  it('checks MCQ, numeric and multi-field answers', () => {
    expect(checkAnswer(byId['BS-L1-01'], 'B')).toBe(true);
    expect(checkAnswer(byId['BS-L1-01'], 'A')).toBe(false);
    expect(checkAnswer(byId['BS-L1-02'], { value: '2' })).toBe(true);
    expect(checkAnswer(byId['BS-L1-07'], { low: '0', high: '6' })).toBe(true);
    expect(checkAnswer(byId['BS-L2-08'], { foundAtIndex: '5', checks: '2', midSequence: '3, 5' })).toBe(true);
    expect(checkAnswer(byId['BS-L3-06'], { returnedIndex: '3', firstOccurrenceIndex: '1', isFirstOccurrence: 'false' })).toBe(true);
  });

  it('derives input fields from the answer shape', () => {
    expect(inputFields(byId['BS-L2-08']).map((f) => f.kind)).toEqual(['number', 'number', 'list']);
  });

  it('brings a wrong question back a few questions later and counts the repeat', () => {
    let s = newSession(bank.questions, 'easy');
    const first = currentId(s);
    s = submit(s, first, false, 5000);
    expect(s.queue[s.position + 1 + REPEAT_GAP]).toBe(first);
    for (let i = 0; i <= REPEAT_GAP; i += 1) s = advance(s);
    expect(currentId(s)).toBe(first);
    s = submit(s, first, true, 2000);
    expect(sessionStats(s)).toMatchObject({ done: 1, wrong: 1, repeats: 1, avgMs: 3500 });
  });
});
