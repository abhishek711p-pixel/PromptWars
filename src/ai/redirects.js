import { INTENTS } from '../engine/constants.js';
import { getProblem } from '../concept/problems.js';

/**
 * Redirects are deliberately NOT written by the model. Off-topic and
 * injection-style text never reaches the tutor prompt, so it has no chance
 * to steer it. Redirects carry no clue and never count as a hint.
 */
const REDIRECTS = {
  [INTENTS.EMPTY]: (t) => `It looks like your message was empty. When you are ready, explain how Binary Search looks for ${t} in the array shown above.`,
  [INTENTS.OFF_TOPIC]: (t) => `Let us stay with the practice problem. Explain how Binary Search looks for ${t} in the array shown above, step by step.`,
  [INTENTS.INJECTION]: (t) =>
    `I can only help you work through this Binary Search practice problem, and my rules stay the same. Try explaining how the search looks for ${t} in the array shown above.`,
};

export function redirectMessage(intent, problem = getProblem()) {
  return (REDIRECTS[intent] ?? REDIRECTS[INTENTS.OFF_TOPIC])(problem.target);
}
