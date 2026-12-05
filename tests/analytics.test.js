import { describe, it, expect } from 'vitest';
import {
  emptyStats,
  recordRun,
  summarise,
  nextSuggestion,
  compareWithPrevious,
  wrongAttempts,
  formatMs,
} from '../public/analytics.js';

const run = (problemId, label, ms, extra = {}) => ({ problemId, label, ms, hints: 0, turnsUsed: 1, usedShowSolution: false, ...extra });

describe('learner analytics', () => {
  it('counts wrong attempts per run', () => {
    expect(wrongAttempts({ turnsUsed: 1, label: 'Demonstrated Understanding' })).toBe(0);
    expect(wrongAttempts({ turnsUsed: 2, label: 'Developing' })).toBe(1);
    expect(wrongAttempts({ turnsUsed: 3, label: 'Getting Started', usedShowSolution: false })).toBe(3);
    expect(wrongAttempts({ turnsUsed: 2, label: 'Getting Started', usedShowSolution: true })).toBe(1);
  });

  it('summarises totals, accuracy, repeats and average time', () => {
    let s = emptyStats();
    s = recordRun(s, run('easy', 'Demonstrated Understanding', 20000));
    s = recordRun(s, run('official', 'Getting Started', 90000, { turnsUsed: 3, hints: 2 }));
    s = recordRun(s, run('official', 'Developing', 40000, { turnsUsed: 2, hints: 1 }));
    const sum = summarise(s);
    expect(sum).toMatchObject({ total: 3, solved: 2, wrong: 4, hints: 3, repeats: 1, accuracy: 67, avgMs: 50000 });
    expect(sum.byLevel.official).toMatchObject({ attempts: 2, solved: 1, bestMs: 40000 });
  });

  it('starts new learners on the easy level', () => {
    expect(nextSuggestion(emptyStats()).problemId).toBe('easy');
  });

  it('brings back a level the learner struggled with after one other run', () => {
    let s = emptyStats();
    s = recordRun(s, run('official', 'Getting Started', 60000, { turnsUsed: 3 }));
    expect(nextSuggestion(s).isRepeat).toBeUndefined();
    s = recordRun(s, run('easy', 'Demonstrated Understanding', 10000));
    expect(nextSuggestion(s)).toMatchObject({ problemId: 'official', isRepeat: true });
  });

  it('brings back a level that took far longer than average', () => {
    let s = emptyStats();
    s = recordRun(s, run('easy', 'Demonstrated Understanding', 10000));
    s = recordRun(s, run('medium', 'Developing', 120000, { turnsUsed: 2 }));
    s = recordRun(s, run('official', 'Demonstrated Understanding', 15000));
    expect(nextSuggestion(s)).toMatchObject({ problemId: 'medium', isRepeat: true });
  });

  it('moves on once the weak level has been retried', () => {
    let s = emptyStats();
    s = recordRun(s, run('official', 'Getting Started', 60000, { turnsUsed: 3 }));
    s = recordRun(s, run('easy', 'Demonstrated Understanding', 10000));
    s = recordRun(s, run('official', 'Developing', 30000, { turnsUsed: 2 }));
    expect(nextSuggestion(s).problemId).toBe('medium');
  });

  it('compares the time with the previous try on the same level', () => {
    let s = emptyStats();
    s = recordRun(s, run('hard', 'Getting Started', 70000));
    s = recordRun(s, run('hard', 'Developing', 30000));
    expect(compareWithPrevious(s)).toBe('40 s faster than your last try on this level.');
  });

  it('formats durations', () => {
    expect(formatMs(42000)).toBe('42 s');
    expect(formatMs(95000)).toBe('1 min 35 s');
  });
});
