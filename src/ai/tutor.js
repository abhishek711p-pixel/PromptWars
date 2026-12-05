import { ACTIONS } from '../engine/constants.js';
import { ProviderError, parseModelJson } from './providers.js';
import { tutorSystem, buildTutorUser } from './prompts.js';
import { cleanText, isNeutralQuestion, leaksAnswer } from './guards.js';
import { composeWithRules } from './fallback.js';

const GUARDED_ACTIONS = new Set([ACTIONS.HINT, ACTIONS.CLARIFY, ACTIONS.ENCOURAGE]);

function passesGuards(action, message, problem) {
  if (!message) return false;
  if (GUARDED_ACTIONS.has(action) && leaksAnswer(message, problem)) return false;
  if (action === ACTIONS.CLARIFY && !isNeutralQuestion(message)) return false;
  return true;
}

/**
 * Asks the model to write the message for the chosen action. If the output
 * leaks the answer or breaks neutrality twice, a safe pre-written message is
 * used instead (marked as guarded, not as a provider failure).
 */
export async function composeWithModel(provider, context) {
  const request = { system: tutorSystem(context.problem), user: buildTutorUser(context), temperature: 0.4 };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { text, model } = await provider.generate(request);
    let parsed;
    try {
      parsed = parseModelJson(text);
    } catch (err) {
      if (attempt === 1) throw err;
      continue;
    }
    const message = cleanText(parsed.message);
    if (passesGuards(context.action, message, context.problem)) {
      return {
        message,
        summaryReason: cleanText(parsed.summary_reason, 400),
        nextStep: cleanText(parsed.next_step, 400),
        model,
        guarded: false,
      };
    }
  }

  const safe = composeWithRules(context);
  return { ...safe, model: 'guard', guarded: true };
}

export { ProviderError };
