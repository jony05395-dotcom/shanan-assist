/**
 * Utilities for identifying unresolved scoring items.
 * "Unresolved" = no valid final Professional decision, regardless of cause.
 */

/**
 * A valid final Professional decision exists when:
 * - ScoringReview is Accepted or Overridden
 * - OR ScoringReview is HumanDecisionRequired with a final_score set
 */
export function hasValidFinalDecision(review) {
  if (!review) return false;
  if (review.review_status === 'Accepted') return true;
  if (review.review_status === 'Overridden') return true;
  if (review.review_status === 'HumanDecisionRequired' && review.final_score) return true;
  // Pending review with a saved final_score = manual override that wasn't fully committed
  if (review.review_status === 'Pending' && review.final_score) return true;
  return false;
}

/**
 * A valid system proposal exists when AI/deterministic produced a usable result.
 */
export function hasValidProposal(scoring, isBlankByText) {
  if (!scoring) return false;
  if (scoring.status === 'Failed') return false;
  if (!scoring.proposed_score) return false;
  const hasConflict =
    (!isBlankByText && scoring.proposed_score === 'R1') ||
    (isBlankByText && scoring.proposed_score && scoring.proposed_score !== 'R1');
  return !hasConflict;
}

/**
 * Return a clear Hebrew reason label for why this item is unresolved.
 */
export function getUnresolvedReason(scoring, isBlankByText) {
  if (!scoring) return 'לא נוצרה הצעת מערכת';
  if (scoring.status === 'Failed') return 'כשל טכני';
  if (!scoring.proposed_score) {
    if (scoring.proposal_source === 'HumanOnly') return 'נדרש ציינון ידני';
    return 'לא נוצרה הצעת מערכת';
  }
  const hasConflict =
    (!isBlankByText && scoring.proposed_score === 'R1') ||
    (isBlankByText && scoring.proposed_score && scoring.proposed_score !== 'R1');
  if (hasConflict) return 'סתירה בין כללים';
  if (scoring.confidence === 'Low') return 'ביטחון נמוך';
  if (scoring.pathology_flag && scoring.requires_human_review) return 'נדרש עיון בטיחותי';
  if (scoring.requires_human_review) return 'עמימות מקצועית';
  if (!scoring.explanation || !scoring.evidence_quote) return 'פלט לא תקין';
  return 'עמימות מקצועית';
}

/**
 * Get all items without a valid final Professional decision.
 */
export function getUnresolvedItems(testItems, scoringByItem, reviewByItem) {
  return testItems.filter(ti => !hasValidFinalDecision(reviewByItem[ti.item_number]));
}