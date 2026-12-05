import { ACTIONS, INTENTS, LABELS, VERDICTS } from '../engine/constants.js';
import { EXTENSION_CASES, HINT_GUIDANCE } from '../concept/conceptCard.js';

/**
 * Rule-based fallback, used ONLY when the AI provider is unavailable or a
 * request fails. Every response produced here is labelled in the UI as
 * offline mode. It never replaces the AI tutor when the provider works.
 */

export const FALLBACK_NOTICE =
  'Offline tutor mode: the AI tutor is temporarily unavailable, so this response is pre-written. Your progress still counts.';

const numbersIn = (text) => new Set((String(text).match(/-?\d+/g) || []).map(Number));

const ON_TOPIC_WORDS = /\b(low|high|mid|middle|binary|search|array|index|target|half|halves|sorted|iteration|compare|31|elements?|checks?|checked|one by one|step|steps|position|found)\b/i;
const HELP_WORDS = /\b(help|hint|stuck|confused|don'?t know|not sure|how do i|where do i start)\b/i;

/** Very conservative grading by required values. Never marks a vague answer correct. */
export function assessWithRules(learnerText) {
  const base = { checkpoints: {}, misconceptionCode: 'none', misconception: '', missing: [], evidence: '', needsClarification: false, model: 'rules' };
  if (HELP_WORDS.test(learnerText) && !/\d/.test(learnerText)) {
    return { ...base, intent: INTENTS.HELP_REQUEST, verdict: VERDICTS.NOT_APPLICABLE };
  }
  if (!ON_TOPIC_WORDS.test(learnerText) && !/\d/.test(learnerText)) {
    return { ...base, intent: INTENTS.OFF_TOPIC, verdict: VERDICTS.NOT_APPLICABLE };
  }

  const nums = numbersIn(learnerText);
  const has = (...values) => values.every((v) => nums.has(v));
  const linear = /\bone by one\b|\beach element\b|\bsequential(ly)?\b|\blinear\b/i.test(learnerText);

  const checkpoints = {
    initialBounds: has(0, 8),
    midSequence: has(4, 6, 5, 23, 38, 31),
    boundUpdates: has(5) && /\blow\b/i.test(learnerText) && /\bhigh\b/i.test(learnerText),
    finalIndex: has(5),
    inspectedCount: has(3),
  };
  const passed = Object.values(checkpoints).filter(Boolean).length;
  const verdict = !linear && passed === 5 ? VERDICTS.CORRECT : passed >= 2 && !linear ? VERDICTS.PARTIAL : VERDICTS.INCORRECT;

  return {
    intent: INTENTS.ATTEMPT,
    verdict,
    checkpoints,
    misconceptionCode: linear ? 'linear_scan' : verdict === VERDICTS.CORRECT ? 'none' : 'missing_iterations',
    misconception: linear
      ? 'The answer checks elements one by one instead of halving the search range.'
      : verdict === VERDICTS.CORRECT
        ? ''
        : 'Some steps of the trace are missing or incorrect.',
    missing: Object.entries(checkpoints).filter(([, ok]) => !ok).map(([k]) => k),
    evidence: '',
    needsClarification: false,
    model: 'rules',
  };
}

const NEXT_STEPS = {
  linear_scan: 'Re-read the Concept Card note on why Binary Search halves the range, then trace only the middle elements of the practice array.',
  default: 'Trace the practice array again on paper, writing low, high and mid for every iteration before each comparison.',
};

export function composeWithRules({ action, hintLevel, label, assessment }) {
  const extension = EXTENSION_CASES[0];
  switch (action) {
    case ACTIONS.HINT:
      return {
        message:
          hintLevel === 1
            ? 'Start with the whole array: low is the first index and high is the last. What is mid = floor((low + high) / 2), and how does the element at mid compare with 31?'
            : 'After your first comparison, one half of the array can be discarded. Update low or high, recalculate mid for the smaller range, and compare again. What does the new range look like?',
        summaryReason: '',
        nextStep: '',
        guidance: HINT_GUIDANCE[hintLevel],
      };
    case ACTIONS.CLARIFY:
      return { message: 'Could you write out your full reasoning for each step of the search?', summaryReason: '', nextStep: '' };
    case ACTIONS.ENCOURAGE:
      return { message: 'Please give it one more complete try, showing each step of your search.', summaryReason: '', nextStep: '' };
    case ACTIONS.SUMMARY:
      return {
        message: 'Well done. Your trace of the search is complete and correct.',
        summaryReason:
          label === LABELS.DEMONSTRATED
            ? 'You gave the complete, correct trace before receiving any hint.'
            : 'You reached the complete, correct trace after receiving hints.',
        nextStep: `Try the extension from the card: trace Binary Search on [${extension.array.join(', ')}] with target ${extension.target}, ${extension.note}.`,
      };
    case ACTIONS.REVEAL_SOLUTION:
    default:
      return {
        message:
          'Binary Search compares the target with the middle element and discards the half that cannot contain it. The table shows each iteration: 31 is greater than 23, so low moves to 5; 31 is smaller than 38, so high moves to 5; then the middle element is 31.',
        summaryReason: 'The worked solution was needed to complete this run.',
        nextStep: NEXT_STEPS[assessment?.misconceptionCode] ?? NEXT_STEPS.default,
      };
  }
}
