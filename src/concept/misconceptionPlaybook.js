/**
 * Misconception playbook: a small, structured teaching dataset for Binary Search.
 * Each entry gives the model a STRATEGY (what to make the learner think about),
 * never ready-made wording, so hints stay targeted but read naturally.
 * Every strategy uses only Concept Card material.
 */
export const PLAYBOOK = Object.freeze({
  linear_scan: {
    name: 'Checks elements one by one',
    hint1: 'Contrast checking every element with using the fact that the array is sorted. Ask where Binary Search looks first (the middle, using low and high) and what one comparison there tells us.',
    hint2: 'Have the learner use the result of the first middle comparison to discard one half, and ask which part of the array is still worth searching.',
    nextStep: 'Re-read why the input must be sorted, then trace only the middle elements of the practice array.',
  },
  wrong_mid_calculation: {
    name: 'Calculates the middle index incorrectly',
    hint1: 'Point the learner to mid = floor((low + high) / 2) with zero-based indexes, and ask them to compute it from the starting low and high.',
    hint2: 'Ask them to recompute mid with the updated low and high after the first comparison, rounding down.',
    nextStep: 'Practise computing mid = floor((low + high) / 2) for each new range before comparing.',
  },
  wrong_comparison_direction: {
    name: 'Moves the wrong way after a comparison',
    hint1: 'Ask the learner to compare the middle element with 31 and say which side of a sorted array could still contain a larger or smaller value.',
    hint2: 'Ask which boundary must move after the comparison (low or high) so the half that cannot contain the target is discarded.',
    nextStep: 'For each comparison, say aloud whether the target is bigger or smaller and which half that rules out.',
  },
  wrong_boundary_update: {
    name: 'Updates low or high incorrectly',
    hint1: 'Ask whether the middle element itself can still be the target after the comparison, and what that means for the new boundary (mid + 1 or mid - 1).',
    hint2: 'Ask the learner to write the new low and high after the first comparison, then compute the next mid from that range.',
    nextStep: 'Practise writing low = mid + 1 or high = mid - 1 after every comparison and checking the range shrinks.',
  },
  missing_iterations: {
    name: 'Stops before the search is finished or skips steps',
    hint1: 'Acknowledge the correct part, then ask for the starting low and high and the first comparison written out explicitly.',
    hint2: 'Ask what the range looks like after the first comparison and what happens in the next iteration, until the middle element equals the target.',
    nextStep: 'Write a small table with low, high, mid and array[mid] for every iteration until the target is found.',
  },
  wrong_final_index: {
    name: 'Gives the wrong final index',
    hint1: 'Ask the learner to check, in each iteration, which index mid points to and what value sits there, remembering indexes start at 0.',
    hint2: 'Ask them to confirm the index at which array[mid] actually equals 31 in their last iteration.',
    nextStep: 'Label every array position with its zero-based index before tracing the search.',
  },
  wrong_inspected_count: {
    name: 'Miscounts the middle elements inspected',
    hint1: 'Ask the learner to count how many times a middle element was compared with the target.',
    hint2: 'Ask them to list each mid they computed, in order, and count that list.',
    nextStep: 'Count one inspection for every mid you compute, including the one where the target is found.',
  },
  one_based_indexing: {
    name: 'Counts indexes from 1',
    hint1: 'Remind the learner that array indexing starts from zero and ask what index the first element has.',
    hint2: 'Ask them to recompute low, high and the first mid using zero-based indexes.',
    nextStep: 'Write the zero-based index under each element before you start the trace.',
  },
  unsorted_assumption: {
    name: 'Ignores the sorted-input requirement',
    hint1: 'Ask why discarding half the range is only safe when the array is sorted in ascending order.',
    hint2: 'Ask what one comparison with the middle element tells us about every element on one side of a sorted array.',
    nextStep: 'Explain in one sentence why Binary Search needs sorted input, then trace the practice array.',
  },
  other: {
    name: 'General gap',
    hint1: 'Guide the learner to calculate the first middle index from low and high and compare its value with the target.',
    hint2: 'Help the learner narrow the remaining search range based on the first comparison, without revealing the final answer.',
    nextStep: 'Trace the practice array again, writing low, high and mid for every iteration.',
  },
});

export function strategyFor(code, hintLevel) {
  const entry = PLAYBOOK[code] ?? PLAYBOOK.other;
  return { name: entry.name, strategy: hintLevel === 2 ? entry.hint2 : entry.hint1, nextStep: entry.nextStep };
}
