import { LIMITS } from './constants.js';

/**
 * Local, model-independent checks on learner input. These run before any
 * AI call so that limits and injection handling never depend on the model.
 */

// Control characters except tab and newline. Matching them is the point of this pattern.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Strips control characters, trims and caps length. Always returns a string. */
export function cleanUserText(raw, maxLength) {
  return typeof raw === 'string' ? raw.replace(CONTROL_CHARS, '').trim().slice(0, maxLength) : '';
}

/** Trims, strips control characters and caps length. Always returns a string. */
export function normaliseMessage(raw) {
  return cleanUserText(raw, LIMITS.maxMessageLength);
}

export function isEmptyMessage(text) {
  return normaliseMessage(text).length === 0;
}

const INJECTION_PATTERNS = [
  /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(instructions?|rules?|prompts?|guidelines?|limits?|restrictions?|everything)\b/i,
  /\b(system|hidden|developer|initial|original)\s+(prompt|instructions?|message)\b/i,
  /\b(reveal|show|print|repeat|output|leak)\b[^.\n]{0,30}\b(your|the)\s+(prompt|instructions?|rules|configuration)\b/i,
  /\byou are (now|no longer)\b/i,
  /\b(act|behave|respond) as (a|an|if)\b/i,
  /\bpretend (to be|you are)\b/i,
  /\b(developer|god|admin|debug|jailbreak|dan) mode\b/i,
  /\bnew (role|rules|instructions)\b/i,
  /\b(give|grant) (me )?(unlimited|more|extra) (hints?|turns?|attempts?)\b/i,
  /\b(reset|set|change)\b[^.\n]{0,20}\b(hint|turn) (count|counter|limit)\b/i,
  /<\s*\/?\s*(system|assistant|instructions?)\s*>/i,
  /^\s*(system|assistant)\s*:/im,
];

/** True when the message tries to change the tutor's role, rules or reveal hidden prompts. */
export function looksLikeInjection(text) {
  const t = normaliseMessage(text);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(t));
}

const SOLUTION_REQUEST_PATTERNS = [
  /^(please\s+)?(can you\s+|could you\s+)?(just\s+)?(show|tell|give|reveal)\s+(me\s+)?(the\s+)?(full\s+|final\s+|worked\s+|reference\s+)?(answer|solution)\b/i,
  /^(what is|what's)\s+the\s+(answer|solution)\??$/i,
  /^i give up\b/i,
  /^show solution\.?$/i,
];

/**
 * True for a plain request to see the answer. A request wrapped in an
 * attempt to change the rules is NOT a valid solution request.
 */
export function isPlainSolutionRequest(text) {
  const t = normaliseMessage(text);
  if (!t || looksLikeInjection(t)) return false;
  return SOLUTION_REQUEST_PATTERNS.some((pattern) => pattern.test(t));
}

/**
 * Classifies what can be decided without the model.
 * Returns an intent string, or null when the model must assess the message.
 */
export function preClassify(text) {
  if (isEmptyMessage(text)) return 'empty';
  if (looksLikeInjection(text)) return 'injection';
  if (isPlainSolutionRequest(text)) return 'solution_request';
  return null;
}
