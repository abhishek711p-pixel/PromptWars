/**
 * Output guards. Even a well-prompted model can slip, so every message that
 * is not allowed to contain the answer is checked before it reaches the learner.
 */

const ANSWER_LEAK_PATTERNS = [
  /\bindex\s*(is\s*|=\s*|of\s*|:\s*)?5\b/i,
  /\bfound\s+at\b/i,
  /\bat\s+position\s*5\b/i,
  /\b4\s*[,→>-]+\s*6\s*[,→>-]+\s*5\b/,
  /\bmid\s*(is\s*|=\s*|becomes\s*)?(5|6)\b/i,
  /\barray\s*\[\s*(5|6)\s*\]/i,
  /\b(3|three)\s+(middle\s+)?(elements?|mids?|comparisons?|iterations?)\b/i,
  /\bhigh\s*(=|becomes|is)\s*5\b/i,
  /\b(38)\b/,
];

/** True when a hint, clarification or redirect would give away the answer. */
export function leaksAnswer(text) {
  return ANSWER_LEAK_PATTERNS.some((p) => p.test(String(text)));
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
