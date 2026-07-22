/**
 * Data consistency repair for manual Professional item-scoring decisions.
 *
 * Identifies items where a manual correction was visually saved but no
 * authoritative ScoringReview final-decision record was persisted, then
 * creates or updates the record non-destructively.
 *
 * Safe to run multiple times (idempotent).
 */
import { base44 } from '@/api/base44Client';
import { calculateQuantitativeScore } from './quantitativeScoring';
import { QUANTITATIVE_CATEGORIES } from './aiScoringEngine';

/**
 * Run the repair for a single assessment.
 * Returns a report object describing what was found and what was fixed.
 */
export async function repairManualDecisions(assessmentId, userId) {
  const report = {
    assessmentId,
    scanned: 0,
    alreadyCorrect: 0,
    repaired: 0,
    notRecoverable: [],
    errors: [],
  };

  // Load all quantitative test items
  const testItems = await base44.entities.TestItem.filter(
    { test_version: 'Course_65_Items_2026', quantitative_item: true },
    'item_number', 100
  );
  const quantItems = testItems.filter(ti =>
    QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  // Load all scorings and reviews for this assessment
  const [allScorings, allReviews, responses] = await Promise.all([
    base44.entities.AIScoring.filter({ assessment_id: assessmentId }, 'item_number', 200),
    base44.entities.ScoringReview.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
  ]);

  // Build maps
  const scoringByItem = {};
  allScorings.forEach(s => {
    if (s.prompt_version?.startsWith('superseded_')) return;
    const cur = scoringByItem[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      scoringByItem[s.item_number] = s;
    }
  });

  const reviewByItem = {};
  allReviews.forEach(r => { reviewByItem[r.item_number] = r; });

  const responseByItem = {};
  responses.forEach(r => { responseByItem[r.item_number] = r; });

  report.scanned = quantItems.length;

  for (const ti of quantItems) {
    const itemNum = ti.item_number;
    const scoring = scoringByItem[itemNum];
    const review = reviewByItem[itemNum];
    const response = responseByItem[itemNum];

    // Already has a valid authoritative final decision — nothing to repair
    const hasValidFinal = review && review.final_score && (
      review.review_status === 'Accepted' ||
      review.review_status === 'Overridden' ||
      review.review_status === 'HumanDecisionRequired'
    );
    if (hasValidFinal) {
      report.alreadyCorrect++;
      continue;
    }

    // Check: is there a ScoringReview record that has a final_score but wrong/missing review_status?
    // This includes Pending reviews where the user saved a score via the edit form.
    if (review && review.final_score) {
      try {
        await base44.entities.ScoringReview.update(review.id, {
          review_status: 'HumanDecisionRequired',
          reviewed_by: review.reviewed_by || userId,
          reviewed_at: review.reviewed_at || new Date().toISOString(),
        });
        report.repaired++;
        continue;
      } catch (err) {
        report.errors.push({ itemNum, error: err.message });
        continue;
      }
    }

    // Check: scoring with proposal_source=HumanOnly — the Professional intended to score this manually
    // but the ScoringReview was never created (or was created without a final_score)
    if (scoring && scoring.proposal_source === 'HumanOnly' && scoring.proposed_score) {
      try {
        const data = {
          assessment_id: assessmentId,
          response_id: response?.id || scoring.response_id || '',
          ai_scoring_id: scoring.id,
          item_number: itemNum,
          review_status: 'HumanDecisionRequired',
          final_score: scoring.proposed_score,
          final_focus_code: scoring.focus_code || 'NotApplicable',
          final_pathology_flag: scoring.pathology_flag || false,
          reviewer_reason: 'תוקן אוטומטית — החלטה ידנית קיימת שוחזרה',
          reviewed_by: userId,
          reviewed_at: new Date().toISOString(),
        };
        if (review?.id) {
          await base44.entities.ScoringReview.update(review.id, data);
        } else {
          await base44.entities.ScoringReview.create(data);
        }
        report.repaired++;
      } catch (err) {
        report.errors.push({ itemNum, error: err.message });
      }
      continue;
    }

    // Cannot recover — no stored score to use
    report.notRecoverable.push({ itemNum, reason: 'אין ציון שמור לשחזור' });
  }

  // Recalculate quantitative profile after repair
  if (report.repaired > 0) {
    try {
      await calculateQuantitativeScore(assessmentId);
    } catch { /* non-critical */ }
  }

  return report;
}