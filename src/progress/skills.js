/**
 * Groups the practice topics into five skills so feedback and insights can
 * talk about what the learner actually practised.
 */
export const SKILLS = Object.freeze({
  middle: {
    name: 'Calculating the middle index',
    good: 'You calculated the middle index correctly.',
    review: 'Review how the middle index is calculated: mid = floor((low + high) / 2).',
    strong: 'You are consistently calculating the middle index correctly.',
    weak: 'You often make mistakes while calculating the middle index.',
  },
  boundaries: {
    name: 'Updating low and high',
    good: 'You understood how low and high are updated.',
    review: 'Review how low and high are updated: low = mid + 1 or high = mid - 1.',
    strong: 'You are consistently updating the boundaries correctly.',
    weak: 'You frequently make mistakes while updating boundaries.',
  },
  tracing: {
    name: 'Tracing a full search',
    good: 'You traced the search step by step correctly.',
    review: 'Review tracing: write low, high and mid for every comparison until the search ends.',
    strong: 'You are consistently tracing full searches correctly.',
    weak: 'You often lose track during full traces.',
  },
  concepts: {
    name: 'Core ideas and speed',
    good: 'You understood the core idea behind Binary Search.',
    review: 'Review why Binary Search needs sorted data and why it takes about log2(n) steps.',
    strong: 'You have a solid grasp of the core ideas.',
    weak: 'The core ideas (sorted input, speed) need another look.',
  },
  variants: {
    name: 'Search variations',
    good: 'You adapted Binary Search to a variation correctly.',
    review: 'Review how the comparison or the update rule changes in this variation.',
    strong: 'You handle Binary Search variations well.',
    weak: 'Search variations are still tricky for you.',
  },
});

const TOPIC_SKILL = {
  mid_formula: 'middle',
  mid_value: 'middle',
  even_length: 'middle',
  pointer_update: 'boundaries',
  initial_pointers: 'boundaries',
  termination: 'boundaries',
  bug_spotting: 'boundaries',
  edge_smaller_than_all: 'boundaries',
  edge_larger_than_all: 'boundaries',
  full_trace: 'tracing',
  single_step: 'tracing',
  not_found: 'tracing',
  three_cases: 'tracing',
  edge_single_element: 'tracing',
  precondition: 'concepts',
  linear_vs_binary: 'concepts',
  complexity_intuition: 'concepts',
  complexity: 'concepts',
  worst_case: 'concepts',
  descending: 'concepts',
  duplicates: 'concepts',
};

export const skillOf = (topic) => TOPIC_SKILL[topic] ?? 'variants';
