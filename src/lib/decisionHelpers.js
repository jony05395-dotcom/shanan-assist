/**
 * Shared authoritative-final-decision helpers.
 *
 * Single source of truth for: "does this ScoringReview record represent a
 * completed Professional decision that downstream stages may rely on?"
 *
 * Rules (in priority order):
 *  1. review_status is Accepted / Overridden / HumanDecisionRequired AND final_score is a valid canonical value.
 *  2. review_status is Pending AND final_score is valid — legacy / repaired record.
 *  3. HumanOnly AIScoring (proposal_source='HumanOnly') with a valid proposed_score that was
 *     promoted into a ScoringReview already counts under rule 1 or 2 above.
 *
 * TechnicalFailure AIScoring records do NOT affect this decision — they concern
 * the AI side only.  A finalized human decision overrides any AI failure.
 */

const CANONICAL_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];

/**
 * Returns true when a ScoringReview record contains a valid authoritative
 * Professional final decision, regardless of the AI side.
 *
 * @param {object|null|undefined} review — ScoringReview entity record
 * @returns {boolean}
 */
export function hasAuthoritativeFinalDecision(review) {
  if (!review) return false;

  // final_score must be a known canonical value
  const score = review.final_score;
  if (!score || !CANONICAL_SCORES.includes(String(score).trim())) return false;

  // Any of these statuses with a valid score = finalized Professional decision
  const status = review.review_status;
  return (
    status === 'Accepted' ||
    status === 'Overridden' ||
    status === 'HumanDecisionRequired' ||
    status === 'Pending'   // legacy or repair-promoted records
  );
}

/**
 * Convenience: given an array of ScoringReview records, return only those
 * with a valid authoritative final decision.
 */
export function filterFinalizedReviews(reviews) {
  return (reviews || []).filter(hasAuthoritativeFinalDecision);
}

/**
 * Given a review, return the best available final score (human side).
 * Falls back to aiScoring.proposed_score when review_status===Accepted and
 * final_score was never explicitly copied (legacy records).
 */
export function resolveFinalScore(review, aiScoring) {
  if (!review) return null;
  if (hasAuthoritativeFinalDecision(review)) return review.final_score;
  // Fallback: Accepted without explicit final_score copy (old records)
  if (
    review.review_status === 'Accepted' &&
    aiScoring?.status !== 'Failed' &&
    aiScoring?.proposed_score &&
    CANONICAL_SCORES.includes(aiScoring.proposed_score)
  ) {
    return aiScoring.proposed_score;
  }
  return null;
}

export { CANONICAL_SCORES };