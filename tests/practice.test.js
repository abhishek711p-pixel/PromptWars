import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { newQueue, submit, advance, currentId, REPEAT_GAP } from '../public/js/practiceQueue.js';
import { checkAnswer, inputFields, questionsFor, sanitiseResponse, getQuestion } from '../src/content/practiceBank.js';
import { binarySearch, traceBinarySearch } from '../src/concept/binarySearch.js';

const bank = JSON.parse(readFileSync(new URL('../src/content/questions.json', import.meta.url)));
const byId = (id) => getQuestion(id);

describe('question bank', () => {
  it('holds 50 questions split Easy 12, Medium 13, Hard 25', () => {
    expect(bank.questions).toHaveLength(50);
    expect(['easy', 'medium', 'hard'].map((d) => questionsFor(d).length)).toEqual([12, 13, 25]);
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

describe('server-side answer checking', () => {
  it('checks MCQ, numeric and multi-field answers', () => {
    expect(checkAnswer(byId('BS-L1-01'), 'B')).toBe(true);
    expect(checkAnswer(byId('BS-L1-01'), 'A')).toBe(false);
    expect(checkAnswer(byId('BS-L1-02'), { value: '2' })).toBe(true);
    expect(checkAnswer(byId('BS-L1-07'), { low: '0', high: '6' })).toBe(true);
    expect(checkAnswer(byId('BS-L2-08'), { foundAtIndex: '5', checks: '2', midSequence: '3, 5' })).toBe(true);
    expect(checkAnswer(byId('BS-L3-06'), { returnedIndex: '3', firstOccurrenceIndex: '1', isFirstOccurrence: 'false' })).toBe(true);
  });

  it('treats partial and empty answers as wrong', () => {
    expect(checkAnswer(byId('BS-L1-07'), { low: '0', high: '' })).toBe(false);
    expect(checkAnswer(byId('BS-L2-08'), { foundAtIndex: '5', checks: '2', midSequence: '3' })).toBe(false);
    expect(checkAnswer(byId('BS-L1-02'), { value: '' })).toBe(false);
  });

  it('rejects malformed responses before checking', () => {
    expect(sanitiseResponse(byId('BS-L1-01'), 'Z')).toBeNull();
    expect(sanitiseResponse(byId('BS-L1-07'), [1, 2])).toBeNull();
    expect(sanitiseResponse(byId('BS-L1-07'), { low: { nested: 1 } })).toBeNull();
    expect(sanitiseResponse(byId('BS-L1-07'), { low: 0, high: 6, extra: 'ignored' })).toEqual({ low: '0', high: '6' });
  });

  it('derives labelled input fields from the answer shape', () => {
    expect(inputFields(byId('BS-L2-08')).map((f) => f.kind)).toEqual(['number', 'number', 'list']);
    expect(inputFields(byId('BS-L2-08'))[0].label).toBe('Index where it is found');
  });
});

describe('practice queue', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];

  it('starts with unsolved questions and offers a full review once all are solved', () => {
    expect(newQueue(ids, new Set(['a', 'c'])).queue).toEqual(['b', 'd', 'e', 'f']);
    expect(newQueue(ids, new Set(ids))).toMatchObject({ queue: ids, review: true });
  });

  it('brings a wrong question back after two others', () => {
    let s = newQueue(ids);
    s = submit(s, 'a', false);
    expect(s.queue[1 + REPEAT_GAP]).toBe('a');
    for (let i = 0; i <= REPEAT_GAP; i += 1) s = advance(s);
    expect(currentId(s)).toBe('a');
    expect(submit(s, 'a', true)).toBe(s);
  });
});
