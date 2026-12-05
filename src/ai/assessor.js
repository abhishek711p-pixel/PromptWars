import { INTENTS, VERDICTS } from '../engine/constants.js';
import { ProviderError, parseModelJson } from './providers.js';
import { assessorSystem, MISCONCEPTION_CODES, buildAssessorUser } from './prompts.js';

const CHECKPOINT_KEYS = ['initialBounds', 'midSequence', 'boundUpdates', 'finalIndex', 'inspectedCount'];
const VALID_INTENTS = new Set(Object.values(INTENTS));
const VALID_VERDICTS = new Set(Object.values(VERDICTS));

const clip = (value, max = 240) => (typeof value === 'string' ? value.slice(0, max) : '');

/**
 * Validates and normalises the model's assessment. The application, not the
 * model, has the final say: a "correct" verdict is only accepted when every
 * answer checkpoint is true, so the model cannot wave through a partial answer.
 */
export function normaliseAssessment(raw) {
  if (!raw || typeof raw !== 'object') throw new ProviderError('Assessment is not an object');

  const intent = VALID_INTENTS.has(raw.intent) ? raw.intent : null;
  if (!intent) throw new ProviderError('Assessment has an invalid intent');

  const checkpoints = Object.fromEntries(CHECKPOINT_KEYS.map((k) => [k, raw.checkpoints?.[k] === true]));
  const allCheckpoints = CHECKPOINT_KEYS.every((k) => checkpoints[k]);

  let verdict = VALID_VERDICTS.has(raw.verdict) ? raw.verdict : VERDICTS.INCORRECT;
  if (intent !== INTENTS.ATTEMPT) verdict = VERDICTS.NOT_APPLICABLE;
  else if (verdict === VERDICTS.CORRECT && !allCheckpoints) verdict = VERDICTS.PARTIAL;
  else if (verdict === VERDICTS.NOT_APPLICABLE) verdict = VERDICTS.INCORRECT;

  const missing = Array.isArray(raw.missing)
    ? raw.missing.filter((m) => CHECKPOINT_KEYS.includes(m))
    : CHECKPOINT_KEYS.filter((k) => !checkpoints[k]);

  return {
    intent,
    verdict,
    checkpoints,
    misconceptionCode: MISCONCEPTION_CODES.includes(raw.misconception_code) ? raw.misconception_code : 'other',
    misconception: clip(raw.misconception),
    missing: verdict === VERDICTS.CORRECT ? [] : missing,
    evidence: clip(raw.evidence),
    needsClarification: intent === INTENTS.ATTEMPT && raw.needs_clarification === true,
  };
}

/** Asks the model to assess the learner's message. Retries once on malformed output. */
export async function assessWithModel(provider, { learnerText, turnNumber, history, verification, problem }) {
  const request = {
    system: assessorSystem(problem),
    user: buildAssessorUser({ learnerText, turnNumber, history, verification }),
    temperature: 0,
  };

  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { text, model } = await provider.generate(request);
      return { ...normaliseAssessment(parseModelJson(text)), model };
    } catch (err) {
      lastError = err;
      if (err instanceof ProviderError && err.status) break; // HTTP failure: chain already tried every model
    }
  }
  throw lastError;
}
