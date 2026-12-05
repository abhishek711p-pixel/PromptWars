import { getProblem } from './problems.js';

/**
 * Deterministic checker for a learner's written trace.
 * Each practice problem has exactly one correct trace, so arithmetic facts are
 * verified by code, not by the model. The model explains; code decides.
 */

const WORD_NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  'twenty three': 23, 'twenty-three': 23, 'thirty one': 31, 'thirty-one': 31, 'thirty eight': 38, 'thirty-eight': 38,
  'twenty one': 21, 'twenty-one': 21, 'twenty seven': 27, 'twenty-seven': 27, fourteen: 14, thirteen: 13,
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

const ABSENT_PHRASE = /-1\b|\bnot (?:present|found|in the array|there)\b|\babsent\b|\bdoes(?:n'?t| not) exist\b|\blow\s*(?:>|is greater than|becomes greater than)\s*high\b|\bnahi mila\b/;

/** Which of the five answer checkpoints the learner's text satisfies. */
function checkpointsFor(t, trace, lastIndex) {
  const nums = numbersIn(t);
  const lows = assignments(t, 'low|l|lo|left');
  const highs = assignments(t, 'high|h|hi|right');
  const mids = assignments(t, 'mid|m|middle|mid index|middle index');
  const midIndexes = trace.steps.map((s) => s.mid);
  const lowUpdates = trace.steps.filter((s) => s.decision === 'go-right').map((s) => s.nextLow);
  const highUpdates = trace.steps.filter((s) => s.decision === 'go-left').map((s) => s.nextHigh);
  const finalIndex = trace.found
    ? new RegExp(String.raw`(?:index|position|found at|at|\[)\s*(?:of\s*|is\s*|=\s*)?${trace.index}\b`).test(t)
    : ABSENT_PHRASE.test(t);
  return {
    mids,
    checkpoints: {
      initialBounds: lows[0] === 0 && highs[0] === lastIndex,
      midSequence: (containsInOrder(mids, midIndexes) || containsInOrder(nums, midIndexes)) && trace.steps.every((s) => nums.includes(s.value)),
      boundUpdates: lowUpdates.every((v) => lows.includes(v)) && highUpdates.every((v) => highs.includes(v)),
      finalIndex,
      inspectedCount: new RegExp(
        String.raw`\b${trace.inspected}\s*(?:middle\s*)?(?:elements?|mids?|middles?|comparisons?|iterations?|steps?|checks?|inspect)|(?:inspected|checked|examined|compared)\D{0,20}\b${trace.inspected}\b`,
      ).test(t),
    },
  };
}

const LINEAR_SCAN = /\bone by one\b|\b1 by 1\b|\beach element\b|\bevery element\b|\bsequential|\blinear\b|\bfrom the start\b/;

/** Statements in the learner's text that are wrong, not just missing. */
function contradictionsFor(raw, t, trace, mids) {
  const found = [];
  if (LINEAR_SCAN.test(raw)) found.push('describes checking elements one by one instead of halving the range');
  const finalClaim = t.match(/(?:found at|final index|at index|index is|ends at|answer is|it is|it's)\s*(?:index\s*)?(?:of\s*)?(-?\d+)/);
  const claimed = finalClaim ? Number(finalClaim[1]) : null;
  if (claimed !== null && trace.found && claimed !== trace.index) found.push(`gives ${claimed} as the final index`);
  if (claimed !== null && !trace.found && claimed >= 0) found.push(`says the target is found at index ${claimed}, but it is not in the array`);
  if (mids.length > 0 && trace.steps.length > 0 && mids[0] !== trace.steps[0].mid) found.push(`gives ${mids[0]} as the first mid index`);
  if (/\b1\s*-?\s*based\b|index(?:es|ing)? start(?:s)? (?:at|from) 1\b/.test(t)) found.push('counts indexes from 1');
  if (/\bunsorted\b|\bany order\b|\bdoes(?:n'?t| not) need to be sorted\b/.test(t)) found.push('says the array need not be sorted');
  return found;
}

/** The first matching rule names the most likely misconception (checked in priority order). */
function misconceptionFrom(linear, contradictions, checkpoints, metCount) {
  const says = (text) => contradictions.some((c) => c.includes(text));
  const rules = [
    [linear, 'linear_scan'],
    [says('from 1'), 'one_based_indexing'],
    [says('need not be sorted'), 'unsorted_assumption'],
    [says('first mid'), 'wrong_mid_calculation'],
    [says('final index') || says('not in the array'), 'wrong_final_index'],
    [!checkpoints.boundUpdates && checkpoints.midSequence, 'wrong_boundary_update'],
    [metCount > 0 && metCount < 5, 'missing_iterations'],
  ];
  return rules.find(([applies]) => applies)?.[1] ?? 'none';
}

/**
 * @param {string} learnerText
 * @param {object} [problem] A problem from problems.js (defaults to the official one).
 */
export function verifyTrace(learnerText, problem = getProblem()) {
  const { trace, array } = problem;
  const raw = String(learnerText).toLowerCase();
  const t = normaliseTrace(learnerText);
  const { checkpoints, mids } = checkpointsFor(t, trace, array.length - 1);
  const contradictions = contradictionsFor(raw, t, trace, mids);

  const labels = {
    initialBounds: 'the starting values of low and high',
    midSequence: 'the mid index and value in every iteration',
    boundUpdates: 'how low and high change after each comparison',
    finalIndex: trace.found ? 'the final index of the target' : 'that the target is not present and why the search stops',
    inspectedCount: 'how many middle elements were inspected',
  };
  const correct = Object.keys(checkpoints).filter((k) => checkpoints[k]).map((k) => labels[k]);
  const missing = Object.keys(checkpoints).filter((k) => !checkpoints[k]).map((k) => labels[k]);
  const metCount = correct.length;

  return {
    checkpoints,
    metCount,
    allMet: metCount === 5 && contradictions.length === 0,
    contradictions,
    facts: { correct, missing, wrong: contradictions },
    suspectedMisconception: misconceptionFrom(LINEAR_SCAN.test(raw), contradictions, checkpoints, metCount),
  };
}
