/**
 * Deterministic iterative Binary Search with a full trace.
 * Used to build the reference solution and the step visual,
 * so the worked solution never depends on model output.
 */

/**
 * @param {number[]} array Sorted ascending, distinct values.
 * @param {number} target
 * @returns {{ steps: Array<{iteration:number, low:number, high:number, mid:number, value:number, decision:'found'|'go-right'|'go-left', nextLow:number, nextHigh:number}>, index:number, inspected:number, found:boolean }}
 */
export function traceBinarySearch(array, target) {
  if (!Array.isArray(array)) throw new TypeError('array must be an array');

  const steps = [];
  let low = 0;
  let high = array.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const value = array[mid];
    const iteration = steps.length + 1;

    if (value === target) {
      steps.push({ iteration, low, high, mid, value, decision: 'found', nextLow: low, nextHigh: high });
      return { steps, index: mid, inspected: steps.length, found: true };
    }

    if (value < target) {
      steps.push({ iteration, low, high, mid, value, decision: 'go-right', nextLow: mid + 1, nextHigh: high });
      low = mid + 1;
    } else {
      steps.push({ iteration, low, high, mid, value, decision: 'go-left', nextLow: low, nextHigh: mid - 1 });
      high = mid - 1;
    }
  }

  return { steps, index: -1, inspected: steps.length, found: false };
}

/** Returns the zero-based index of target, or -1 when it is not present. */
export function binarySearch(array, target) {
  return traceBinarySearch(array, target).index;
}

/** Plain-language description of one trace step, used in the worked solution. */
export function describeStep(step, target) {
  const head = `Iteration ${step.iteration}: low = ${step.low}, high = ${step.high}, mid = floor((${step.low} + ${step.high}) / 2) = ${step.mid}, array[${step.mid}] = ${step.value}.`;
  if (step.decision === 'found') return `${head} ${step.value} equals the target ${target}, so the search stops.`;
  if (step.decision === 'go-right') {
    return `${head} ${target} is greater than ${step.value}, so the left half is discarded: low = ${step.mid} + 1 = ${step.nextLow}.`;
  }
  return `${head} ${target} is smaller than ${step.value}, so the right half is discarded: high = ${step.mid} - 1 = ${step.nextHigh}.`;
}
