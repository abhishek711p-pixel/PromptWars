import { PRACTICE_PROBLEM } from './conceptCard.js';
import { traceBinarySearch } from './binarySearch.js';

/**
 * Deterministic checker for a learner's written trace.
 * The practice problem has exactly one correct trace, so arithmetic facts are
 * verified by code, not by the model. The model explains; code decides.
 */

const TRACE = traceBinarySearch(PRACTICE_PROBLEM.array, PRACTICE_PROBLEM.target);
const MIDS = TRACE.steps.map((s) => s.mid); // [4, 6, 5]
const MID_VALUES = TRACE.steps.map((s) => s.value); // [23, 38, 31]
const FINAL_INDEX = TRACE.index; // 5
const INSPECTED = TRACE.inspected; // 3
const NEW_LOW = TRACE.steps.find((s) => s.decision === 'go-right')?.nextLow; // 5
const NEW_HIGH = TRACE.steps.find((s) => s.decision === 'go-left')?.nextHigh; // 5
const LAST_INDEX = PRACTICE_PROBLEM.array.length - 1; // 8

const WORD_NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  'twenty three': 23, 'twenty-three': 23, 'thirty one': 31, 'thirty-one': 31, 'thirty eight': 38, 'thirty-eight': 38,
};

/** Lowercases, turns number words into digits and unifies symbols. */
export function normaliseTrace(text) {
  let t = String(text).toLowerCase();
  for (const [word, n] of Object.entries(WORD_NUMBERS).sort((a, b) => b[0].length - a[0].length)) {
    t = t.replace(new RegExp(`\\b${word}\\b`, 'g'), String(n));
  }
  return t.replace(/[→⇒]/g, ' to ').replace(/:=|==/g, '=');
}

// Optional words between a variable name and its value ("low = 0", "low becomes 5", "low 0").
const SET_WORDS = String.raw`(?:\s*(?:=|:|is|was|becomes|became|to|moves to|changes to|updated to|set to|now|starts at|at|equals|ka value|hai)\s*)*`;
// Optional formula before the final value ("mid = (0 + 8) / 2 = 4", "low = mid + 1 = 5").
const FORMULA = String.raw`(?:(?:floor|mid\s*[+-]|[\d\s()+\-*/])+=\s*)?`;

/** Every number assigned to a variable name, in order of appearance. */
function assignments(t, names) {
  // The lookbehind skips names used inside a formula, such as the "mid" in "low = mid + 1".
  const re = new RegExp(String.raw`(?<![=+\-*/(]\s*)\b(?:${names})\b${SET_WORDS}\s*${FORMULA}(-?\d+)`, 'g');
  return [...t.matchAll(re)].map((m) => Number(m[1]));
}

function containsInOrder(values, wanted) {
  let i = 0;
  for (const v of values) if (v === wanted[i]) i += 1;
  return i === wanted.length;
}

const numbersIn = (t) => (t.match(/-?\d+/g) || []).map(Number);

/**
 * @returns {{ checkpoints: Record<string, boolean>, metCount: number, allMet: boolean,
 *   contradictions: string[], facts: { correct: string[], missing: string[], wrong: string[] }, suspectedMisconception: string }}
 */
export function verifyTrace(learnerText) {
  const raw = String(learnerText).toLowerCase();
  const t = normaliseTrace(learnerText);
  const nums = numbersIn(t);
  const lows = assignments(t, 'low|l|lo|left');
  const highs = assignments(t, 'high|h|hi|right');
  const mids = assignments(t, 'mid|m|middle|mid index|middle index');

  const checkpoints = {
    initialBounds: lows[0] === 0 && highs[0] === LAST_INDEX,
    midSequence:
      (containsInOrder(mids, MIDS) || containsInOrder(nums, MIDS)) && MID_VALUES.every((v) => nums.includes(v)),
    boundUpdates: lows.includes(NEW_LOW) && highs.includes(NEW_HIGH),
    finalIndex: new RegExp(String.raw`(?:index|position|found at|at|\[)\s*(?:of\s*|is\s*|=\s*)?${FINAL_INDEX}\b`).test(t),
    inspectedCount: new RegExp(
      String.raw`\b${INSPECTED}\s*(?:middle\s*)?(?:elements?|mids?|middles?|comparisons?|iterations?|steps?|checks?|inspect)|(?:inspected|checked|examined|compared)\D{0,20}\b${INSPECTED}\b`,
    ).test(t),
  };

  const contradictions = [];
  const linear = /\bone by one\b|\b1 by 1\b|\beach element\b|\bevery element\b|\bsequential|\blinear\b|\bfrom the start\b/.test(raw);
  if (linear) contradictions.push('describes checking elements one by one instead of halving the range');
  const wrongFinal = t.match(/(?:found at|final index|at index|index is|ends at|answer is|it is|it's)\s*(?:index\s*)?(?:of\s*)?(-?\d+)/);
  if (wrongFinal && Number(wrongFinal[1]) !== FINAL_INDEX) contradictions.push(`gives ${wrongFinal[1]} as the final index`);
  if (mids.length > 0 && mids[0] !== MIDS[0]) contradictions.push(`gives ${mids[0]} as the first mid index`);
  if (/\b1\s*-?\s*based\b|index(?:es|ing)? start(?:s)? (?:at|from) 1\b/.test(t)) contradictions.push('counts indexes from 1');
  if (/\bunsorted\b|\bany order\b|\bdoes(?:n'?t| not) need to be sorted\b/.test(t)) contradictions.push('says the array need not be sorted');

  const labels = {
    initialBounds: 'the starting values of low and high',
    midSequence: 'the mid index and value in every iteration',
    boundUpdates: 'how low and high change after each comparison',
    finalIndex: 'the final index of the target',
    inspectedCount: 'how many middle elements were inspected',
  };
  const correct = Object.keys(checkpoints).filter((k) => checkpoints[k]).map((k) => labels[k]);
  const missing = Object.keys(checkpoints).filter((k) => !checkpoints[k]).map((k) => labels[k]);
  const metCount = correct.length;

  let suspectedMisconception = 'none';
  if (linear) suspectedMisconception = 'linear_scan';
  else if (contradictions.some((c) => c.includes('from 1'))) suspectedMisconception = 'one_based_indexing';
  else if (contradictions.some((c) => c.includes('need not be sorted'))) suspectedMisconception = 'unsorted_assumption';
  else if (contradictions.some((c) => c.includes('first mid'))) suspectedMisconception = 'wrong_mid_calculation';
  else if (contradictions.some((c) => c.includes('final index'))) suspectedMisconception = 'wrong_final_index';
  else if (!checkpoints.boundUpdates && checkpoints.midSequence) suspectedMisconception = 'wrong_boundary_update';
  else if (metCount > 0 && metCount < 5) suspectedMisconception = 'missing_iterations';

  return {
    checkpoints,
    metCount,
    allMet: metCount === 5 && contradictions.length === 0,
    contradictions,
    facts: { correct, missing, wrong: contradictions },
    suspectedMisconception,
  };
}
