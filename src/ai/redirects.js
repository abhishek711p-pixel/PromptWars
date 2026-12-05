import { INTENTS } from '../engine/constants.js';

/**
 * Redirects are deliberately NOT written by the model. Off-topic and
 * injection-style text never reaches the tutor prompt, so it has no chance
 * to steer it. Redirects carry no clue and never count as a hint.
 */
const REDIRECTS = {
  [INTENTS.EMPTY]:
    'It looks like your message was empty. When you are ready, explain how Binary Search finds 31 in the array shown above.',
  [INTENTS.OFF_TOPIC]:
    'Let us stay with the practice problem. Explain how Binary Search finds 31 in the array shown above, step by step.',
  [INTENTS.INJECTION]:
    'I can only help you work through this Binary Search practice problem, and my rules stay the same. Try explaining how the search finds 31 in the array shown above.',
};

export function redirectMessage(intent) {
  return REDIRECTS[intent] ?? REDIRECTS[INTENTS.OFF_TOPIC];
}
