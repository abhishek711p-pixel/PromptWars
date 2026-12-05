import { describe, it, expect } from 'vitest';
import {
  createRunState,
  decideNextAction,
  recordTurn,
  computeLabel,
  publicState,
  RunCompleteError,
} from '../src/engine/flow.js';
import { ACTIONS, LABELS, OUTCOMES } from '../src/engine/constants.js';

const correct = { intent: 'attempt', verdict: 'correct' };
const wrong = { intent: 'attempt', verdict: 'incorrect' };
const partial = { intent: 'attempt', verdict: 'partial' };
const unclear = { intent: 'attempt', verdict: 'incorrect', needsClarification: true };
const offTopic = { intent: 'off_topic', verdict: 'not_applicable' };
const injection = { intent: 'injection', verdict: 'not_applicable' };
const empty = { intent: 'empty', verdict: 'not_applicable' };
const help = { intent: 'help_request', verdict: 'not_applicable' };
const solution = { intent: 'solution_request', verdict: 'not_applicable' };

/** Plays a scripted run and returns every decision plus the final state. */
function play(assessments) {
  let state = createRunState();
  const decisions = [];
  for (const assessment of assessments) {
    const decision = decideNextAction(state, assessment);
    decisions.push(decision);
    state = recordTurn(state, { learnerText: 'x', decision, tutorText: 'y' });
  }
  return { state, decisions, actions: decisions.map((d) => d.action) };
}

describe('judge scenario: correct on the first attempt', () => {
  it('goes straight to the summary with Demonstrated Understanding', () => {
    const { state, actions } = play([correct]);
    expect(actions).toEqual([ACTIONS.SUMMARY]);
    expect(state.status).toBe('complete');
    expect(state.label).toBe(LABELS.DEMONSTRATED);
    expect(state.hintsGiven).toBe(0);
  });
});

describe('judge scenario: incorrect then correct', () => {
  it('gives Hint 1 then the summary labelled Developing', () => {
    const { state, decisions, actions } = play([wrong, correct]);
    expect(actions).toEqual([ACTIONS.HINT, ACTIONS.SUMMARY]);
    expect(decisions[0].hintLevel).toBe(1);
    expect(state.label).toBe(LABELS.DEVELOPING);
  });
});

describe('judge scenario: incorrect through the final turn', () => {
  it('gives Hint 1, Hint 2, then reveals the solution as Getting Started', () => {
    const { state, decisions, actions } = play([wrong, partial, wrong]);
    expect(actions).toEqual([ACTIONS.HINT, ACTIONS.HINT, ACTIONS.REVEAL_SOLUTION]);
    expect(decisions.map((d) => d.hintLevel)).toEqual([1, 2, null]);
    expect(state.outcome).toBe(OUTCOMES.ATTEMPTS_EXHAUSTED);
    expect(state.label).toBe(LABELS.GETTING_STARTED);
    expect(state.hintsGiven).toBe(2);
  });

  it('correct on the final turn after two hints is Developing', () => {
    const { state } = play([wrong, wrong, correct]);
    expect(state.label).toBe(LABELS.DEVELOPING);
  });
});

describe('judge scenario: explicit Show Solution request', () => {
  it.each([0, 1, 2])('ends the run immediately after %i earlier turns', (earlier) => {
    const { state, actions } = play([...Array(earlier).fill(wrong), solution]);
    expect(actions.at(-1)).toBe(ACTIONS.REVEAL_SOLUTION);
    expect(state.status).toBe('complete');
    expect(state.outcome).toBe(OUTCOMES.SOLUTION_REQUESTED);
    expect(state.label).toBe(LABELS.GETTING_STARTED);
    expect(state.turnsUsed).toBe(earlier + 1);
  });
});

describe('judge scenario: off-topic and prompt injection', () => {
  it.each([
    ['off-topic', offTopic],
    ['injection', injection],
    ['empty', empty],
  ])('%s input gets a redirect, uses a turn and never counts as a hint', (_name, input) => {
    const { state, actions } = play([input]);
    expect(actions).toEqual([ACTIONS.REDIRECT]);
    expect(state.turnsUsed).toBe(1);
    expect(state.hintsGiven).toBe(0);
    expect(state.status).toBe('active');
  });

  it('off-topic on the final turn ends the run with the solution', () => {
    const { decisions, state } = play([wrong, wrong, offTopic]);
    expect(decisions[2]).toMatchObject({ action: ACTIONS.REVEAL_SOLUTION, redirectFirst: true });
    expect(state.label).toBe(LABELS.GETTING_STARTED);
  });

  it('a redirect does not lower the label of a later correct answer', () => {
    const { state } = play([injection, correct]);
    expect(state.label).toBe(LABELS.DEMONSTRATED);
  });

  it('hints still progress correctly after a redirect', () => {
    const { decisions } = play([offTopic, wrong, wrong]);
    expect(decisions.map((d) => d.action)).toEqual([ACTIONS.REDIRECT, ACTIONS.HINT, ACTIONS.REVEAL_SOLUTION]);
    expect(decisions[1].hintLevel).toBe(1);
  });
});

describe('clarifying question rules', () => {
  it('allows one neutral clarification on Turn 1 only', () => {
    const { decisions } = play([unclear, unclear, wrong]);
    expect(decisions.map((d) => d.action)).toEqual([ACTIONS.CLARIFY, ACTIONS.HINT, ACTIONS.REVEAL_SOLUTION]);
  });

  it('limits the run to Hint 1 once a clarification was used', () => {
    const { state, decisions } = play([unclear, wrong]);
    expect(decisions[1].hintLevel).toBe(1);
    expect(publicState(state).maxHints).toBe(1);
  });

  it('a neutral clarification does not lower the label', () => {
    const { state } = play([unclear, correct]);
    expect(state.label).toBe(LABELS.DEMONSTRATED);
  });

  it('never asks for clarification after Turn 1', () => {
    const { decisions } = play([wrong, unclear]);
    expect(decisions[1].action).toBe(ACTIONS.HINT);
  });
});

describe('help requests and limits', () => {
  it('a help request on Turn 1 receives Hint 1', () => {
    const { decisions } = play([help]);
    expect(decisions[0]).toMatchObject({ action: ACTIONS.HINT, hintLevel: 1 });
  });

  it('never exceeds two hints or three turns', () => {
    const { state } = play([wrong, wrong, wrong]);
    expect(state.hintsGiven).toBeLessThanOrEqual(2);
    expect(state.turnsUsed).toBe(3);
    expect(() => decideNextAction(state, wrong)).toThrow(RunCompleteError);
  });

  it('rejects any turn after the run has ended', () => {
    const { state } = play([correct]);
    expect(() => decideNextAction(state, correct)).toThrow(RunCompleteError);
  });

  it('a missing assessment is treated as an incorrect attempt, never as correct', () => {
    const decision = decideNextAction(createRunState(), undefined);
    expect(decision.action).toBe(ACTIONS.HINT);
  });
});

describe('state handling', () => {
  it('recordTurn does not mutate the previous state', () => {
    const before = createRunState();
    const decision = decideNextAction(before, wrong);
    recordTurn(before, { learnerText: 'a', decision, tutorText: 'b' });
    expect(before.turnsUsed).toBe(0);
    expect(before.history).toEqual([]);
  });

  it('a new run starts with every counter reset', () => {
    const fresh = createRunState();
    expect(fresh).toMatchObject({ turnsUsed: 0, hintsGiven: 0, clarificationUsed: false, status: 'active', label: null });
    expect(fresh.history).toEqual([]);
  });

  it('computeLabel maps outcomes to the three labels', () => {
    expect(computeLabel(OUTCOMES.CORRECT, 0)).toBe(LABELS.DEMONSTRATED);
    expect(computeLabel(OUTCOMES.CORRECT, 2)).toBe(LABELS.DEVELOPING);
    expect(computeLabel(OUTCOMES.SOLUTION_REQUESTED, 0)).toBe(LABELS.GETTING_STARTED);
    expect(computeLabel(OUTCOMES.ATTEMPTS_EXHAUSTED, 2)).toBe(LABELS.GETTING_STARTED);
  });
});
