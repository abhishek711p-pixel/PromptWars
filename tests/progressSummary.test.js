import { describe, it, expect } from 'vitest';
import { buildProgress } from '../src/progress/progressSummary.js';
import { practiceFeedback } from '../src/progress/feedback.js';

const now = new Date('2026-12-05T10:00:00Z');
const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000).toISOString();

describe('progress summary', () => {
  it('buckets activity by the learner’s local day', () => {
    // 20:00 UTC on 4 Dec is 01:30 on 5 Dec in India (UTC+5:30, offset -330).
    const attempts = [{ difficulty: 'easy', questionId: 'BS-L1-01', topic: 'precondition', correct: true, timeMs: 1, at: '2026-12-04T20:00:00Z' }];
    const india = buildProgress({ attempts }, { now, tzOffsetMinutes: -330 });
    const utc = buildProgress({ attempts }, { now, tzOffsetMinutes: 0 });
    expect(india.activity.at(-1)).toMatchObject({ date: '2026-12-05', correct: 1 });
    expect(utc.activity.at(-2)).toMatchObject({ date: '2026-12-04', correct: 1 });
  });

  it('only gives a skill insight with at least three answers of evidence', () => {
    const two = [1, 2].map((i) => ({ difficulty: 'easy', questionId: `BS-L1-0${i}`, topic: 'mid_formula', correct: false, timeMs: 1, at: hoursAgo(i) }));
    expect(buildProgress({ attempts: two }, { now }).insights).toEqual([]);
    const three = [...two, { ...two[0], questionId: 'BS-L1-03', at: hoursAgo(3) }];
    expect(buildProgress({ attempts: three }, { now }).insights[0].text).toMatch(/middle index/);
  });

  it('counts mastery per difficulty and overall completion', () => {
    const p = buildProgress(
      {
        lessons: [{ difficulty: 'hard', stageId: 'absent', at: hoursAgo(1) }],
        attempts: [{ difficulty: 'hard', questionId: 'BS-L3-01', topic: 'full_trace', correct: true, timeMs: 1, at: hoursAgo(1) }],
      },
      { now },
    );
    expect(p.byDifficulty.hard).toMatchObject({ lessonDone: 1, mastered: 1, questionTotal: 25 });
    expect(p.overall.completion).toBe(Math.round((2 / (13 + 50)) * 100));
    expect(p.stagesCompleted[0].title).toBe('A target that is not there');
  });
});

describe('practice feedback', () => {
  const q = { id: 'Q1', topic: 'pointer_update' };
  it('names the skill for right and wrong answers', () => {
    expect(practiceFeedback(q, true).lines).toEqual(['Your answer is correct.', 'You understood how low and high are updated.']);
    expect(practiceFeedback(q, false).lines[1]).toMatch(/Review how low and high are updated/);
  });
  it('mentions a streak only when there is one', () => {
    const earlier = [{ questionId: 'a', correct: true }, { questionId: 'b', correct: true }];
    expect(practiceFeedback(q, true, earlier).lines).toContain('That is 3 correct answers in a row.');
    expect(practiceFeedback(q, false, earlier).lines.join(' ')).not.toMatch(/in a row/);
  });
});
