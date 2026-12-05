/**
 * The Binary Search Concept Card supplied by the challenge.
 * This module is the single source of truth for every assessment,
 * hint, explanation and recommendation the tutor produces.
 */

export const PRACTICE_PROBLEM = Object.freeze({
  array: Object.freeze([3, 8, 12, 17, 23, 31, 38, 42, 56]),
  target: 31,
  task: 'Explain how Binary Search locates the target.',
  responseShouldInclude: Object.freeze([
    'The initial values of low and high.',
    'The mid index and corresponding array element in every iteration.',
    'How low or high changes after each comparison.',
    'The final index at which the target is found.',
    'The number of middle elements inspected.',
  ]),
});

export const LEARNING_OBJECTIVE =
  'Explain how Binary Search works on a sorted array, trace the changes to its search boundaries, and identify the position of a target element.';

export const LEARNING_NOTES = `Binary Search is an efficient searching algorithm used to find an element in a sorted collection. Instead of checking every element one by one, it repeatedly divides the search range into two halves.

For an array sorted in ascending order:
1. Initialise low to the first index and high to the last index.
2. Calculate the middle index: mid = floor((low + high) / 2).
3. Compare the middle element with the target:
   - If the middle element equals the target, the element has been found.
   - If the middle element is smaller than the target, continue searching the right half by updating low = mid + 1.
   - If the middle element is greater than the target, continue searching the left half by updating high = mid - 1.
4. Repeat while low <= high.
5. If low > high, the target is not present.

Important points:
- The input must be sorted in ascending order.
- Array indexing starts from zero.
- Each iteration eliminates approximately half of the remaining search range.
- Time complexity: O(log n).
- Auxiliary space for the iterative approach: O(1).
- All array elements are assumed to be distinct.`;

/** Conceptual understanding the card expects a learner to show. */
export const EVALUATION_CHECKPOINTS = Object.freeze([
  'Why Binary Search requires sorted input.',
  'How the middle index is calculated.',
  'Why one half of the search range can be discarded.',
  'How low and high are updated.',
  'Why the algorithm terminates when the target is found or the search range becomes invalid.',
]);

export const HINT_GUIDANCE = Object.freeze({
  1: 'Guide the learner to calculate the first middle index and compare its value with the target.',
  2: 'Help the learner narrow the remaining search range based on the first comparison, without directly revealing the final answer.',
});
