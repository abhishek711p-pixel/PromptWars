/**
 * Learn walkthrough: turns a Binary Search trace (computed on the server by
 * the same function as the reference solution) into simple animation frames.
 */

export function buildFrames({ array, target, steps, index }) {
  const frames = [
    {
      low: 0,
      high: array.length - 1,
      mid: null,
      left: array.length,
      count: 0,
      decision: null,
      caption: `The array is sorted, so one comparison can rule out half of it. low starts at index 0 and high at the last index, ${array.length - 1}. Everything between them is still possible.`,
    },
  ];

  steps.forEach((s, i) => {
    frames.push({
      low: s.low,
      high: s.high,
      mid: s.mid,
      left: s.high - s.low + 1,
      count: i + 1,
      decision: null,
      caption: `Comparison ${i + 1}: mid = floor((${s.low} + ${s.high}) / 2) = ${s.mid}. Compare array[${s.mid}] = ${s.value} with the target ${target}.`,
    });
    if (s.decision === 'found') {
      frames.push({
        low: s.low,
        high: s.high,
        mid: s.mid,
        found: true,
        left: 1,
        count: i + 1,
        decision: 'equal',
        caption: `${s.value} equals ${target}. Found at index ${s.mid} after ${i + 1} comparison${i ? 's' : ''}, instead of checking every element one by one.`,
      });
    } else {
      const right = s.decision === 'go-right';
      frames.push({
        low: s.nextLow,
        high: s.nextHigh,
        mid: s.mid,
        left: Math.max(0, s.nextHigh - s.nextLow + 1),
        count: i + 1,
        decision: right ? 'smaller' : 'larger',
        caption: right
          ? `${s.value} is smaller than ${target}, so the target can only be on the right. The left part is thrown away: low = ${s.mid} + 1 = ${s.nextLow}.`
          : `${s.value} is larger than ${target}, so the target can only be on the left. The right part is thrown away: high = ${s.mid} - 1 = ${s.nextHigh}.`,
      });
    }
  });

  if (index < 0) {
    const last = steps.at(-1);
    frames.push({
      low: last.nextLow,
      high: last.nextHigh,
      mid: null,
      left: 0,
      count: steps.length,
      decision: null,
      caption: `low is now greater than high, so nothing is left to search: ${target} is not in the array (return -1).`,
    });
  }

  frames.push({ ...frames.at(-1), caption: 'Your turn. Practise the same steps on the problem below: low, high, mid, the comparison and the update, until the search ends.', final: true });
  return frames;
}
