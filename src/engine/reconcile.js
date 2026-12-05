import { INTENTS, VERDICTS } from './constants.js';

/**
 * Combines the model's reading of the learner's message with the
 * deterministic trace verifier. Rules:
 *  - "correct" needs the verifier's agreement: all five checkpoints, or at
 *    least three with no contradiction (for formats the verifier cannot parse,
 *    such as tables without variable names).
 *  - A "partial" answer that the verifier finds complete and contradiction-free
 *    is upgraded, so a grading slip by the model cannot fail a correct learner.
 *  - Misconception codes from the verifier fill in when the model gives none.
 */
export function reconcileAssessment(assessment, verification) {
  if (!verification || assessment.intent !== INTENTS.ATTEMPT) return assessment;

  const noContradiction = verification.contradictions.length === 0;
  let verdict = assessment.verdict;

  if (verdict === VERDICTS.CORRECT && !(verification.allMet || (noContradiction && verification.metCount >= 3))) {
    verdict = VERDICTS.PARTIAL;
  } else if (verdict === VERDICTS.PARTIAL && verification.allMet) {
    verdict = VERDICTS.CORRECT;
  }

  const genericCode = !assessment.misconceptionCode || ['none', 'other'].includes(assessment.misconceptionCode);
  const misconceptionCode =
    verdict === VERDICTS.CORRECT
      ? 'none'
      : genericCode && verification.suspectedMisconception !== 'none'
        ? verification.suspectedMisconception
        : assessment.misconceptionCode;

  return {
    ...assessment,
    verdict,
    misconceptionCode,
    missing: verdict === VERDICTS.CORRECT ? [] : assessment.missing,
    verifiedFacts: verification.facts,
    verifierMetCount: verification.metCount,
  };
}
