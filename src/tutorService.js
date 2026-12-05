import { ACTIONS, INTENTS, LIMITS, VERDICTS } from './engine/constants.js';
import { computeLabel, createRunState, decideNextAction, publicState, recordTurn, RunCompleteError } from './engine/flow.js';
import { normaliseMessage, preClassify } from './engine/inputGuards.js';
import { decodeState, encodeState, resolveSecret } from './engine/stateToken.js';
import { PRACTICE_PROBLEM } from './concept/conceptCard.js';
import { traceBinarySearch } from './concept/binarySearch.js';
import { verifyTrace } from './concept/traceVerifier.js';
import { reconcileAssessment } from './engine/reconcile.js';
import { assessWithModel } from './ai/assessor.js';
import { composeWithModel } from './ai/tutor.js';
import { assessWithRules, composeWithRules, FALLBACK_NOTICE } from './ai/fallback.js';
import { redirectMessage } from './ai/redirects.js';

const SOLUTION_BUTTON_TEXT = '[Show Solution]';

/**
 * Orchestrates one learner turn:
 *   verify state -> classify locally -> assess (AI) -> decide (code) -> write (AI) -> guard -> sign new state.
 * The provider is injected so tests can simulate any model behaviour or outage.
 */
export function createTutorService({ provider, secret = resolveSecret(), logger = console } = {}) {
  const trace = traceBinarySearch(PRACTICE_PROBLEM.array, PRACTICE_PROBLEM.target);

  function problem() {
    return {
      array: PRACTICE_PROBLEM.array,
      target: PRACTICE_PROBLEM.target,
      task: PRACTICE_PROBLEM.task,
      responseShouldInclude: PRACTICE_PROBLEM.responseShouldInclude,
      limits: { maxTurns: LIMITS.maxTurns, maxHints: LIMITS.maxHints, maxMessageLength: LIMITS.maxMessageLength },
    };
  }

  function startRun() {
    const state = createRunState();
    return { token: encodeState(state, secret), state: publicState(state), aiAvailable: Boolean(provider) };
  }

  async function assess(learnerText, state, turnNumber) {
    if (!provider) return { assessment: assessWithRules(learnerText), mode: 'fallback' };
    const verification = verifyTrace(learnerText);
    try {
      const modelView = await assessWithModel(provider, { learnerText, turnNumber, history: state.history, verification });
      return { assessment: reconcileAssessment(modelView, verification), mode: 'ai' };
    } catch (err) {
      logger.warn?.(`Assessor failed, using labelled fallback: ${err.message}`);
      return { assessment: assessWithRules(learnerText), mode: 'fallback' };
    }
  }

  async function compose(context, mode) {
    if (mode === 'ai' && provider) {
      try {
        return { ...(await composeWithModel(provider, context)), mode: 'ai' };
      } catch (err) {
        logger.warn?.(`Tutor failed, using labelled fallback: ${err.message}`);
      }
    }
    return { ...composeWithRules(context), mode: 'fallback' };
  }

  async function takeTurn({ token, message, showSolution = false }) {
    const state = decodeState(token, secret);
    if (state.status !== 'active') throw new RunCompleteError();

    const learnerText = showSolution ? SOLUTION_BUTTON_TEXT : normaliseMessage(message);
    const turnNumber = state.turnsUsed + 1;

    // 1. Local classification: button, empty, injection and plain solution requests never need the model.
    const localIntent = showSolution ? INTENTS.SOLUTION_REQUEST : preClassify(learnerText);
    let assessment;
    let mode = provider ? 'ai' : 'fallback';
    if (localIntent) {
      assessment = { intent: localIntent, verdict: VERDICTS.NOT_APPLICABLE, missing: [], misconception: '', evidence: '' };
    } else {
      ({ assessment, mode } = await assess(learnerText, state, turnNumber));
    }

    // 2. The flow engine decides what is allowed. The model never does.
    const decision = decideNextAction(state, assessment);
    const label = decision.endsRun ? computeLabel(decision.outcome, state.hintsGiven) : null;

    // 3. Words for the chosen action.
    let composed;
    if (decision.action === ACTIONS.REDIRECT) {
      composed = { message: redirectMessage(assessment.intent), summaryReason: '', nextStep: '', mode: 'rules' };
    } else {
      const context = {
        action: decision.action,
        hintLevel: decision.hintLevel,
        turnNumber,
        label,
        learnerText: decision.redirectFirst || localIntent ? '(no answer was given on this turn)' : learnerText,
        assessment,
        history: state.history,
      };
      composed = await compose(context, mode);
      if (decision.redirectFirst) composed.message = `${redirectMessage(assessment.intent)}\n\n${composed.message}`;
    }

    const usedFallback = composed.mode === 'fallback' || mode === 'fallback';

    // 4. Record the turn and sign the new state.
    const next = recordTurn(state, {
      learnerText,
      decision,
      tutorText: composed.message,
      misconception: assessment.misconception || null,
    });

    return {
      token: encodeState(next, secret),
      state: publicState(next),
      turn: {
        number: turnNumber,
        action: decision.action,
        hintLevel: decision.hintLevel,
        message: composed.message,
        mode: usedFallback ? 'fallback' : 'ai',
        notice: usedFallback ? FALLBACK_NOTICE : null,
      },
      solution:
        decision.action === ACTIONS.REVEAL_SOLUTION
          ? { array: PRACTICE_PROBLEM.array, target: PRACTICE_PROBLEM.target, steps: trace.steps, index: trace.index, inspected: trace.inspected }
          : null,
      summary: decision.endsRun ? { label, reason: composed.summaryReason, nextStep: composed.nextStep } : null,
    };
  }

  return { problem, startRun, takeTurn };
}
