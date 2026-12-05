/**
 * Learn walkthrough built from the Concept Card's worked example. The trace
 * comes from the server (same function as the reference solution); this file
 * only turns it into beginner-friendly frames with narration text.
 */

function framesFor({ array, target, steps, index }, section) {
  const last = array.length - 1;
  const frames = [
    {
      low: null, high: null, mid: null, left: array.length, count: 0, decision: null,
      title: 'Meet the problem',
      caption: `Here are ${array.length} numbers sorted from smallest to largest, and we want to find ${target}. We could check every box one by one, but Binary Search is smarter: it looks in the middle and throws away the half that cannot contain the target.`,
    },
    {
      low: 0, high: last, mid: null, left: array.length, count: 0, decision: null,
      title: 'Two pointers: low and high',
      caption: `We keep two pointers. low marks the first box that could still hold the target, and high marks the last one. At the start every box is possible, so our low pointer is at index zero and our high pointer is at index ${last}. Remember, counting starts at zero.`,
    },
  ];

  steps.forEach((s, i) => {
    frames.push({
      low: s.low, high: s.high, mid: s.mid, left: s.high - s.low + 1, count: i + 1, decision: null, comparing: true,
      title: `Step ${i + 1}: find the middle`,
      caption: `mid is the box halfway between low and high: mid = floor((${s.low} + ${s.high}) / 2) = ${s.mid}. We round down. The value in box ${s.mid} is ${s.value}. Now we compare ${s.value} with the target ${target}.`,
    });
    if (s.decision === 'found') {
      frames.push({
        low: s.low, high: s.high, mid: s.mid, found: true, left: 1, count: i + 1, decision: 'equal',
        title: `Step ${i + 1}: found it`,
        caption: `${s.value} is equal to ${target}. The search stops: the target is at index ${s.mid}. We only looked at ${i + 1} middle boxes instead of checking all ${array.length}.`,
      });
    } else {
      const right = s.decision === 'go-right';
      frames.push({
        low: s.nextLow, high: s.nextHigh, mid: s.mid, left: Math.max(0, s.nextHigh - s.nextLow + 1), count: i + 1,
        decision: right ? 'smaller' : 'larger',
        title: `Step ${i + 1}: throw away half`,
        caption: right
          ? `${s.value} is smaller than ${target}. Because the array is sorted, every box to the left of mid is even smaller, so none of them can be ${target}. We move low just past mid: low = ${s.mid} + 1 = ${s.nextLow}. Only ${s.nextHigh - s.nextLow + 1} boxes are still possible.`
          : `${s.value} is larger than ${target}. Because the array is sorted, every box to the right of mid is even larger, so none of them can be ${target}. We move high just before mid: high = ${s.mid} - 1 = ${s.nextHigh}. Only ${Math.max(0, s.nextHigh - s.nextLow + 1)} box${s.nextHigh - s.nextLow === 0 ? ' is' : 'es are'} still possible.`,
      });
    }
  });

  if (index < 0) {
    const l = steps.at(-1);
    frames.push({
      low: l.nextLow, high: l.nextHigh, mid: null, left: 0, count: steps.length, decision: null,
      title: 'Nothing left to search',
      caption: `low is now greater than high, so no boxes are left: ${target} is not in the array, and the search returns -1.`,
    });
  }

  return frames.map((f) => ({ ...f, array, target, section }));
}

/** The whole lesson: find 27, then a target that is not there, then the rules. */
export function buildFrames(examples) {
  const [found, absent] = examples;
  const a = framesFor(found, 'Find 27');
  const b = framesFor(absent, 'Not there').map((f, i) =>
    i === 0
      ? { ...f, title: 'What if the target is not there?', caption: `Now we look for ${absent.target} in ${absent.array.length} sorted numbers. Watch how Binary Search proves it is missing without checking every box.` }
      : f,
  );
  const last = b.at(-1);
  const rules = {
    ...last,
    section: 'Rules',
    title: 'The three outcomes and the rules',
    caption: 'Every comparison has three outcomes. Equal: stop, found. Middle smaller than the target: go right, low = mid + 1. Middle larger: go left, high = mid - 1. Keep going while low <= high. If low passes high, the target is not there and we return -1. Each step throws away about half, so it takes about log2(n) steps.',
  };
  const ready = {
    ...last,
    section: 'Ready',
    title: 'You are ready',
    caption: 'Next, practise on the 50-question path from basic to advanced, or try the tutor challenge, where you explain a full search yourself.',
    final: true,
  };
  return [...a, ...b.slice(1).length ? b : b, rules, ready];
}
