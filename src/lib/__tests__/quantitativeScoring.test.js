/**
 * Acceptance tests for Quantitative Scoring v0.2C
 * Deterministic, no AI integration.
 * Tests A-H as specified in the diagnostic task.
 */
/* global describe, test, expect */

import {
  calculateBaseScore,
  calculateR1Deduction,
  calculateR2Deduction,
  calculateGapDeduction,
  calculatePathologyDeduction,
  normalizeScore,
  computeQuantitativeResult,
  TOTAL_QUANTITATIVE_ITEMS,
  ITEMS_PER_CATEGORY,
  QUANTITATIVE_CATEGORIES,
} from '../quantitativeScoring';

// ── Test helpers ──

function makeTestItems(count = 40) {
  const items = [];
  for (let i = 1; i <= count; i++) {
    const cat = Math.ceil(i / 10);
    items.push({
      id: `item-${i}`,
      item_number: i,
      category_number: cat,
      quantitative_item: true,
      test_version: 'Course_65_Items_2026',
      sentence_stem: `Item ${i}`,
    });
  }
  return items;
}

function makeReviews(score, count = 40, status = 'Accepted') {
  const reviews = [];
  for (let i = 1; i <= count; i++) {
    const cat = Math.ceil(i / 10);
    reviews.push({
      id: `review-${i}`,
      item_number: i,
      review_status: status,
      final_score: score,
      final_focus_code: score === 'Plus' || score === 'Minus' ? (cat <= 2 ? 'P' : 'NotApplicable') : 'NotApplicable',
      final_pathology_flag: false,
    });
  }
  return reviews;
}

function makeReviewsMixed(positiveCount) {
  const reviews = [];
  for (let i = 1; i <= 40; i++) {
    const cat = Math.ceil(i / 10);
    const score = i <= positiveCount ? 'Plus' : 'Minus';
    reviews.push({
      id: `review-${i}`,
      item_number: i,
      review_status: 'Accepted',
      final_score: score,
      final_focus_code: cat <= 2 ? 'P' : 'NotApplicable',
      final_pathology_flag: false,
    });
  }
  return reviews;
}

// ── Tests ──

describe('Quantitative Scoring v0.2C — Acceptance Tests A-H', () => {

  // Test A: 40 quantitative items all "+" → positive_count = 40, base_score = 5
  test('Test A: 40 items all "+" → positive_count = 40, base_score = 5, final_score = max(1, 5 - deductions)', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviews('Plus', 40, 'Accepted');

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.total_positive).toBe(40);
    expect(result.snapshot.base_score).toBe(5);
    expect(result.snapshot.final_score).toBe(5);
    expect(result.snapshot.calculation_status).toBe('Finalized');
  });

  // Test B: 18 positive items and 22 negative → base_score = 3
  test('Test B: 18 positive, 22 negative → base_score = 3', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviewsMixed(18);

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.total_positive).toBe(18);
    expect(result.snapshot.base_score).toBe(3);
  });

  // Test C: 12 positive items and 28 negative → base_score = 1
  test('Test C: 12 positive, 28 negative → base_score = 1', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviewsMixed(12);

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.total_positive).toBe(12);
    expect(result.snapshot.base_score).toBe(1);
  });

  // Test D: Some items manually scored HumanOnly → counted as finalized
  test('Test D: HumanOnly final_score is counted as finalized', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviews('Plus', 40, 'HumanDecisionRequired');

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.calculation_status).toBe('Finalized');
    expect(result.snapshot.final_score).toBe(5);

    // Check diagnostic shows all 40 finalized
    const diag = JSON.parse(result.snapshot.diagnostic_data);
    expect(diag.finalized_decisions_found).toBe(40);
  });

  // Test E: Pending + valid final_score legacy records → counted as finalized
  test('Test E: Pending with valid final_score counted as finalized (legacy)', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviews('Plus', 40, 'Pending');

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.calculation_status).toBe('Finalized');
    expect(result.snapshot.final_score).toBe(5);
  });

  // Test F: One missing quantitative item decision → provisional with exact missing item
  test('Test F: One missing item → provisional score with exact missing item number', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviews('Plus', 39, 'Accepted');
    // Remove review for item 25 (missing decision)
    const reviewsMissing25 = reviews.filter(r => r.item_number !== 25);

    const result = computeQuantitativeResult(testItems, [], reviewsMissing25);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.calculation_status).toBe('Provisional');
    // final_score should still be calculated (provisional)
    expect(result.snapshot.final_score).not.toBeNull();

    // Missing items should include 25
    const missing = JSON.parse(result.snapshot.missing_item_numbers);
    expect(missing).toContain(25);

    // Diagnostic should show the missing item
    const diag = JSON.parse(result.snapshot.diagnostic_data);
    expect(diag.missing_items).toContain(25);
    expect(diag.provisional_reason).toContain('25');
  });

  // Test G: Invalid score value → show item number and invalid value
  test('Test G: Invalid score value → show item number and invalid value', () => {
    const testItems = makeTestItems(40);
    const reviews = makeReviews('Plus', 40, 'Accepted');
    // Set item 15 to an invalid score
    reviews[14].final_score = 'XYZ';

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.calculation_status).toBe('Provisional');

    // Normalization errors should include item 15
    const normErrors = JSON.parse(result.snapshot.normalization_errors);
    expect(normErrors.length).toBeGreaterThan(0);
    expect(normErrors.some(e => e.itemNum === 15)).toBe(true);
    expect(normErrors.find(e => e.itemNum === 15).raw).toBe('XYZ');

    // Diagnostic should show the invalid item
    const diag = JSON.parse(result.snapshot.diagnostic_data);
    expect(diag.invalid_score_items.some(e => e.itemNum === 15)).toBe(true);
  });

  // Test H: Final score floor → final_score never below 1
  test('Test H: Final score never below 1', () => {
    const testItems = makeTestItems(40);
    // 12 positive (base 1), with 4 R1 (deduction 4) → 1 - 4 = -3 → max(1, -3) = 1
    const reviews = [];
    for (let i = 1; i <= 40; i++) {
      const cat = Math.ceil(i / 10);
      let score, focus;
      if (i <= 12) {
        score = 'Plus';
        focus = cat <= 2 ? 'P' : 'NotApplicable';
      } else if (i >= 13 && i <= 16) {
        score = 'R1';
        focus = 'NotApplicable';
      } else {
        score = 'Minus';
        focus = cat <= 2 ? 'P' : 'NotApplicable';
      }
      reviews.push({
        id: `review-${i}`,
        item_number: i,
        review_status: 'Accepted',
        final_score: score,
        final_focus_code: focus,
        final_pathology_flag: false,
      });
    }

    const result = computeQuantitativeResult(testItems, [], reviews);

    expect(result.error).toBeUndefined();
    expect(result.snapshot.base_score).toBe(1);
    expect(result.snapshot.total_r1).toBe(4);
    expect(result.snapshot.r1_deduction).toBe(4);
    expect(result.snapshot.final_score).toBe(1); // floor at 1
  });

  // ── Additional unit tests for helper functions ──

  test('Constants validation', () => {
    expect(TOTAL_QUANTITATIVE_ITEMS).toBe(40);
    expect(ITEMS_PER_CATEGORY).toBe(10);
    expect(QUANTITATIVE_CATEGORIES.length).toBe(4);
    expect(QUANTITATIVE_CATEGORIES).toEqual([1, 2, 3, 4]);
  });

  test('Base score boundaries', () => {
    expect(calculateBaseScore(19)).toBe(5);
    expect(calculateBaseScore(18)).toBe(3);
    expect(calculateBaseScore(13)).toBe(3);
    expect(calculateBaseScore(12)).toBe(1);
    expect(calculateBaseScore(0)).toBe(1);
    expect(calculateBaseScore(40)).toBe(5);
  });

  test('R1 deduction boundaries', () => {
    expect(calculateR1Deduction(0)).toBe(0);
    expect(calculateR1Deduction(1)).toBe(1);
    expect(calculateR1Deduction(2)).toBe(2);
    expect(calculateR1Deduction(3)).toBe(3);
    expect(calculateR1Deduction(4)).toBe(4);
    expect(calculateR1Deduction(5)).toBe(4);
  });

  test('R2 deduction boundaries', () => {
    expect(calculateR2Deduction(0)).toBe(0);
    expect(calculateR2Deduction(2)).toBe(0);
    expect(calculateR2Deduction(3)).toBe(1);
    expect(calculateR2Deduction(4)).toBe(2);
    expect(calculateR2Deduction(10)).toBe(2);
  });

  test('Gap deduction boundaries', () => {
    expect(calculateGapDeduction(0)).toBe(0);
    expect(calculateGapDeduction(1)).toBe(0);
    expect(calculateGapDeduction(2)).toBe(1);
    expect(calculateGapDeduction(3)).toBe(2);
    expect(calculateGapDeduction(4)).toBe(3);
    expect(calculateGapDeduction(10)).toBe(3);
  });

  test('Pathology deduction boundaries', () => {
    expect(calculatePathologyDeduction(0)).toBe(0);
    expect(calculatePathologyDeduction(1)).toBe(1);
    expect(calculatePathologyDeduction(2)).toBe(2);
    expect(calculatePathologyDeduction(10)).toBe(2);
  });

  test('Score normalization', () => {
    expect(normalizeScore('Plus').canonical).toBe('Plus');
    expect(normalizeScore('Minus').canonical).toBe('Minus');
    expect(normalizeScore('+').canonical).toBe('Plus');
    expect(normalizeScore('-').canonical).toBe('Minus');
    expect(normalizeScore('−').canonical).toBe('Minus');
    expect(normalizeScore('R1').canonical).toBe('R1');
    expect(normalizeScore('US').canonical).toBe('US');
    expect(normalizeScore('plus').canonical).toBe('Plus');
    expect(normalizeScore(null).canonical).toBeNull();
    expect(normalizeScore('').canonical).toBeNull();
    expect(normalizeScore('XYZ').canonical).toBeNull();
    expect(normalizeScore('XYZ').error).toBeTruthy();
  });

  test('Final score never above 5 (base_score cap)', () => {
    expect(calculateBaseScore(40)).toBe(5);
    expect(calculateBaseScore(100)).toBe(5);
  });
});