/**
 * Deterministic comparison logic for learning attempts
 * No AI involved
 */

/**
 * Determine the comparison status between user answer and approved answer
 */
export function getComparisonStatus(
  userScore,
  approvedScore,
  userFocusCode,
  approvedFocusCode,
  userPathologyFlag,
  approvedPathologyFlag,
  isApprovedAmbiguous
) {
  // If marked professionally ambiguous, always return that status
  if (isApprovedAmbiguous) {
    return 'professionally_ambiguous';
  }

  // Check score match
  const scoreMatches = userScore === approvedScore;

  // Check focus code match (only if both have relevant codes)
  const focusCodeMatches =
    userFocusCode === approvedFocusCode ||
    (userFocusCode === 'NotApplicable' && approvedFocusCode === 'NotApplicable') ||
    (approvedFocusCode === 'NotApplicable' && userFocusCode !== 'NotApplicable'); // Lenient: NotApplicable doesn't require match

  // Check pathology flag match
  const pathologyFlagMatches = userPathologyFlag === approvedPathologyFlag;

  // Full match: everything matches
  if (scoreMatches && focusCodeMatches && pathologyFlagMatches) {
    return 'full_match';
  }

  // Partial match: score matches but secondary fields differ
  if (scoreMatches && (!focusCodeMatches || !pathologyFlagMatches)) {
    return 'partial_match';
  }

  // Different: score doesn't match
  return 'different';
}

/**
 * Calculate match booleans for storage
 */
export function calculateMatches(
  userScore,
  approvedScore,
  userFocusCode,
  approvedFocusCode,
  userPathologyFlag,
  approvedPathologyFlag,
  categoryNumber
) {
  const scoreMatch = userScore === approvedScore;

  // Focus code match is only relevant for categories 1-2
  const focusCodeMatch =
    categoryNumber <= 2
      ? userFocusCode === approvedFocusCode
      : true; // Auto-true for cat 3-4

  // Pathology flag match
  const pathologyFlagMatch = userPathologyFlag === approvedPathologyFlag;

  return {
    scoreMatch,
    focusCodeMatch,
    pathologyFlagMatch,
  };
}

/**
 * Get Hebrew label for comparison status
 */
export function getComparisonStatusLabel(status) {
  const labels = {
    full_match: 'הכרעה תואמת',
    partial_match: 'הכרעה תואמת חלקית',
    different: 'קיימת אי־התאמה',
    professionally_ambiguous: 'זהו מקרה מקצועי עמום',
  };
  return labels[status] || 'לא צפוי';
}

/**
 * Check if an example is marked as ambiguous
 */
export function isExampleAmbiguous(scoringExample) {
  if (!scoringExample) return false;
  return (
    scoringExample.authority_level === 'AmbiguousExample' ||
    scoringExample.authority_level === 'ExcludedExample'
  );
}