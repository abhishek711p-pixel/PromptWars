import { traceBinarySearch } from '../concept/binarySearch.js';
import { PROBLEMS } from '../concept/problems.js';

/**
 * Learn content, one lesson per difficulty. Each lesson is a list of stages,
 * and each stage is a list of frames the browser animates. Frames are built
 * from the same deterministic trace used for the reference solution, so the
 * numbers on screen can never disagree with the tutor.
 *
 * The lessons use the Concept Card's own test cases (Easy [8], Medium
 * [2..27] find 27, Hard [1..13] find 6) plus one five-element warm-up, and
 * never the official challenge target, so the Tutor Challenge stays unspoiled.
 */

export const DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
export const isDifficulty = (d) => DIFFICULTIES.includes(d);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function frame(array, target, fields) {
  return { array, target, low: null, high: null, mid: null, found: false, decision: null, left: array.length, count: 0, ...fields };
}

/** Frames for every comparison in a search, with the reason each boundary moves. */
function traceFrames(array, target, { countFrom = 0 } = {}) {
  const { steps, index } = traceBinarySearch(array, target);
  const frames = [];
  steps.forEach((s, i) => {
    const count = countFrom + i + 1;
    frames.push(
      frame(array, target, {
        low: s.low, high: s.high, mid: s.mid, left: s.high - s.low + 1, count,
        title: `Comparison ${i + 1}: find the middle`,
        caption: `mid = floor((${s.low} + ${s.high}) / 2) = ${s.mid}. We always round down. The value at index ${s.mid} is ${s.value}, so we compare ${s.value} with the target ${target}.`,
      }),
    );
    if (s.decision === 'found') {
      frames.push(
        frame(array, target, {
          low: s.low, high: s.high, mid: s.mid, found: true, left: 1, count, decision: 'equal',
          title: `Comparison ${i + 1}: found`,
          caption: `${s.value} equals ${target}, so the search stops. The target is at index ${s.mid}, found with ${plural(count, 'comparison', 'comparisons')} instead of checking all ${array.length} values one by one.`,
        }),
      );
      return;
    }
    const right = s.decision === 'go-right';
    const left = Math.max(0, s.nextHigh - s.nextLow + 1);
    frames.push(
      frame(array, target, {
        low: s.nextLow, high: s.nextHigh, mid: s.mid, left, count, decision: right ? 'smaller' : 'larger',
        title: `Comparison ${i + 1}: discard half`,
        caption: right
          ? `${s.value} is smaller than ${target}. The array is sorted, so everything at or left of index ${s.mid} is too small. Move low past mid: low = ${s.mid} + 1 = ${s.nextLow}. The search space shrinks to ${plural(left, 'value', 'values')}.`
          : `${s.value} is larger than ${target}. The array is sorted, so everything at or right of index ${s.mid} is too large. Move high before mid: high = ${s.mid} - 1 = ${s.nextHigh}. The search space shrinks to ${plural(left, 'value', 'values')}.`,
      }),
    );
  });
  if (index < 0) {
    const last = steps.at(-1);
    frames.push(
      frame(array, target, {
        low: last.nextLow, high: last.nextHigh, mid: null, left: 0, count: countFrom + steps.length,
        title: 'Nothing left to search',
        caption: `Now low (${last.nextLow}) is greater than high (${last.nextHigh}). The search space is empty, so ${target} is not in the array and the search returns -1.`,
      }),
    );
  }
  return frames;
}

function easyLesson() {
  const warm = [4, 7, 11, 15, 19];
  const one = PROBLEMS.easy;
  return {
    difficulty: 'easy',
    title: 'Easy: the idea behind Binary Search',
    summary: 'Why the array must be sorted, what low, high and mid mean, and a first full search.',
    stages: [
      {
        id: 'idea',
        title: 'Why sorted matters',
        frames: [
          frame(warm, 15, {
            title: 'A sorted row of numbers',
            caption: `These ${warm.length} numbers are sorted from smallest to largest, and we want to find 15. Checking every number one by one works, but it gets slow when the list is long. Binary Search uses the sorted order to skip work.`,
          }),
          frame(warm, 15, {
            mid: 2, title: 'One look rules out half',
            caption: 'Look at the middle number, 11. It is smaller than 15. Because the row is sorted, every number to its left is even smaller, so none of them can be 15. One comparison removed half of the row.',
          }),
        ],
      },
      {
        id: 'pointers',
        title: 'Meet low, high and mid',
        frames: [
          frame(warm, 15, {
            low: 0, high: warm.length - 1,
            title: 'low and high mark the search space',
            caption: `low is the first index that could still hold the target, and high is the last. At the start every value is possible, so low = 0 and high = ${warm.length - 1}. Indexes start at 0, so high is the length minus one.`,
          }),
          frame(warm, 15, {
            low: 0, high: warm.length - 1, mid: 2,
            title: 'mid is halfway between them',
            caption: 'mid = floor((low + high) / 2) = floor((0 + 4) / 2) = 2. We round down when the sum is odd. The value at mid is the one we compare with the target.',
          }),
        ],
      },
      { id: 'first-search', title: 'A first full search', frames: traceFrames(warm, 15) },
      {
        id: 'single',
        title: 'The smallest case',
        frames: [
          frame(one.array, one.target, {
            low: 0, high: 0,
            title: 'An array with one value',
            caption: `Now the array is just [${one.array.join(', ')}] and the target is ${one.target}. low and high are both 0, because there is only one index.`,
          }),
          ...traceFrames(one.array, one.target),
        ],
      },
      {
        id: 'recap',
        title: 'Recap',
        frames: [
          frame(warm, 15, {
            title: 'The three outcomes',
            caption: 'Every comparison has three outcomes. Equal: found, stop. Middle smaller than the target: go right with low = mid + 1. Middle larger: go left with high = mid - 1. Next, practise the Easy questions or try the Tutor Challenge.',
            final: true,
          }),
        ],
      },
    ],
  };
}

function mediumLesson() {
  const p = PROBLEMS.medium;
  const n = p.array.length;
  const trace = traceBinarySearch(p.array, p.target);
  return {
    difficulty: 'medium',
    title: 'Medium: halving step by step',
    summary: 'A full multi-step search, why each boundary moves, and how fast the search space shrinks.',
    stages: [
      {
        id: 'bounds',
        title: 'Set the bounds',
        frames: [
          frame(p.array, p.target, {
            title: 'The problem',
            caption: `Find ${p.target} in these ${n} sorted values. Watch how many comparisons it takes.`,
          }),
          frame(p.array, p.target, {
            low: 0, high: n - 1,
            title: 'Start with the whole array',
            caption: `low = 0 and high = ${n - 1}. All ${n} values are still possible.`,
          }),
        ],
      },
      { id: 'trace', title: 'Search to the end', frames: traceFrames(p.array, p.target) },
      {
        id: 'plus-one',
        title: 'Why mid + 1',
        frames: [
          frame(p.array, p.target, {
            low: trace.steps[0].nextLow, high: n - 1, mid: trace.steps[0].mid,
            title: 'Never keep a checked index',
            caption: `After the first comparison we set low = mid + 1, not low = mid. Index ${trace.steps[0].mid} was already compared and ruled out. Keeping it would waste a comparison, and when low and high sit next to each other, low = mid can repeat the same mid forever.`,
          }),
        ],
      },
      {
        id: 'count',
        title: 'Counting the work',
        frames: [
          frame(p.array, p.target, {
            mid: trace.index, found: true, left: 1, count: trace.inspected,
            title: 'Halving is fast',
            caption: `The search used ${trace.inspected} comparisons for ${n} values. Each comparison halves the search space, so about log2(n) comparisons are enough: 1,000 values need about 10, and a million need about 20. Next, practise the Medium questions.`,
            final: true,
          }),
        ],
      },
    ],
  };
}

function hardLesson() {
  const p = PROBLEMS.hard;
  const n = p.array.length;
  const low = traceBinarySearch(p.array, 0);
  const high = traceBinarySearch(p.array, 20);
  return {
    difficulty: 'hard',
    title: 'Hard: when the target is missing',
    summary: 'Proving a value is absent, the stopping rule, edge cases and off-by-one traps.',
    stages: [
      {
        id: 'absent',
        title: 'A target that is not there',
        frames: [
          frame(p.array, p.target, {
            low: 0, high: n - 1,
            title: 'The problem',
            caption: `Search for ${p.target} in [${p.array.join(', ')}]. Binary Search can prove a value is missing without looking at every element.`,
          }),
          ...traceFrames(p.array, p.target),
        ],
      },
      {
        id: 'stop-rule',
        title: 'The stopping rule',
        frames: [
          frame(p.array, p.target, {
            low: traceBinarySearch(p.array, p.target).steps.at(-1).nextLow,
            high: traceBinarySearch(p.array, p.target).steps.at(-1).nextHigh,
            left: 0,
            title: 'Loop while low <= high',
            caption: 'The loop runs while low <= high. When low passes high the range is empty and the answer is -1. Writing low < high instead skips the last one-element range and can miss a target that is really there.',
          }),
        ],
      },
      {
        id: 'edges',
        title: 'Edge cases',
        frames: [
          frame(p.array, 0, {
            low: low.steps.at(-1).nextLow, high: low.steps.at(-1).nextHigh, left: 0, count: low.inspected,
            title: 'Smaller than every value',
            caption: `Searching for 0: every middle value is larger, so high keeps moving left until high = ${low.steps.at(-1).nextHigh}, which is below low = 0. Not found after ${low.inspected} comparisons.`,
          }),
          frame(p.array, 20, {
            low: high.steps.at(-1).nextLow, high: high.steps.at(-1).nextHigh, left: 0, count: high.inspected,
            title: 'Larger than every value',
            caption: `Searching for 20: every middle value is smaller, so low keeps moving right until low = ${high.steps.at(-1).nextLow}, past high = ${n - 1}. Not found after ${high.inspected} comparisons.`,
          }),
        ],
      },
      {
        id: 'traps',
        title: 'Off-by-one traps',
        frames: [
          frame(p.array, p.target, {
            title: 'Three common bugs',
            caption: 'One: starting high at the length instead of length - 1. Two: low = mid or high = mid, which can loop forever. Three: stopping without saying where the search ended. Check all three in every trace you write. Next, practise the Hard questions.',
            final: true,
          }),
        ],
      },
    ],
  };
}

export const LESSONS = Object.freeze({ easy: easyLesson(), medium: mediumLesson(), hard: hardLesson() });

export function stageIds(difficulty) {
  return LESSONS[difficulty]?.stages.map((s) => s.id) ?? [];
}

export function isStage(difficulty, stageId) {
  return stageIds(difficulty).includes(stageId);
}
