/**
 * Shared Human–AI Comparison Utilities
 * Reusable logic extracted from pilot comparison engine.
 * Storage-agnostic: input human/AI decisions, output metrics/comparisons.
 */

/**
 * Compare human-scored item vs AI-scored item.
 * Returns comparison object with match status.
 */
export function compareItemDecisions(humanDecision, aiDecision, itemMetadata) {
  const itemNum = humanDecision?.item_number || aiDecision?.item_number;
  const catNum = itemMetadata?.category_number || humanDecision?.category_number || aiDecision?.category_number;

  if (!humanDecision || !aiDecision) {
    return {
      item_number: itemNum,
      category_number: catNum,
      status: 'not_comparable',
      human_score: humanDecision?.score || null,
      ai_score: aiDecision?.score || null,
      score_match: false,
      human_focus_code: humanDecision?.focus_code || null,
      ai_focus_code: aiDecision?.focus_code || null,
      focus_match: false,
      human_pathology_flag: humanDecision?.pathology_flag || false,
      ai_pathology_flag: aiDecision?.pathology_flag || false,
      pathology_match: false,
    };
  }

  const scoreMatch = humanDecision.score === aiDecision.score;
  const showFocus = catNum === 1 || catNum === 2;
  const focusMatch = showFocus
    ? (humanDecision.focus_code || 'NotApplicable') === (aiDecision.focus_code || 'NotApplicable')
    : true;
  const pathologyMatch =
    (humanDecision.pathology_flag || false) === (aiDecision.pathology_flag || false);

  let status;
  if (scoreMatch && focusMatch && pathologyMatch) {
    status = 'match';
  } else if (scoreMatch && (!focusMatch || !pathologyMatch)) {
    status = 'partial';
  } else {
    status = 'mismatch';
  }

  // Override if AI low confidence or pathology flag
  if (aiDecision.pathology_flag || aiDecision.confidence === 'Low') {
    status = 'needs_review';
  }

  return {
    item_number: itemNum,
    category_number: catNum,
    status,
    human_score: humanDecision.score,
    ai_score: aiDecision.score,
    score_match: scoreMatch,
    human_focus_code: humanDecision.focus_code || 'NotApplicable',
    ai_focus_code: aiDecision.focus_code || 'NotApplicable',
    focus_match: focusMatch,
    human_pathology_flag: humanDecision.pathology_flag || false,
    ai_pathology_flag: aiDecision.pathology_flag || false,
    pathology_match: pathologyMatch,
    human_reasoning: humanDecision.reasoning || '',
    ai_explanation: aiDecision.explanation || '',
    ai_evidence: aiDecision.evidence || '',
    ai_confidence: aiDecision.confidence || 'Medium',
  };
}

/**
 * Compute summary statistics from item comparisons.
 */
export function computeComparisonSummary(comparisons) {
  const comparable = comparisons.filter((c) => c.status !== 'not_comparable');
  const total = comparable.length;
  const scoreMatches = comparable.filter((c) => c.score_match).length;
  const scoreMismatches = total - scoreMatches;
  const partialMatches = comparable.filter((c) => c.status === 'partial').length;
  const focusComparisons = comparable.filter((c) => Number(c.category_number) <= 2);
  const focusMatches = focusComparisons.filter((c) => c.focus_match).length;
  const focusMismatches = focusComparisons.length - focusMatches;
  const pathologyMatches = comparable.filter((c) => c.pathology_match).length;
  const pathologyMismatches = total - pathologyMatches;
  const needsReview = comparable.filter(
    (c) => c.status === 'needs_review' || c.status === 'mismatch'
  ).length;
  const agreementPct = total > 0 ? Math.round((scoreMatches / total) * 100) : 0;

  return {
    total,
    scoreMatches,
    scoreMismatches,
    partialMatches,
    focusMatches,
    focusMismatches,
    pathologyMatches,
    pathologyMismatches,
    needsReview,
    agreementPct,
  };
}

/**
 * Compute per-category breakdown from comparisons.
 */
export function computeCategoryBreakdown(comparisons) {
  const breakdown = {};
  for (let cat = 1; cat <= 6; cat++) {
    const catItems = comparisons.filter((c) => Number(c.category_number) === cat);
    const catComparable = catItems.filter((c) => c.status !== 'not_comparable');
    breakdown[cat] = {
      item_count: catItems.length,
      score_matches: catComparable.filter((c) => c.score_match).length,
      score_mismatches: catComparable.filter((c) => !c.score_match).length,
      focus_matches: cat <= 2 ? catComparable.filter((c) => c.focus_match).length : null,
      focus_mismatches: cat <= 2 ? catComparable.filter((c) => !c.focus_match).length : null,
    };
  }
  return breakdown;
}

/**
 * Generate educational summary text (human-AI comparison context).
 */
export function generateComparisonSummary(comparisons, categoryBreakdown, contextLabel = '') {
  const summary = computeComparisonSummary(comparisons);
  const lines = [];

  if (summary.total === 0) {
    return 'לא נמצאו פריטים בני השוואה.';
  }

  // Overall agreement
  if (summary.agreementPct >= 80) {
    lines.push(`נמצאה התאמה גבוהה${contextLabel} (${summary.agreementPct}% התאמה).`);
  } else if (summary.agreementPct >= 60) {
    lines.push(`נמצאה התאמה חלקית${contextLabel} (${summary.agreementPct}% התאמה).`);
  } else {
    lines.push(`נמצאו פערים משמעותיים${contextLabel} (${summary.agreementPct}% התאמה).`);
  }

  // Category with most mismatches
  const catMismatches = Object.entries(categoryBreakdown)
    .map(([cat, data]) => ({
      cat: Number(cat),
      mismatches: data.score_mismatches,
      total: data.item_count,
    }))
    .filter((d) => d.total > 0 && d.mismatches > 0)
    .sort((a, b) => b.mismatches - a.mismatches);

  if (catMismatches.length > 0) {
    lines.push(
      `פערים חוזרים הופיעו בעיקר בקטגוריה ${catMismatches[0].cat}.`
    );
  }

  // Focus code issues
  if (summary.focusMismatches > 0) {
    lines.push(
      `פערים בזיהוי קוד פוקוס הופיעו ב-${summary.focusMismatches} פריטים.`
    );
  }

  // Pathology issues
  if (summary.pathologyMismatches > 0) {
    lines.push(
      `פערים בסימון דגל פתולוגיה הופיעו ב-${summary.pathologyMismatches} פריטים.`
    );
  }

  return lines.join(' ');
}