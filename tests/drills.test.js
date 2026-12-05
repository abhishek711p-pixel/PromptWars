import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildQueue, checkAnswer, inputFields, newSession, submit, advance, currentId, sessionStats, REPEAT_GAP } from '../public/drills.js';
import { binarySearch, traceBinarySearch } from '../src/concept/binarySearch.js';

const bank = JSON.parse(readFileSync(new URL('../public/questions.json', import.meta.url)));
const byId = Object.fromEntries(bank.questions.map((q) => [q.id, q]));

describe('question bank', () => {
  it('holds the 50-question path across four levels', () => {
    const count = (l) => bank.questions.filter((q) => q.level === l).length;
    expect(bank.questions).toHaveLength(50);
    expect([count(1), count(2), count(3), count(4)]).toEqual([12, 13, 13, 12]);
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
  it('serves new questions in order, 1 to 50', () => {
    const queue = buildQueue(bank.questions, 'path');
    expect(queue.map((id) => byId[id].order)).toEqual([...Array(50)].map((_, i) => i + 1));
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

  it('brings a wrong question back after two others (wrong at #3 returns as #6) and counts the repeat', () => {
    let s = newSession(bank.questions, 'path');
    const first = currentId(s);
    s = submit(s, first, false, 5000);
    expect(s.queue[s.position + 1 + REPEAT_GAP]).toBe(first);
    for (let i = 0; i <= REPEAT_GAP; i += 1) s = advance(s);
    expect(currentId(s)).toBe(first);
    s = submit(s, first, true, 2000);
    expect(sessionStats(s)).toMatchObject({ done: 1, wrong: 1, repeats: 1, avgMs: 3500 });
  });
});
