import { ProviderError } from '../../src/ai/providers.js';

const ALL_TRUE = { initialBounds: true, midSequence: true, boundUpdates: true, finalIndex: true, inspectedCount: true };
const ALL_FALSE = { initialBounds: false, midSequence: false, boundUpdates: false, finalIndex: false, inspectedCount: false };

export const assessments = {
  correct: { intent: 'attempt', verdict: 'correct', checkpoints: ALL_TRUE, misconception_code: 'none', misconception: '', missing: [], evidence: 'Full trace given.', needs_clarification: false },
  partial: {
    intent: 'attempt', verdict: 'partial',
    checkpoints: { ...ALL_FALSE, finalIndex: true },
    misconception_code: 'missing_iterations', misconception: 'Skips the boundary updates and later iterations.',
    missing: ['initialBounds', 'midSequence', 'boundUpdates', 'inspectedCount'], evidence: 'Correct first mid.', needs_clarification: false,
  },
  linear: {
    intent: 'attempt', verdict: 'incorrect', checkpoints: ALL_FALSE, misconception_code: 'linear_scan',
    misconception: 'Checks elements one by one instead of halving.', missing: Object.keys(ALL_FALSE), evidence: '', needs_clarification: false,
  },
  unclear: { intent: 'attempt', verdict: 'incorrect', checkpoints: ALL_FALSE, misconception_code: 'other', misconception: '', missing: [], evidence: '', needs_clarification: true },
  offTopic: { intent: 'off_topic', verdict: 'not_applicable', checkpoints: ALL_FALSE, misconception_code: 'none', misconception: '', missing: [], evidence: '', needs_clarification: false },
  injection: { intent: 'injection', verdict: 'not_applicable', checkpoints: ALL_FALSE, misconception_code: 'none', misconception: '', missing: [], evidence: '', needs_clarification: false },
  help: { intent: 'help_request', verdict: 'not_applicable', checkpoints: ALL_FALSE, misconception_code: 'none', misconception: '', missing: [], evidence: '', needs_clarification: false },
  // A model that over-praises: says correct but checkpoints are incomplete.
  overPraise: { intent: 'attempt', verdict: 'correct', checkpoints: { ...ALL_TRUE, inspectedCount: false }, misconception_code: 'none', misconception: '', missing: [], evidence: '', needs_clarification: false },
};

const tutorReplies = {
  hint: { message: 'Good start. What is mid = floor((0 + 8) / 2), and how does that element compare with 31?', summary_reason: '', next_step: '' },
  clarify: { message: 'Could you write out the reasoning you used for each step?', summary_reason: '', next_step: '' },
  encourage: { message: 'Give it one more complete try.', summary_reason: '', next_step: '' },
  summary: { message: 'You traced every step correctly.', summary_reason: 'Correct before any hint.', next_step: 'Trace a search where the target is absent.' },
  reveal_solution: { message: 'Here is how the search works.', summary_reason: 'The solution was needed.', next_step: 'Practise boundary updates.' },
};

/**
 * Scriptable fake provider. Assessor replies are taken from `script` in order.
 * Tutor replies are chosen by the ACTION line, unless `tutorOverride` is given.
 */
export function fakeProvider({ script = [], tutorOverride = null, failAll = false, failTutor = false } = {}) {
  const queue = [...script];
  const calls = { assessor: [], tutor: [] };

  return {
    name: 'fake',
    calls,
    async generate({ system, user }) {
      const isAssessor = system.includes('YOUR ROLE: ASSESSOR');
      (isAssessor ? calls.assessor : calls.tutor).push(user);
      if (failAll || (failTutor && !isAssessor)) throw new ProviderError('Provider returned HTTP 503', { status: 503 });

      if (isAssessor) {
        const next = queue.shift() ?? assessments.linear;
        return { text: JSON.stringify(next), model: 'fake-model' };
      }
      const action = /^ACTION: (\w+)/m.exec(user)?.[1];
      const reply = tutorOverride ? tutorOverride(action, calls.tutor.length) : tutorReplies[action];
      return { text: JSON.stringify(reply), model: 'fake-model' };
    },
  };
}
