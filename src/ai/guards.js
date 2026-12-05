import { getProblem } from '../concept/problems.js';

/**
 * Output guards. Even a well-prompted model can slip, so every message that
 * is not allowed to contain the answer is checked before it reaches the learner.
 * Patterns are built from the current problem's exact trace.
 */

const escape = (n) => String(n).replace(/[-]/g, '\\-');

function leakPatterns(problem) {
  const { trace } = problem;
  const mids = trace.steps.map((s) => s.mid);
  const laterSteps = trace.steps.slice(1);
  const patterns = [
    /\bfound\s+at\b/i,
    new RegExp(String.raw`\b(${trace.inspected}|${['zero', 'one', 'two', 'three', 'four', 'five'][trace.inspected] ?? 'x'})\s+(middle\s+)?(elements?|mids?|comparisons?|iterations?)\b`, 'i'),
  ];
  if (mids.length > 1) patterns.push(new RegExp(mids.map(escape).join(String.raw`\s*[,→>-]+\s*`)));
  for (const s of laterSteps) {
    patterns.push(new RegExp(String.raw`\bmid\s*(is\s*|=\s*|becomes\s*)?${s.mid}\b`, 'i'));
    patterns.push(new RegExp(String.raw`\barray\s*\[\s*${s.mid}\s*\]`, 'i'));
    // Later mid values give the path away, unless they could be confused with an index.
    if (s.value !== problem.target && s.value >= problem.array.length) patterns.push(new RegExp(String.raw`\b${s.value}\b`));
    // Boundary updates after the first comparison belong to the answer, not to a hint.
    if (s.decision === 'go-left') patterns.push(new RegExp(String.raw`\bhigh\s*(=|becomes|is|to)\s*${s.nextHigh}\b`, 'i'));
    if (s.decision === 'go-right') patterns.push(new RegExp(String.raw`\blow\s*(=|becomes|is|to)\s*${s.nextLow}\b`, 'i'));
  }
  if (trace.found) {
    patterns.push(new RegExp(String.raw`\bindex\s*(is\s*|=\s*|of\s*|:\s*)?${trace.index}\b`, 'i'));
    patterns.push(new RegExp(String.raw`\bat\s+position\s*${trace.index}\b`, 'i'));
  } else {
    patterns.push(/-1\b/, /\bnot (present|found|in the array)\b/i, /\babsent\b/i, /\bdoes(n'?t| not) exist\b/i);
  }
  return patterns;
}

const cache = new Map();

/** True when a hint, clarification or encouragement would give away the answer. */
export function leaksAnswer(text, problem = getProblem()) {
  if (!cache.has(problem.id)) cache.set(problem.id, leakPatterns(problem));
  return cache.get(problem.id).some((p) => p.test(String(text)));
}

/** A clarifying question must be neutral: no digits, no formula, no direction. */
export function isNeutralQuestion(text) {
  const t = String(text);
  if (/\d/.test(t)) return false;
  if (/\b(floor|mid\s*=|low\s*=|high\s*=|left half|right half|greater|smaller)\b/i.test(t)) return false;
  return t.includes('?');
}

/** Removes markup a model might add, and caps length. Rendered as text, never HTML. */
export function cleanText(text, max = 900) {
  return String(text ?? '')
    .replace(/[#*_`]{1,3}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}
