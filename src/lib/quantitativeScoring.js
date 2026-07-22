/**
 * Shanan Assist v0.2C — Deterministic Quantitative Scoring
 * No AI integration. Fixed-code calculation only.
 * Audit-preserving snapshots for every recalculation.
 */
import { base44 } from '@/api/base44Client';

export const QUANTITATIVE_CATEGORIES = [1, 2, 3, 4];
export const ITEMS_PER_CATEGORY = 10;
export const TOTAL_QUANTITATIVE_ITEMS = 40;

// Canonical score values used by the deterministic engine
const CANONICAL_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];

/**
 * Normalize a score value from any stored representation to the canonical form.
 * Returns { canonical: string|null, error: string|null }
 */
export function normalizeScore(raw) {
  if (!raw) return { canonical: null, error: 'missing' };
  const s = String(raw).trim();
  // Already canonical
  if (CANONICAL_SCORES.includes(s)) return { canonical: s, error: null };
  // Alternate representations
  const map = { '+': 'Plus', '−': 'Minus', '-': 'Minus', '﹢': 'Plus', '＋': 'Plus' };
  if (map[s]) return { canonical: map[s], error: null };
  // Case-insensitive match
  const ci = CANONICAL_SCORES.find(c => c.toLowerCase() === s.toLowerCase());
  if (ci) return { canonical: ci, error: null };
  return { canonical: null, error: `ערך ציון לא תקין: "${s}"` };
}

/**
 * Load all test items, responses, AI scoring, and review records for an assessment.
 * Filters to quantitative items (categories 1-4 with quantitative_item flag) in JS
 * to avoid API boolean-filter inconsistencies.
 */
export async function loadScoringData(assessmentId) {
  const [allItems, responses, aiScorings, reviews, user] = await Promise.all([
    base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.AIScoring.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.ScoringReview.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.auth.me(),
  ]);

  const testItems = allItems.filter(ti =>
    ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  return { testItems, responses, aiScorings, reviews, user };
}

/**
 * For each quantitative item, determine the authoritative score source.
 * Priority:
 *   1. ScoringReview with a valid final_score (Accepted, Overridden, HumanDecisionRequired, Pending-legacy)
 *   2. Newest valid (Completed) AIScoring record — fallback only, NOT authoritative
 *   3. Mark MissingScoring
 *
 * Does NOT require a successful AI result. Reads only the authoritative final Professional decision.
 */
function resolveItemScores(testItems, aiScorings, reviews) {
  const quantItems = testItems.filter(ti =>
    ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  // Index AIScorings by item_number (keep newest non-superseded Completed records)
  const aiByItem = {};
  aiScorings.forEach(s => {
    if (s.prompt_version?.startsWith('superseded_') || s.status !== 'Completed') return;
    const cur = aiByItem[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      aiByItem[s.item_number] = s;
    }
  });

  // Index reviews by item_number
  const reviewByItem = {};
  reviews.forEach(r => {
    reviewByItem[r.item_number] = r;
  });

  const results = {};
  const normalizationErrors = [];

  quantItems.forEach(ti => {
    const itemNum = ti.item_number;
    const review = reviewByItem[itemNum];

    // Priority 1: Any final Professional decision (Accepted, Overridden, HumanDecisionRequired, or Pending with final_score)
    const isFinalDecision =
      review && review.final_score && (
        review.review_status === 'Accepted' ||
        review.review_status === 'Overridden' ||
        review.review_status === 'HumanDecisionRequired' ||
        review.review_status === 'Pending' // Pending with a final_score = manual override saved (legacy)
      );
    if (isFinalDecision) {
      const { canonical, error } = normalizeScore(review.final_score);
      if (error || !canonical) {
        normalizationErrors.push({ itemNum, raw: review.final_score, error: error || 'unknown' });
        results[itemNum] = {
          score: null,
          focus_code: review.final_focus_code,
          pathology_flag: review.final_pathology_flag || false,
          source: 'HumanOnly',
          review_id: review.id,
          scoring_id: review.ai_scoring_id,
          status: 'ScoreNormalizationError',
          normalizationError: error,
        };
        return;
      }
      const decisionSource =
        review.review_status === 'Accepted' ? 'AIApproved' :
        review.review_status === 'Overridden' ? 'ProfessionalOverride' :
        'HumanOnly';
      results[itemNum] = {
        score: canonical,
        focus_code: review.final_focus_code || 'NotApplicable',
        pathology_flag: review.final_pathology_flag || false,
        source: decisionSource,
        review_id: review.id,
        scoring_id: review.ai_scoring_id,
        status: 'Resolved',
        isFinal: true,
        reviewStatus: review.review_status,
      };
      return;
    }

    // Priority 2: Newest valid AIScoring — used only as fallback, not authoritative
    const ai = aiByItem[itemNum];
    if (ai && ai.proposed_score) {
      const { canonical } = normalizeScore(ai.proposed_score);
      results[itemNum] = {
        score: canonical || ai.proposed_score,
        focus_code: ai.focus_code || 'NotApplicable',
        pathology_flag: ai.pathology_flag || false,
        source: 'AIScoring',
        scoring_id: ai.id,
        status: canonical === 'US' ? 'UnresolvedUS' : 'Unreviewed',
        isFinal: false,
      };
      return;
    }

    // No score found
    results[itemNum] = {
      score: null,
      focus_code: null,
      pathology_flag: false,
      source: null,
      status: 'MissingScoring',
      isFinal: false,
    };
  });

  // Attach normalization errors to results for upstream reporting
  results.__normalizationErrors = normalizationErrors;

  return results;
}

/**
 * Validate scoring invariants.
 * Returns { valid: boolean, errors: [] }
 */
function validateInvariants(testItems, itemScores) {
  const errors = [];

  const quantItems = testItems.filter(ti =>
    ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );
  if (quantItems.length !== TOTAL_QUANTITATIVE_ITEMS) {
    errors.push(`Expected ${TOTAL_QUANTITATIVE_ITEMS} quantitative items, found ${quantItems.length}`);
  }

  // Check each category has 10 items
  const byCategory = {};
  quantItems.forEach(ti => {
    const cat = Number(ti.category_number);
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(ti.item_number);
  });

  QUANTITATIVE_CATEGORIES.forEach(cat => {
    if (!byCategory[cat] || byCategory[cat].length !== ITEMS_PER_CATEGORY) {
      errors.push(`Category ${cat}: expected ${ITEMS_PER_CATEGORY} items, found ${byCategory[cat]?.length || 0}`);
    }
  });

  // Check no item counted twice
  const itemNums = new Set();
  quantItems.forEach(ti => {
    if (itemNums.has(ti.item_number)) {
      errors.push(`Item ${ti.item_number} appears more than once`);
    }
    itemNums.add(ti.item_number);
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Count scores per category.
 */
function calculateCategoryCounts(testItems, itemScores) {
  const counts = {};

  QUANTITATIVE_CATEGORIES.forEach(cat => {
    counts[`category_${cat}_positive`] = 0;
    counts[`category_${cat}_negative`] = 0;
    counts[`category_${cat}_r1`] = 0;
    counts[`category_${cat}_r2`] = 0;
    counts[`category_${cat}_r3`] = 0;
    counts[`category_${cat}_us`] = 0;
    if (cat === 1 || cat === 2) {
      counts[`category_${cat}_p`] = 0;
      counts[`category_${cat}_o`] = 0;
      counts[`category_${cat}_s`] = 0;
    }
  });

  testItems
    .filter(ti => ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number)))
    .forEach(ti => {
      const cat = Number(ti.category_number);
      const result = itemScores[ti.item_number];

      if (!result || !result.score || result.status === 'MissingScoring') return;

      const score = result.score;
      const focus = result.focus_code;

      if (score === 'Plus') {
        counts[`category_${cat}_positive`]++;
      } else if (['Minus', 'R1', 'R2', 'R3'].includes(score)) {
        counts[`category_${cat}_negative`]++;
      } else if (score === 'US') {
        // US is counted separately, not as positive or negative
      }

      if (score === 'R1') counts[`category_${cat}_r1`]++;
      if (score === 'R2') counts[`category_${cat}_r2`]++;
      if (score === 'R3') counts[`category_${cat}_r3`]++;
      if (score === 'US') counts[`category_${cat}_us`]++;

      if ((cat === 1 || cat === 2) && (score === 'Plus' || score === 'Minus')) {
        if (focus === 'P') counts[`category_${cat}_p`]++;
        if (focus === 'O') counts[`category_${cat}_o`]++;
        if (focus === 'S') counts[`category_${cat}_s`]++;
      }
    });

  return counts;
}

/**
 * Calculate total positive, negative, and rejection counts.
 */
function calculateTotals(categoryCounts) {
  const totals = {
    total_positive: 0,
    total_negative: 0,
    total_r1: 0,
    total_r2: 0,
    total_r3: 0,
    total_us: 0,
  };

  QUANTITATIVE_CATEGORIES.forEach(cat => {
    totals.total_positive += categoryCounts[`category_${cat}_positive`] || 0;
    totals.total_negative += categoryCounts[`category_${cat}_negative`] || 0;
    totals.total_r1 += categoryCounts[`category_${cat}_r1`] || 0;
    totals.total_r2 += categoryCounts[`category_${cat}_r2`] || 0;
    totals.total_r3 += categoryCounts[`category_${cat}_r3`] || 0;
    totals.total_us += categoryCounts[`category_${cat}_us`] || 0;
  });

  return totals;
}

/**
 * Detect category gaps.
 * A gap exists when absolute difference between two categories' positive counts >= 4.
 */
function detectGaps(categoryCounts) {
  const gaps = [];
  const categories = [1, 2, 3, 4];

  for (let i = 0; i < categories.length; i++) {
    for (let j = i + 1; j < categories.length; j++) {
      const cat1 = categories[i];
      const cat2 = categories[j];
      const pos1 = categoryCounts[`category_${cat1}_positive`] || 0;
      const pos2 = categoryCounts[`category_${cat2}_positive`] || 0;
      const diff = Math.abs(pos1 - pos2);

      if (diff >= 4) {
        gaps.push({
          category_1: cat1,
          category_2: cat2,
          positive_1: pos1,
          positive_2: pos2,
          difference: diff,
        });
      }
    }
  }

  return gaps;
}

/**
 * Calculate base score from total positive responses.
 * 19-40 positives → 5
 * 13-18 positives → 3
 * 0-12 positives  → 1
 */
export function calculateBaseScore(totalPositive) {
  if (totalPositive >= 19) return 5;
  if (totalPositive >= 13) return 3;
  return 1;
}

/**
 * Calculate R1 deduction.
 */
export function calculateR1Deduction(totalR1) {
  if (totalR1 >= 4) return 4;
  return Math.min(totalR1, 3);
}

/**
 * Calculate R2 deduction.
 */
export function calculateR2Deduction(totalR2) {
  if (totalR2 <= 2) return 0;
  if (totalR2 === 3) return 1;
  return 2;
}

/**
 * Calculate gap deduction.
 */
export function calculateGapDeduction(gapCount) {
  if (gapCount <= 1) return 0;
  if (gapCount === 2) return 1;
  if (gapCount === 3) return 2;
  return 3;
}

/**
 * Calculate pathology deduction.
 */
export function calculatePathologyDeduction(totalPathology) {
  if (totalPathology === 0) return 0;
  if (totalPathology === 1) return 1;
  return 2;
}

/**
 * Determine if calculation is provisional or finalized.
 * Finalized only if all 40 items have a final Professional decision (status 'Resolved').
 * Provisional if any item is missing, unreviewed, has unresolved US, or has a normalization error.
 */
function getCalculationStatus(quantItems, itemScores, unresolvedUSCount, missingItems, normalizationErrors) {
  const allResolved = quantItems.every(ti => {
    const result = itemScores[ti.item_number];
    return result && result.status === 'Resolved';
  });

  if (!allResolved || unresolvedUSCount > 0 || missingItems.length > 0 || normalizationErrors.length > 0) {
    return 'Provisional';
  }

  return 'Finalized';
}

/**
 * Pure calculation function — no API calls, no persistence.
 * Takes test items, AI scorings, and reviews, returns calculation result.
 *
 * @returns {{ snapshot: object }} on success
 * @returns {{ error: string, details: string[] }} on invariant failure
 */
export function computeQuantitativeResult(testItems, aiScorings, reviews) {
  const quantItems = testItems.filter(ti =>
    ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  const itemScores = resolveItemScores(testItems, aiScorings, reviews);
  const normalizationErrors = itemScores.__normalizationErrors || [];
  delete itemScores.__normalizationErrors;

  // Validate invariants
  const invariantsCheck = validateInvariants(testItems, itemScores);
  if (!invariantsCheck.valid) {
    return {
      error: 'Scoring invariants failed',
      details: invariantsCheck.errors,
    };
  }

  // Calculate counts
  const categoryCounts = calculateCategoryCounts(testItems, itemScores);
  const totals = calculateTotals(categoryCounts);

  // Detect gaps
  const gaps = detectGaps(categoryCounts);
  const gapCount = gaps.length;

  // Calculate deductions
  const baseScore = calculateBaseScore(totals.total_positive);
  const r1Deduction = calculateR1Deduction(totals.total_r1);
  const r2Deduction = calculateR2Deduction(totals.total_r2);
  const gapDeduction = calculateGapDeduction(gapCount);

  // Count pathology flags from all resolved items
  let totalPathology = 0;
  quantItems.forEach(ti => {
    const result = itemScores[ti.item_number];
    if (result && result.pathology_flag) totalPathology++;
  });

  const pathologyDeduction = calculatePathologyDeduction(totalPathology);

  // Calculate total deductions and final score
  const totalDeduction = r1Deduction + r2Deduction + gapDeduction + pathologyDeduction;
  const calculatedScore = baseScore - totalDeduction;
  const finalScore = Math.max(1, calculatedScore);

  // Determine missing and unresolved items
  const missingItems = [];
  const unresolvedUSItems = [];
  const unreviewedItems = [];
  quantItems.forEach(ti => {
    const result = itemScores[ti.item_number];
    if (!result) {
      missingItems.push(ti.item_number);
      return;
    }
    if (result.status === 'MissingScoring') {
      missingItems.push(ti.item_number);
    }
    if (result.status === 'UnresolvedUS') {
      unresolvedUSItems.push(ti.item_number);
    }
    if (result.status === 'Unreviewed') {
      unreviewedItems.push(ti.item_number);
    }
  });

  // Determine calculation status
  const calculationStatus = getCalculationStatus(quantItems, itemScores, unresolvedUSItems.length, missingItems, normalizationErrors);

  // Build source item results for audit and diagnostic display
  const sourceItemResults = {};
  quantItems.forEach(ti => {
    const result = itemScores[ti.item_number];
    sourceItemResults[ti.item_number] = {
      score: result?.score,
      focus_code: result?.focus_code,
      pathology_flag: result?.pathology_flag || false,
      source: result?.source,
      status: result?.status,
      isFinal: result?.isFinal || false,
      category: Number(ti.category_number),
      enteredCalculation: result?.status === 'Resolved' && !!result?.score,
      exclusionReason: result?.status !== 'Resolved'
        ? (result?.status === 'ScoreNormalizationError' ? result?.normalizationError || 'שגיאת נרמול ציון'
          : result?.status === 'MissingScoring' ? 'אין ציון סופי'
          : result?.status === 'UnresolvedUS' ? 'US ללא הכרעה'
          : result?.status === 'Unreviewed' ? 'טרם אושר מקצועית'
          : 'לא מאושר')
        : null,
    };
  });

  // Count finalized decisions
  const finalizedCount = quantItems.filter(ti => itemScores[ti.item_number]?.status === 'Resolved').length;

  // Build provisional reason
  let provisionalReason = null;
  if (calculationStatus === 'Provisional') {
    const reasons = [];
    if (missingItems.length > 0) {
      reasons.push(`חסרות הכרעות סופיות בפריטים: ${missingItems.join(', ')}`);
    }
    if (unresolvedUSItems.length > 0) {
      reasons.push(`פריטים עם US שטרם הוכרעו: ${unresolvedUSItems.join(', ')}`);
    }
    if (unreviewedItems.length > 0) {
      reasons.push(`פריטים שטרם אושרו מקצועית: ${unreviewedItems.join(', ')}`);
    }
    if (normalizationErrors.length > 0) {
      reasons.push(`ערכי ציון לא תקינים בפריטים: ${normalizationErrors.map(e => e.itemNum).join(', ')}`);
    }
    provisionalReason = reasons.length > 0 ? reasons.join('; ') : 'לא כל הפריטים אושרו סופית';
  }

  // Build diagnostic data
  const diagnosticData = {
    quantitative_items_expected: TOTAL_QUANTITATIVE_ITEMS,
    quantitative_items_found: quantItems.length,
    finalized_decisions_found: finalizedCount,
    missing_items: missingItems,
    invalid_score_items: normalizationErrors,
    category_mapping: quantItems.map(ti => ({
      item_number: ti.item_number,
      category: Number(ti.category_number),
    })),
    positive_count: totals.total_positive,
    base_score: baseScore,
    deduction_list: [
      { type: 'R1', count: totals.total_r1, deduction: r1Deduction },
      { type: 'R2', count: totals.total_r2, deduction: r2Deduction },
      { type: 'Gap', count: gapCount, deduction: gapDeduction },
      { type: 'Pathology', count: totalPathology, deduction: pathologyDeduction },
    ],
    total_deductions: totalDeduction,
    final_score: finalScore,
    calculation_status: calculationStatus,
    provisional_reason: provisionalReason,
  };

  // Prepare snapshot — final_score is ALWAYS stored (even when provisional)
  const snapshot = {
    calculation_version: '0.2C',
    calculation_status: calculationStatus,
    source_timestamp: new Date().toISOString(),
    ...categoryCounts,
    ...totals,
    gap_count: gapCount,
    gap_details: JSON.stringify(gaps),
    base_score: baseScore,
    r1_deduction: r1Deduction,
    r2_deduction: r2Deduction,
    gap_deduction: gapDeduction,
    pathology_deduction: pathologyDeduction,
    total_deduction: totalDeduction,
    final_score: finalScore,
    missing_item_numbers: JSON.stringify(missingItems),
    unresolved_us_item_numbers: JSON.stringify(unresolvedUSItems),
    source_item_results: JSON.stringify(sourceItemResults),
    normalization_errors: normalizationErrors.length > 0 ? JSON.stringify(normalizationErrors) : null,
    diagnostic_data: JSON.stringify(diagnosticData),
  };

  return { snapshot };
}

/**
 * Main calculation function.
 * Loads data, computes result, persists snapshot.
 * Returns the persisted snapshot (with id), or an error object.
 */
export async function calculateQuantitativeScore(assessmentId) {
  const { testItems, responses, aiScorings, reviews, user } = await loadScoringData(assessmentId);

  const result = computeQuantitativeResult(testItems, aiScorings, reviews);

  if (result.error) {
    return result; // Return error without persisting
  }

  const snapshot = {
    ...result.snapshot,
    assessment_id: assessmentId,
    created_by: user?.id,
  };

  const saved = await base44.entities.QuantitativeScoreSnapshot.create(snapshot);
  return { ...snapshot, id: saved.id };
}

/**
 * Get the latest snapshot for an assessment.
 */
export async function getLatestSnapshot(assessmentId) {
  const snapshots = await base44.entities.QuantitativeScoreSnapshot.filter(
    { assessment_id: assessmentId },
    '-created_date',
    1
  );
  return snapshots[0] || null;
}