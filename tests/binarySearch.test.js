import { describe, it, expect } from 'vitest';
import { binarySearch, traceBinarySearch, describeStep } from '../src/concept/binarySearch.js';
import { PRACTICE_PROBLEM } from '../src/concept/conceptCard.js';

describe('traceBinarySearch on the practice problem', () => {
  const trace = traceBinarySearch(PRACTICE_PROBLEM.array, PRACTICE_PROBLEM.target);

  it('matches the reference answer from the Concept Card', () => {
    expect(trace.steps.map((s) => s.mid)).toEqual([4, 6, 5]);
    expect(trace.steps.map((s) => s.value)).toEqual([23, 38, 31]);
    expect(trace.index).toBe(5);
    expect(trace.inspected).toBe(3);
    expect(trace.found).toBe(true);
  });

  it('records the boundary updates', () => {
    expect(trace.steps[0]).toMatchObject({ low: 0, high: 8, decision: 'go-right', nextLow: 5 });
    expect(trace.steps[1]).toMatchObject({ low: 5, high: 8, decision: 'go-left', nextHigh: 5 });
    expect(trace.steps[2]).toMatchObject({ low: 5, high: 5, decision: 'found' });
  });

  it('describes steps in plain language', () => {
    expect(describeStep(trace.steps[0], 31)).toContain('low = 4 + 1 = 5');
    expect(describeStep(trace.steps[1], 31)).toContain('high = 6 - 1 = 5');
    expect(describeStep(trace.steps[2], 31)).toContain('equals the target');
  });
});

describe('binarySearch on the Concept Card test cases', () => {
  it.each([
    [[3, 8, 12, 17, 23, 31, 38, 42, 56], 31, 5],
    [[2, 5, 9, 14, 18, 21, 27], 2, 0],
    [[2, 5, 9, 14, 18, 21, 27], 27, 6],
    [[1, 4, 7, 10, 13], 6, -1],
    [[], 9, -1],
    [[8], 8, 0],
  ])('binarySearch(%j, %i) returns %i', (array, target, expected) => {
    expect(binarySearch(array, target)).toBe(expected);
  });

  it('rejects non-array input', () => {
    expect(() => traceBinarySearch('nope', 1)).toThrow(TypeError);
  });
});
