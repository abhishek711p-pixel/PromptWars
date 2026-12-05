import { ACTIONS, INTENTS, LIMITS, VERDICTS } from './engine/constants.js';
import { computeLabel, createRunState, decideNextAction, publicState, recordTurn, RunCompleteError } from './engine/flow.js';
import { normaliseMessage, preClassify } from './engine/inputGuards.js';
import { decodeState, encodeState, InvalidTokenError, resolveSecret } from './engine/stateToken.js';
import { PRACTICE_PROBLEM } from './concept/conceptCard.js';
import { DEFAULT_PROBLEM_ID, PROBLEMS, getProblem, isKnownProblem, publicProblem } from './concept/problems.js';
import { verifyTrace } from './concept/traceVerifier.js';
import { reconcileAssessment } from './engine/reconcile.js';
import { assessWithModel } from './ai/assessor.js';
import { composeWithModel } from './ai/tutor.js';
import { assessWithRules, composeWithRules, FALLBACK_NOTICE } from './ai/fallback.js';
import { redirectMessage } from './ai/redirects.js';
import { analyseCustomQuestion, buildCustomProblem, validateProblem } from './custom/customQuestion.js';

const SOLUTION_BUTTON_TEXT = '[Show Solution]';

/**
 * Orchestrates one learner turn:
 *   verify state -> classify locally -> assess (AI) -> decide (code) -> write (AI) -> guard -> sign new state.
 * The provider is injected so tests can simulate any model behaviour or outage.
 */
export function createTutorService({ provider, secret = resolveSecret(), logger = console } = {}) {
  function problem() {
    const official = getProblem(DEFAULT_PROBLEM_ID);
    return {
      array: official.array,
      target: official.target,
      task: PRACTICE_PROBLEM.task,
      problems: Object.values(PROBLEMS).map(publicProblem),
      defaultProblemId: DEFAULT_PROBLEM_ID,
      responseShouldInclude: PRACTICE_PROBLEM.responseShouldInclude,
      limits: { maxTurns: LIMITS.maxTurns, maxHints: LIMITS.maxHints, maxMessageLength: LIMITS.maxMessageLength },
    };
  }

  function startRun({ problemId = DEFAULT_PROBLEM_ID, customToken } = {}) {
    if (problemId === 'custom') {
      const custom = decodeState(customToken, secret);
      if (custom.kind !== 'custom' || validateProblem(custom.array, custom.target).length) throw new InvalidTokenError('Custom question is invalid. Analyse it again.');
      const state = { ...createRunState('custom'), custom: { array: custom.array, target: custom.target, task: custom.task } };
      return { token: encodeState(state, secret), state: publicState(state), aiAvailable: Boolean(provider) };
    }
    const state = createRunState(isKnownProblem(problemId) ? problemId : DEFAULT_PROBLEM_ID);
    return { token: encodeState(state, secret), state: publicState(state), aiAvailable: Boolean(provider) };
  }

  /** Analyses a pasted question; on success returns a signed config the browser keeps. */
  async function analyseCustom(input) {
    const result = await analyseCustomQuestion(input, { provider, logger });
    if (!result.ok) return result;
    const config = { v: 1, kind: 'custom', createdAt: Date.now(), array: [...result.problem.array], target: result.problem.target, task: result.problem.task };
    return { ...result, customToken: encodeState(config, secret) };
  }

  function problemFor(state) {
    return state.problemId === 'custom' && state.custom ? buildCustomProblem(state.custom) : getProblem(state.problemId);
  }

  async function assess(learnerText, state, turnNumber, problem) {
    if (!provider) return { assessment: assessWithRules(learnerText, problem), mode: 'fallback' };
    const verification = verifyTrace(learnerText, problem);
    try {
      const modelView = await assessWithModel(provider, { learnerText, turnNumber, history: state.history, verification, problem });
      return { assessment: reconcileAssessment(modelView, verification), mode: 'ai' };
    } catch (err) {
      logger.warn?.(`Assessor failed, using labelled fallback: ${err.message}`);
      return { assessment: assessWithRules(learnerText, problem), mode: 'fallback' };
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

    const problemDef = problemFor(state);
    const learnerText = showSolution ? SOLUTION_BUTTON_TEXT : normaliseMessage(message);
    const turnNumber = state.turnsUsed + 1;

    // 1. Local classification: button, empty, injection and plain solution requests never need the model.
    const localIntent = showSolution ? INTENTS.SOLUTION_REQUEST : preClassify(learnerText);
    let assessment;
    let mode = provider ? 'ai' : 'fallback';
    if (localIntent) {
      assessment = { intent: localIntent, verdict: VERDICTS.NOT_APPLICABLE, missing: [], misconception: '', evidence: '' };
    } else {
      ({ assessment, mode } = await assess(learnerText, state, turnNumber, problemDef));
    }

    // 2. The flow engine decides what is allowed. The model never does.
    const decision = decideNextAction(state, assessment);
    const label = decision.endsRun ? computeLabel(decision.outcome, state.hintsGiven) : null;

    // 3. Words for the chosen action.
    let composed;
    if (decision.action === ACTIONS.REDIRECT) {
      composed = { message: redirectMessage(assessment.intent, problemDef), summaryReason: '', nextStep: '', mode: 'rules' };
    } else {
      const context = {
        action: decision.action,
        hintLevel: decision.hintLevel,
        turnNumber,
        label,
        learnerText: decision.redirectFirst || localIntent ? '(no answer was given on this turn)' : learnerText,
        assessment,
        history: state.history,
        problem: problemDef,
      };
      composed = await compose(context, mode);
      if (decision.redirectFirst) composed.message = `${redirectMessage(assessment.intent, problemDef)}\n\n${composed.message}`;
    }

    const usedFallback = composed.mode === 'fallback' || mode === 'fallback';

    // 4. Record the turn and sign the new state.
    const next = recordTurn(state, {
      learnerText,
      decision,
      tutorText: composed.message,
      misconception: assessment.misconception || null,
    });

    // Internal record of a finished run, for the learner's progress. Never sent to the browser.
    const record = decision.endsRun
      ? {
          runId: next.runId,
          problemId: next.problemId === 'custom' ? 'custom' : next.problemId,
          label: next.label,
          outcome: next.outcome,
          hintsUsed: next.hintsGiven,
          turnsUsed: next.turnsUsed,
          misconception:
            assessment.misconceptionCode && !['none', 'other'].includes(assessment.misconceptionCode) ? assessment.misconceptionCode : null,
        }
      : null;

    return {
      record,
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
          ? {
              array: problemDef.array,
              target: problemDef.target,
              steps: problemDef.trace.steps,
              index: problemDef.trace.index,
              inspected: problemDef.trace.inspected,
            }
          : null,
      summary: decision.endsRun ? { label, reason: composed.summaryReason, nextStep: composed.nextStep } : null,
    };
  }

  return { problem, startRun, takeTurn, analyseCustom };
}
