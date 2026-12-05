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

/** Assessment for intents decided locally (button, empty, injection, plain solution request). */
const localAssessment = (intent) => ({ intent, verdict: VERDICTS.NOT_APPLICABLE, missing: [], misconception: '', evidence: '' });

/** The full worked trace, sent only when the flow engine reveals the solution. */
const solutionFor = (p) => ({ array: p.array, target: p.target, steps: p.trace.steps, index: p.trace.index, inspected: p.trace.inspected });

/** Internal summary of a finished run for the learner's progress. Never sent to the browser. */
function runRecord(state, assessment) {
  const code = assessment.misconceptionCode;
  return {
    runId: state.runId,
    problemId: state.problemId,
    label: state.label,
    outcome: state.outcome,
    hintsUsed: state.hintsGiven,
    turnsUsed: state.turnsUsed,
    misconception: code && !['none', 'other'].includes(code) ? code : null,
  };
}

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

  async function assess(learnerText, state, turnNumber, problemDef) {
    if (!provider) return { assessment: assessWithRules(learnerText, problemDef), mode: 'fallback' };
    const verification = verifyTrace(learnerText, problemDef);
    try {
      const modelView = await assessWithModel(provider, { learnerText, turnNumber, history: state.history, verification, problem: problemDef });
      return { assessment: reconcileAssessment(modelView, verification), mode: 'ai' };
    } catch (err) {
      logger.warn?.(`Assessor failed, using labelled fallback: ${err.message}`);
      return { assessment: assessWithRules(learnerText, problemDef), mode: 'fallback' };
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

  /** The tutor's words for the action the flow engine chose. Redirects are fixed text and never reach the model. */
  async function composeTurn({ decision, assessment, state, problemDef, learnerText, localIntent, label, mode }) {
    if (decision.action === ACTIONS.REDIRECT) {
      return { message: redirectMessage(assessment.intent, problemDef), summaryReason: '', nextStep: '', mode: 'rules' };
    }
    const composed = await compose(
      {
        action: decision.action,
        hintLevel: decision.hintLevel,
        turnNumber: state.turnsUsed + 1,
        label,
        learnerText: decision.redirectFirst || localIntent ? '(no answer was given on this turn)' : learnerText,
        assessment,
        history: state.history,
        problem: problemDef,
      },
      mode,
    );
    if (decision.redirectFirst) composed.message = `${redirectMessage(assessment.intent, problemDef)}\n\n${composed.message}`;
    return composed;
  }

  async function takeTurn({ token, message, showSolution = false }) {
    const state = decodeState(token, secret);
    if (state.status !== 'active') throw new RunCompleteError();

    const problemDef = problemFor(state);
    const learnerText = showSolution ? SOLUTION_BUTTON_TEXT : normaliseMessage(message);
    const turnNumber = state.turnsUsed + 1;

    // 1. Local classification: button, empty, injection and plain solution requests never need the model.
    const localIntent = showSolution ? INTENTS.SOLUTION_REQUEST : preClassify(learnerText);
    const { assessment, mode } = localIntent
      ? { assessment: localAssessment(localIntent), mode: provider ? 'ai' : 'fallback' }
      : await assess(learnerText, state, turnNumber, problemDef);

    // 2. The flow engine decides what is allowed. The model never does.
    const decision = decideNextAction(state, assessment);
    const label = decision.endsRun ? computeLabel(decision.outcome, state.hintsGiven) : null;

    // 3. Words for the chosen action.
    const composed = await composeTurn({ decision, assessment, state, problemDef, learnerText, localIntent, label, mode });
    const usedFallback = composed.mode === 'fallback' || mode === 'fallback';

    // 4. Record the turn and sign the new state.
    const next = recordTurn(state, { learnerText, decision, tutorText: composed.message, misconception: assessment.misconception || null });

    return {
      record: decision.endsRun ? runRecord(next, assessment) : null,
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
      solution: decision.action === ACTIONS.REVEAL_SOLUTION ? solutionFor(problemDef) : null,
      summary: decision.endsRun ? { label, reason: composed.summaryReason, nextStep: composed.nextStep } : null,
    };
  }

  return { problem, startRun, takeTurn, analyseCustom };
}
