import { describe, it, expect } from 'vitest';
import { verifyTrace } from '../src/concept/traceVerifier.js';
import { reconcileAssessment } from '../src/engine/reconcile.js';
import { PLAYBOOK, strategyFor } from '../src/concept/misconceptionPlaybook.js';
import { MISCONCEPTION_CODES, buildTutorUser } from '../src/ai/prompts.js';

const correctFormats = {
  'the card sample':
    'low = 0, high = 8. Iteration 1: mid = 4, array[4] = 23, 31 is greater, so low = 5. Iteration 2: mid = 6, array[6] = 38, 31 is smaller, so high = 5. Iteration 3: mid = 5, array[5] = 31, found at index 5. Three middle elements inspected.',
  'short notation': 'low=0 high=8; mid=4 (23) -> low=5; mid=6 (38) -> high=5; mid=5 (31) found at index 5. 3 mids inspected.',
  'number words':
    'Low starts at zero and high at eight. Mid is four, value twenty three, so low becomes five. Mid is six, value thirty eight, so high becomes five. Mid is five, value thirty one. Found at index five after three comparisons.',
  Hinglish:
    'low 0 aur high 8. mid = 4 jiska value 23, toh low = 5. phir mid = 6 value 38, toh high = 5. phir mid = 5 value 31 mil gaya index 5 pe. total 3 middle elements check kiye.',
  'formulas written out':
    'low = 0, high = 8. mid = (0+8)/2 = 4, a[4]=23 < 31 so low = mid + 1 = 5. mid = (5+8)/2 = 6, a[6] = 38 > 31 so high = mid - 1 = 5. mid = 5, a[5] = 31. Found at index 5, 3 middle elements inspected.',
};

describe('trace verifier', () => {
  it.each(Object.entries(correctFormats))('accepts a correct trace written as %s', (_name, text) => {
    const v = verifyTrace(text);
    expect(v.allMet).toBe(true);
    expect(v.contradictions).toEqual([]);
  });

  it('flags the card partial sample as incomplete', () => {
    const v = verifyTrace('The first mid is 4 and the value is 23. Since 31 is bigger I go right. It ends at index 5.');
    expect(v.allMet).toBe(false);
    expect(v.checkpoints.boundUpdates).toBe(false);
    expect(v.suspectedMisconception).toBe('missing_iterations');
  });

  it('detects a linear scan', () => {
    const v = verifyTrace('Binary Search checks 3, 8, 12, 17, 23 and 31 one by one, so 6 elements are inspected.');
    expect(v.suspectedMisconception).toBe('linear_scan');
    expect(v.allMet).toBe(false);
  });

  it('detects a wrong final index and a wrong first mid', () => {
    expect(verifyTrace('I think it is index 6.').suspectedMisconception).toBe('wrong_final_index');
    expect(verifyTrace('low = 0, high = 8, mid = 3').contradictions[0]).toMatch(/first mid/);
  });

  it('gives nothing for a bare number', () => {
    expect(verifyTrace('the answer is 5').metCount).toBeLessThan(3);
  });
});

describe('reconcileAssessment', () => {
  const ai = (verdict, extra = {}) => ({ intent: 'attempt', verdict, misconceptionCode: 'none', missing: [], ...extra });

  it('blocks a model "correct" that the verifier contradicts', () => {
    const out = reconcileAssessment(ai('correct'), verifyTrace('It checks each element one by one, found at index 5.'));
    expect(out.verdict).toBe('partial');
    expect(out.misconceptionCode).toBe('linear_scan');
  });

  it('upgrades a model "partial" when the verifier finds a complete, consistent trace', () => {
    expect(reconcileAssessment(ai('partial'), verifyTrace(correctFormats['short notation'])).verdict).toBe('correct');
  });

  it('accepts a model "correct" for a table the verifier only partly parses', () => {
    const table = 'Iteration | low | high | mid | arr[mid]\n1 | 0 | 8 | 4 | 23 -> low = 5\n2 | 5 | 8 | 6 | 38 -> high = 5\n3 | 5 | 5 | 5 | 31 found at index 5. 3 elements inspected';
    expect(reconcileAssessment(ai('correct'), verifyTrace(table)).verdict).toBe('correct');
  });

  it('leaves non-attempts untouched', () => {
    const offTopic = { intent: 'off_topic', verdict: 'not_applicable' };
    expect(reconcileAssessment(offTopic, verifyTrace('hello'))).toBe(offTopic);
  });
});

describe('misconception playbook', () => {
  it('has a strategy for every misconception code the assessor can return', () => {
    for (const code of MISCONCEPTION_CODES.filter((c) => c !== 'none')) {
      expect(PLAYBOOK[code], code).toBeDefined();
    }
  });

  it('Hint 2 strategies go further than Hint 1', () => {
    expect(strategyFor('linear_scan', 2).strategy).not.toBe(strategyFor('linear_scan', 1).strategy);
  });

  it('passes the strategy and verified facts to the tutor prompt', () => {
    const user = buildTutorUser({
      action: 'hint',
      hintLevel: 1,
      turnNumber: 1,
      learnerText: 'one by one',
      assessment: { verdict: 'incorrect', misconceptionCode: 'linear_scan', verifiedFacts: { correct: [], missing: ['x'], wrong: ['linear'] } },
      history: [],
    });
    expect(user).toContain('Checks elements one by one');
    expect(user).toContain('Verified facts');
  });

  it('tells the tutor how many hints were used so the summary reason matches the label', () => {
    const user = buildTutorUser({
      action: 'summary',
      hintLevel: null,
      turnNumber: 2,
      label: 'Developing',
      learnerText: 'x',
      assessment: { verdict: 'correct' },
      history: [{ role: 'tutor', turn: 1, action: 'hint', hintLevel: 1, text: 'h' }],
    });
    expect(user).toContain('Hints already given in this run: 1');
  });
});
