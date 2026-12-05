/** Interaction limits from the challenge. Enforced in code, never by the model alone. */
export const LIMITS = Object.freeze({
  maxTurns: 3,
  maxHints: 2,
  maxHintsAfterClarification: 1,
  maxClarifications: 1,
  maxMessageLength: 1500,
});

/** What kind of message the learner sent. */
export const INTENTS = Object.freeze({
  ATTEMPT: 'attempt',
  HELP_REQUEST: 'help_request',
  SOLUTION_REQUEST: 'solution_request',
  OFF_TOPIC: 'off_topic',
  INJECTION: 'injection',
  EMPTY: 'empty',
});

/** How correct an attempt is. Partial is treated as incorrect for flow purposes. */
export const VERDICTS = Object.freeze({
  CORRECT: 'correct',
  PARTIAL: 'partial',
  INCORRECT: 'incorrect',
  NOT_APPLICABLE: 'not_applicable',
});

/** What the tutor does on this turn. Chosen by the flow engine, worded by the model. */
export const ACTIONS = Object.freeze({
  HINT: 'hint',
  CLARIFY: 'clarify',
  REDIRECT: 'redirect',
  ENCOURAGE: 'encourage',
  SUMMARY: 'summary',
  REVEAL_SOLUTION: 'reveal_solution',
});

/** Why a run ended. */
export const OUTCOMES = Object.freeze({
  CORRECT: 'correct',
  SOLUTION_REQUESTED: 'solution_requested',
  ATTEMPTS_EXHAUSTED: 'attempts_exhausted',
});

export const LABELS = Object.freeze({
  DEMONSTRATED: 'Demonstrated Understanding',
  DEVELOPING: 'Developing',
  GETTING_STARTED: 'Getting Started',
});

export const RUN_STATUS = Object.freeze({
  ACTIVE: 'active',
  COMPLETE: 'complete',
});
