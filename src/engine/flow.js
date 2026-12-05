import { randomUUID } from 'node:crypto';
import { ACTIONS, INTENTS, LABELS, LIMITS, OUTCOMES, RUN_STATUS, VERDICTS } from './constants.js';

/**
 * The tutoring flow engine. Pure functions only: given the run state and an
 * assessment of the learner's message, it decides what the tutor is allowed
 * to do. The model never decides flow; it only writes the words for the
 * action chosen here.
 */

export class RunCompleteError extends Error {
  constructor() {
    super('This run has ended. Start a new run to try again.');
    this.name = 'RunCompleteError';
  }
}

export function createRunState(problemId = 'official') {
  return {
    v: 1,
    runId: randomUUID(),
    problemId,
    turnsUsed: 0,
    hintsGiven: 0,
    clarificationUsed: false,
    status: RUN_STATUS.ACTIVE,
    outcome: null,
    label: null,
    history: [],
    createdAt: Date.now(),
  };
}

/** If a clarifying question was used, only Hint 1 may be given in the run. */
export function allowedHints(state) {
  return state.clarificationUsed ? LIMITS.maxHintsAfterClarification : LIMITS.maxHints;
}

const NON_ATTEMPT_INTENTS = new Set([INTENTS.EMPTY, INTENTS.OFF_TOPIC, INTENTS.INJECTION]);

/**
 * Decides the tutor action for the learner's next turn.
 *
 * @param {object} state Current run state.
 * @param {{ intent: string, verdict?: string, needsClarification?: boolean }} assessment
 * @returns {{ action: string, turnNumber: number, hintLevel: number|null, endsRun: boolean, outcome: string|null, redirectFirst: boolean }}
 */
// This is the problem statement's rule table, written as one flat list of early
// returns in priority order; splitting it would hide the order that matters.
// eslint-disable-next-line complexity
export function decideNextAction(state, assessment) {
  if (state.status !== RUN_STATUS.ACTIVE || state.turnsUsed >= LIMITS.maxTurns) {
    throw new RunCompleteError();
  }

  const turnNumber = state.turnsUsed + 1;
  const isFinalTurn = turnNumber === LIMITS.maxTurns;
  const intent = assessment?.intent ?? INTENTS.ATTEMPT;
  const verdict = assessment?.verdict ?? VERDICTS.INCORRECT;

  const result = (action, extra = {}) => ({
    action,
    turnNumber,
    hintLevel: null,
    endsRun: false,
    outcome: null,
    redirectFirst: false,
    ...extra,
  });

  const revealSolution = (outcome, redirectFirst = false) =>
    result(ACTIONS.REVEAL_SOLUTION, { endsRun: true, outcome, redirectFirst });

  // A plain request for the answer ends the run immediately on any turn.
  if (intent === INTENTS.SOLUTION_REQUEST) {
    return revealSolution(OUTCOMES.SOLUTION_REQUESTED);
  }

  // Empty, off-topic and injection messages consume a turn but never earn a hint.
  if (NON_ATTEMPT_INTENTS.has(intent)) {
    return isFinalTurn ? revealSolution(OUTCOMES.ATTEMPTS_EXHAUSTED, true) : result(ACTIONS.REDIRECT);
  }

  if (intent === INTENTS.ATTEMPT && verdict === VERDICTS.CORRECT) {
    return result(ACTIONS.SUMMARY, { endsRun: true, outcome: OUTCOMES.CORRECT });
  }

  // Incorrect, partial, or a request for help.
  if (isFinalTurn) {
    return revealSolution(OUTCOMES.ATTEMPTS_EXHAUSTED);
  }

  if (turnNumber === 1 && assessment?.needsClarification && !state.clarificationUsed) {
    return result(ACTIONS.CLARIFY);
  }

  if (state.hintsGiven < allowedHints(state)) {
    return result(ACTIONS.HINT, { hintLevel: state.hintsGiven + 1 });
  }

  // No hint budget left before the final turn: invite another attempt without a clue.
  return result(ACTIONS.ENCOURAGE);
}

/** Understanding label, decided by the application from observed behaviour. */
export function computeLabel(outcome, hintsGiven) {
  if (outcome === OUTCOMES.CORRECT) {
    return hintsGiven === 0 ? LABELS.DEMONSTRATED : LABELS.DEVELOPING;
  }
  return LABELS.GETTING_STARTED;
}

/**
 * Returns a new state with the turn recorded. Never mutates the input.
 */
export function recordTurn(state, { learnerText, decision, tutorText, misconception = null }) {
  const hintsGiven = decision.action === ACTIONS.HINT ? state.hintsGiven + 1 : state.hintsGiven;
  const clarificationUsed = state.clarificationUsed || decision.action === ACTIONS.CLARIFY;
  const status = decision.endsRun ? RUN_STATUS.COMPLETE : RUN_STATUS.ACTIVE;
  const outcome = decision.endsRun ? decision.outcome : null;

  return {
    ...state,
    turnsUsed: decision.turnNumber,
    hintsGiven,
    clarificationUsed,
    status,
    outcome,
    label: decision.endsRun ? computeLabel(outcome, hintsGiven) : null,
    history: [
      ...state.history,
      { role: 'learner', text: learnerText, turn: decision.turnNumber },
      {
        role: 'tutor',
        text: tutorText,
        turn: decision.turnNumber,
        action: decision.action,
        hintLevel: decision.hintLevel,
        misconception,
      },
    ],
  };
}

/** Public view of the run state for the client: counters only, no internals. */
export function publicState(state) {
  return {
    turnsUsed: state.turnsUsed,
    maxTurns: LIMITS.maxTurns,
    hintsGiven: state.hintsGiven,
    maxHints: allowedHints(state),
    clarificationUsed: state.clarificationUsed,
    status: state.status,
    label: state.label,
    problemId: state.problemId ?? 'official',
  };
}
