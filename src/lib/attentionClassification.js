/**
 * Deterministic attention classification for professional scoring review.
 * No AI calls. Classifies each item into QuickApproval / NeedsReview / RequiresDecision.
 *
 * QuickApproval: low-risk, valid, complete proposal from a trusted source
 * NeedsReview:   valid but should be inspected (medium confidence, US result, flags, etc.)
 * RequiresDecision: no valid proposal, conflict, low confidence, technical failure
 */

export const ATTENTION = {
  QuickApproval:    'QuickApproval',
  NeedsReview:      'NeedsReview',
  RequiresDecision: 'RequiresDecision',
};

// Proposal sources that qualify for QuickApproval (when all other conditions met)
const QUICK_APPROVAL_SOURCES = ['deterministic', 'BlankRule', 'ApprovedExampleExactMatch', 'ApprovedProfessionalCache', 'DeterministicRule'];

/**
 * Classify a single item.
 *
 * @param {object} scoring   - AIScoring record (or null if none)
 * @param {object} review    - ScoringReview record (or null if none)
 * @param {boolean} isBlankByText - whether response is blank (from normalized text)
 * @returns {'QuickApproval'|'NeedsReview'|'RequiresDecision'}
 */
export function classifyItem(scoring, review, isBlankByText) {
  // Already reviewed — no classification needed, but return for display
  if (review && (review.review_status === 'Accepted' || review.review_status === 'Overridden')) {
    return review.review_status === 'Accepted' ? 'Approved' : 'Overridden';
  }
  // HumanDecisionRequired or Pending with a saved final_score = manual decision complete
  if (review && review.final_score && (
    review.review_status === 'HumanDecisionRequired' ||
    review.review_status === 'Pending'
  )) {
    return 'Overridden';
  }

  // No scoring record yet
  if (!scoring) return ATTENTION.RequiresDecision;

  // Technical failure
  if (scoring.status === 'Failed') return ATTENTION.RequiresDecision;

  // Blank-R1 conflict (non-blank got R1 or blank got non-R1)
  const hasConflict = (
    (!isBlankByText && scoring.proposed_score === 'R1') ||
    (isBlankByText && scoring.proposed_score && scoring.proposed_score !== 'R1')
  );
  if (hasConflict) return ATTENTION.RequiresDecision;

  // No proposal score
  if (!scoring.proposed_score) return ATTENTION.RequiresDecision;

  // US always requires decision
  if (scoring.proposed_score === 'US') return ATTENTION.NeedsReview;

  // No explanation or evidence → NeedsReview (cannot be QuickApproval)
  if (!scoring.explanation) return ATTENTION.NeedsReview;

  // Pathology flag → NeedsReview
  if (scoring.pathology_flag) return ATTENTION.NeedsReview;

  // Requires human review flag set by AI → NeedsReview or RequiresDecision
  if (scoring.requires_human_review) {
    return scoring.confidence === 'Low' ? ATTENTION.RequiresDecision : ATTENTION.NeedsReview;
  }

  // Confidence-based routing
  if (scoring.confidence === 'Low') return ATTENTION.RequiresDecision;
  if (scoring.confidence === 'Medium') return ATTENTION.NeedsReview;

  // High confidence — check source eligibility for QuickApproval
  const isDeterministicBlank = isBlankByText && scoring.model_name === 'deterministic';
  const isHighConf = scoring.confidence === 'High';

  if (isHighConf && (isDeterministicBlank || QUICK_APPROVAL_SOURCES.includes(scoring.model_name))) {
    return ATTENTION.QuickApproval;
  }

  // High confidence from AI model
  if (isHighConf && !scoring.requires_human_review && scoring.explanation && scoring.evidence_quote) {
    return ATTENTION.QuickApproval;
  }

  return ATTENTION.NeedsReview;
}

/**
 * Compute triage summary counts for an assessment.
 *
 * @param {Array} testItems
 * @param {object} scoringByItem  - AIScoring keyed by item_number
 * @param {object} reviewByItem   - ScoringReview keyed by item_number
 * @param {object} responseByItem - Response keyed by item_number
 * @returns {{ quickApproval, needsReview, requiresDecision, approved, overridden, failed }}
 */
export function computeTriageSummary(testItems, scoringByItem, reviewByItem, responseByItem) {
  const counts = {
    quickApproval: 0,
    needsReview: 0,
    requiresDecision: 0,
    approved: 0,
    overridden: 0,
    failed: 0,
  };

  testItems.forEach(ti => {
    const sc = scoringByItem[ti.item_number];
    const rv = reviewByItem[ti.item_number];
    const resp = responseByItem[ti.item_number];
    const isBlankByText = String(resp?.response_text ?? '').trim().length === 0;

    if (rv?.review_status === 'Accepted') { counts.approved++; return; }
    if (rv?.review_status === 'Overridden') { counts.overridden++; return; }
    if (rv?.review_status === 'HumanDecisionRequired' && rv?.final_score) { counts.overridden++; return; }
    // Pending review with a final_score = manual decision saved — treat as overridden
    if (rv?.review_status === 'Pending' && rv?.final_score) { counts.overridden++; return; }
    // Only count as failed if there's no final Professional decision
    if (sc?.status === 'Failed') { counts.failed++; counts.requiresDecision++; return; }

    const cls = classifyItem(sc, rv, isBlankByText);
    if (cls === ATTENTION.QuickApproval) counts.quickApproval++;
    else if (cls === ATTENTION.NeedsReview) counts.needsReview++;
    else counts.requiresDecision++;
  });

  return counts;
}

/**
 * Get all items eligible for bulk QuickApproval.
 * Applies server-side revalidation logic.
 */
export function getEligibleForQuickApproval(testItems, scoringByItem, reviewByItem, responseByItem) {
  return testItems.filter(ti => {
    const sc = scoringByItem[ti.item_number];
    const rv = reviewByItem[ti.item_number];
    const resp = responseByItem[ti.item_number];
    const isBlankByText = String(resp?.response_text ?? '').trim().length === 0;

    // Must not already be reviewed
    if (rv) return false;
    // Must have a scoring record
    if (!sc) return false;
    // Must not be failed
    if (sc.status === 'Failed') return false;
    // Classify
    return classifyItem(sc, rv, isBlankByText) === ATTENTION.QuickApproval;
  });
}