import { PRACTICE_PROBLEM } from './conceptCard.js';
import { traceBinarySearch } from './binarySearch.js';

/**
 * Practice problems. The official Concept Card problem is the default and is
 * the one used for evaluation. The extra levels use ONLY the arrays and
 * targets that the Concept Card itself lists as test cases (Section G), so no
 * external material is introduced.
 */
const DEFINITIONS = [
  {
    id: 'official',
    label: 'Official problem',
    level: 'Card practice problem',
    array: [...PRACTICE_PROBLEM.array],
    target: PRACTICE_PROBLEM.target,
    focus: 'the full search: three iterations, moving right then left',
  },
  {
    id: 'easy',
    label: 'Easy',
    level: 'Single element',
    array: [8],
    target: 8,
    focus: 'the simplest case: one middle element checked once',
  },
  {
    id: 'medium',
    label: 'Medium',
    level: 'Seven elements',
    array: [2, 5, 9, 14, 18, 21, 27],
    target: 27,
    focus: 'repeatedly discarding the left half until the last index',
  },
  {
    id: 'hard',
    label: 'Hard',
    level: 'Five elements, tricky target',
    array: [1, 4, 7, 10, 13],
    target: 6,
    focus: 'recognising when the search ends because low becomes greater than high',
  },
];

export const DEFAULT_PROBLEM_ID = 'official';

export const PROBLEMS = Object.freeze(
  Object.fromEntries(
    DEFINITIONS.map((p) => {
      const trace = traceBinarySearch(p.array, p.target);
      return [p.id, Object.freeze({ ...p, array: Object.freeze(p.array), trace })];
    }),
  ),
);

export function getProblem(id) {
  return PROBLEMS[id] ?? PROBLEMS[DEFAULT_PROBLEM_ID];
}

export function isKnownProblem(id) {
  return Object.prototype.hasOwnProperty.call(PROBLEMS, id);
}

const NEXT_LEVEL = { official: 'hard', easy: 'medium', medium: 'hard', hard: 'official' };

/** A different card case to suggest as the next step when the learner showed no gap. */
export function extensionFor(problemId) {
  return PROBLEMS[NEXT_LEVEL[problemId] ?? 'hard'];
}

/** Public view for the browser: no trace, so the answer never ships early. */
export function publicProblem(p) {
  return { id: p.id, label: p.label, level: p.level, array: p.array, target: p.target };
}
