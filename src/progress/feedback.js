import { SKILLS, skillOf } from './skills.js';

/**
 * Feedback after a practice answer. Every line is derived from recorded
 * results (this answer plus earlier answers at the same difficulty), never
 * from random encouragement.
 *
 * @param {{ topic: string, id: string }} question
 * @param {boolean} correct
 * @param {Array<{ questionId: string, correct: boolean }>} earlier  oldest first, excluding this answer
 */
export function practiceFeedback(question, correct, earlier = []) {
  const skill = SKILLS[skillOf(question.topic)];
  const lines = [correct ? 'Your answer is correct.' : 'Not quite.', correct ? skill.good : skill.review];

  const all = [...earlier, { questionId: question.id, correct }];
  if (correct && earlier.some((a) => a.questionId === question.id && !a.correct)) {
    lines.push('You fixed a question you missed earlier.');
  }

  let streak = 0;
  for (let i = all.length - 1; i >= 0 && all[i].correct; i -= 1) streak += 1;
  if (streak >= 3) lines.push(`That is ${streak} correct answers in a row.`);

  if (all.length >= 6) {
    const recent = all.slice(-3).filter((a) => a.correct).length;
    const before = all.slice(-6, -3).filter((a) => a.correct).length;
    if (recent > before) lines.push(`You are improving: ${recent} of your last 3 answers were correct, up from ${before} of the 3 before.`);
  }

  return { lines, skill: skillOf(question.topic) };
}
