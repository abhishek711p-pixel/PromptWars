import { ACTIONS, INTENTS, LABELS, VERDICTS } from '../engine/constants.js';
import { HINT_GUIDANCE } from '../concept/conceptCard.js';
import { describeStep } from '../concept/binarySearch.js';
import { extensionFor, getProblem } from '../concept/problems.js';
import { verifyTrace } from '../concept/traceVerifier.js';
import { PLAYBOOK } from '../concept/misconceptionPlaybook.js';

/**
 * Rule-based fallback, used ONLY when the AI provider is unavailable or a
 * request fails. Every response produced here is labelled in the UI as
 * offline mode. It never replaces the AI tutor when the provider works.
 */

export const FALLBACK_NOTICE =
  'Offline tutor mode: the AI tutor is temporarily unavailable, so this response is pre-written. Your progress still counts.';


const ON_TOPIC_WORDS = /\b(low|high|mid|middle|binary|search|array|index|target|half|halves|sorted|iteration|compare|elements?|checks?|checked|one by one|step|steps|position|found)\b/i;
const HELP_WORDS = /\b(help|hint|stuck|confused|don'?t know|not sure|how do i|where do i start)\b/i;

/** Very conservative grading by required values. Never marks a vague answer correct. */
export function assessWithRules(learnerText, problem = getProblem()) {
  const base = { checkpoints: {}, misconceptionCode: 'none', misconception: '', missing: [], evidence: '', needsClarification: false, model: 'rules' };
  if (HELP_WORDS.test(learnerText) && !/\d/.test(learnerText)) {
    return { ...base, intent: INTENTS.HELP_REQUEST, verdict: VERDICTS.NOT_APPLICABLE };
  }
  if (!ON_TOPIC_WORDS.test(learnerText) && !/\d/.test(learnerText)) {
    return { ...base, intent: INTENTS.OFF_TOPIC, verdict: VERDICTS.NOT_APPLICABLE };
  }

  const v = verifyTrace(learnerText, problem);
  const verdict = v.allMet ? VERDICTS.CORRECT : v.metCount >= 1 && v.suspectedMisconception !== 'linear_scan' ? VERDICTS.PARTIAL : VERDICTS.INCORRECT;
  return {
    ...base,
    intent: INTENTS.ATTEMPT,
    verdict,
    checkpoints: v.checkpoints,
    misconceptionCode: verdict === VERDICTS.CORRECT ? 'none' : v.suspectedMisconception === 'none' ? 'other' : v.suspectedMisconception,
    misconception: v.contradictions[0] ? `The answer ${v.contradictions[0]}.` : verdict === VERDICTS.CORRECT ? '' : 'Some steps of the trace are missing.',
    missing: Object.entries(v.checkpoints).filter(([, ok]) => !ok).map(([k]) => k),
    verifiedFacts: v.facts,
  };
}

const NEXT_STEPS = {
  linear_scan: 'Re-read the Concept Card note on why Binary Search halves the range, then trace only the middle elements of the practice array.',
  default: 'Trace the practice array again on paper, writing low, high and mid for every iteration before each comparison.',
};

export function composeWithRules({ action, hintLevel, label, assessment, problem = getProblem() }) {
  const extension = extensionFor(problem.id);
  const { target, trace } = problem;
  switch (action) {
    case ACTIONS.HINT:
      return {
        message:
          hintLevel === 1
            ? `Start with the whole array: low is the first index and high is the last. What is mid = floor((low + high) / 2), and how does the element at mid compare with ${target}?`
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
        nextStep: `Try the next level from the card: trace Binary Search on [${extension.array.join(', ')}] with target ${extension.target} (${extension.level.toLowerCase()}).`,
      };
    case ACTIONS.REVEAL_SOLUTION:
    default:
      return {
        message: `Binary Search compares the target with the middle element and discards the half that cannot contain it. ${trace.steps
          .map((step) => describeStep(step, target))
          .join(' ')} ${trace.found ? `So ${target} is at index ${trace.index}.` : `Now low is greater than high, so ${target} is not in the array.`}`,
        summaryReason: 'The worked solution was needed to complete this run.',
        nextStep: PLAYBOOK[assessment?.misconceptionCode]?.nextStep ?? NEXT_STEPS.default,
      };
  }
}
