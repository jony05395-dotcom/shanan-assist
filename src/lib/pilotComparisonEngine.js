/**
 * Pilot Evaluation Comparison Engine — v0.4A
 * Versioned, non-destructive pilot snapshots.
 * Deterministic comparison of AI vs human-reviewed scores.
 * No AI integration.
 */
import { base44 } from '@/api/base44Client';
import { QUANTITATIVE_CATEGORIES } from '@/lib/aiScoringEngine';
import { hasAuthoritativeFinalDecision, resolveFinalScore, CANONICAL_SCORES } from '@/lib/decisionHelpers';

export const ERROR_TYPES = {
  P_vs_O_confusion: 'P vs O בלבול',
  O_vs_S_confusion: 'O vs S בלבול',
  Emotion_instead_of_difficulty_source: 'רגש במקום מקור קושי',
  Positive_negative_wording_bias: 'הטיה בניסוח חיובי/שלילי',
  Active_vs_impulsive_coping: 'התמודדות פעילה vs אימפולסיבית',
  Incorrect_rejection_R: 'דחייה שגויה (R)',
  Overconfidence: 'ביטחון עודף',
  Ignored_sentence_stem: 'התעלמות מתחילית המשפט',
  Language_or_slang_bias: 'הטיה בשפה או סלנג',
  Unsupported_clinical_inference: 'סקירה קלינית ללא תמיכה',
  Human_scoring_error: 'שגיאת ציינון אנושית',
  Genuine_ambiguity: 'דו-משמעות גנואית',
  Technical_failure: 'כשל טכני',
  Other: 'אחר',
};

/**
 * Calculate pilot evaluation for one assessment
 */
export async function calculatePilotEvaluation(assessmentId, snapshotType = 'RefreshedComparison') {
  // Load data with defensive error handling
  let assessment, testItems, responses, aiScorings, scoringReviews, quantSnapshot;
  
  try {
    const results = await Promise.all([
      base44.entities.Assessment.filter({ id: assessmentId }),
      base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
      base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
      base44.entities.AIScoring.filter({ assessment_id: assessmentId }, 'item_number', 100),
      base44.entities.ScoringReview.filter({ assessment_id: assessmentId }, 'item_number', 100),
      base44.entities.QuantitativeScoreSnapshot.filter({ assessment_id: assessmentId }, '-created_date', 1),
    ]);
    [assessment, testItems, responses, aiScorings, scoringReviews, quantSnapshot] = results;
  } catch (err) {
    throw new Error(`Failed to load assessment data: ${err.message}`);
  }

  const ass = assessment?.[0];
  if (!ass) throw new Error('Assessment not found');

  // Ensure arrays exist
  testItems = testItems || [];
  responses = responses || [];
  aiScorings = aiScorings || [];
  scoringReviews = scoringReviews || [];
  quantSnapshot = quantSnapshot || [];

  // Get quantitative items only
  const quantItems = testItems.filter(ti =>
    ti.quantitative_item && QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  if (quantItems.length === 0) {
    throw new Error('No quantitative items found in test version');
  }

  // Build maps
  const itemMap = {};
  quantItems.forEach(ti => { itemMap[ti.item_number] = ti; });

  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });

  // Keep only the latest non-superseded AI scoring per item.
  // EXCLUDE MockAI proposals — they must never count toward official pilot metrics.
  const activeAIScorings = {};
  let mockAIItemCount = 0;
  aiScorings.forEach(s => {
    if (s.prompt_version?.startsWith('superseded_')) return;
    // AI-Cost-1B: exclude MockAI output from official comparison
    if (s.model_name === 'MockAI' || s.prompt_version === 'mock-test') {
      mockAIItemCount++;
      return;
    }
    const cur = activeAIScorings[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      activeAIScorings[s.item_number] = s;
    }
  });

  // Build review map by item_number — keep the NEWEST review if duplicates exist.
  // Do NOT rely on ai_scoring_id (reruns create new AIScoring while review points to old one).
  const reviewMap = {};
  scoringReviews.forEach(r => {
    if (r && r.item_number && r.assessment_id === assessmentId) {
      const cur = reviewMap[r.item_number];
      if (!cur || new Date(r.created_date) > new Date(cur.created_date)) {
        reviewMap[r.item_number] = r;
      }
    }
  });

  const quantSnap = quantSnapshot?.[0] || null;

  // Compare
  let totalItems = quantItems.length;
  let finalizedByProfessionalCount = 0;
  let comparableItems = 0;
  let exactAgreements = 0;
  let focusCodeComparableItems = 0;
  let focusCodeAgreements = 0;
  let acceptedWithoutChange = 0;
  let overriddenItems = 0;
  let unresolved = 0;
  let pendingReviewItems = 0;
  let notComparableNoProposalCount = 0;
  let notComparableTechnicalFailureCount = 0;

  const aiHighConfErrors = {};
  const aiMediumConfErrors = {};
  const aiLowConfErrors = {};

  const categoryComparison = {};
  const itemComparisons = [];

  quantItems.forEach(item => {
    const itemNum = item.item_number;
    const aiScoring = activeAIScorings[itemNum];
    const response = responseMap[itemNum];
    
    // SAFE: Retrieve review record without crashing if missing
    const review = reviewMap[itemNum] ?? null;
    
    // Resolve final human decision using shared helper (covers HumanDecisionRequired,
    // Pending+final_score, and Accepted fallback to AI score for legacy records).
    const reviewStatus = review?.review_status ?? 'Pending';
    const isProfessionalFinalized = hasAuthoritativeFinalDecision(review);
    let humanFinalScore = resolveFinalScore(review, aiScoring);
    let humanFinalFocusCode = review?.final_focus_code ?? null;
    // Fallback focus code for Accepted legacy records
    if (reviewStatus === 'Accepted' && !humanFinalFocusCode && aiScoring?.status !== 'Failed') {
      humanFinalFocusCode = aiScoring?.focus_code ?? null;
    }

    // Count all professionally finalized items regardless of AI availability
    if (isProfessionalFinalized) finalizedByProfessionalCount++;

    // Initialize category
    if (!categoryComparison[item.category_number]) {
      categoryComparison[item.category_number] = {
        category: item.category_number,
        ai_positive_count: 0,
        human_final_positive_count: 0,
        absolute_difference: 0,
        items: [],
      };
    }

    // --- Case 1: AI technical failure ---
    if (aiScoring?.status === 'Failed') {
      // If professional finalized despite failure → not_comparable (no system proposal to compare)
      const agrStatus = isProfessionalFinalized
        ? 'not_comparable_technical_failure'
        : 'technical_failure';
      itemComparisons.push({
        item_number: itemNum,
        category: item.category_number,
        stem: item.sentence_stem || '—',
        response_text: response?.response_text || '(ריק)',
        ai_score: null,
        ai_focus_code: null,
        ai_confidence: null,
        ai_explanation: aiScoring?.error_message || 'כשל טכני',
        ai_status: 'Failed',
        human_final_score: humanFinalScore,
        human_final_focus_code: humanFinalFocusCode,
        review_status: reviewStatus,
        agreement_status: agrStatus,
        error_categories: [],
        evaluator_comment: '',
      });
      if (!isProfessionalFinalized) unresolved++;
      else notComparableTechnicalFailureCount++;
      return;
    }

    // --- Case 2: No AI result at all (HumanOnly / missing) ---
    if (!aiScoring) {
      if (isProfessionalFinalized) {
        // Professional scored manually — not comparable, no proposal
        itemComparisons.push({
          item_number: itemNum,
          category: item.category_number,
          stem: item.sentence_stem || '—',
          response_text: response?.response_text || '(ריק)',
          ai_score: null,
          ai_focus_code: null,
          ai_confidence: null,
          ai_explanation: null,
          ai_status: 'NotFound',
          human_final_score: humanFinalScore,
          human_final_focus_code: humanFinalFocusCode,
          review_status: reviewStatus,
          agreement_status: 'not_comparable_no_proposal',
          error_categories: [],
          evaluator_comment: '',
        });
        notComparableNoProposalCount++;
      } else {
        // No AI, no human decision yet
        itemComparisons.push({
          item_number: itemNum,
          category: item.category_number,
          stem: item.sentence_stem || '—',
          response_text: response?.response_text || '(ריק)',
          ai_score: null,
          ai_focus_code: null,
          ai_confidence: null,
          ai_explanation: null,
          ai_status: 'NotFound',
          human_final_score: null,
          human_final_focus_code: null,
          review_status: 'ממתין לבקרת מעריך',
          agreement_status: 'not_comparable',
          error_categories: [],
          evaluator_comment: '',
        });
        pendingReviewItems++;
      }
      return;
    }

    // --- Case 3: AI exists but no finalized Professional decision yet ---
    if (!isProfessionalFinalized || !humanFinalScore) {
      itemComparisons.push({
        item_number: itemNum,
        category: item.category_number,
        stem: item.sentence_stem || '—',
        response_text: response?.response_text || '(ריק)',
        ai_score: aiScoring.proposed_score || null,
        ai_focus_code: aiScoring.focus_code || null,
        ai_confidence: aiScoring.confidence || null,
        ai_explanation: aiScoring.explanation || null,
        ai_status: aiScoring.status || 'Pending',
        human_final_score: null,
        human_final_focus_code: null,
        review_status: 'ממתין לבקרת מעריך',
        agreement_status: 'not_comparable',
        error_categories: [],
        evaluator_comment: '',
      });
      pendingReviewItems++;
      return;
    }

    // Now we have both AI and human scores - COMPARABLE
    comparableItems++;

    // Primary score agreement
    const scoreAgrees = aiScoring.proposed_score === humanFinalScore;
    if (scoreAgrees) {
      exactAgreements++;
    }

    // Focus code agreement (only if both have focus codes and not NotApplicable)
    let focusCodeAgrees = false;
    const isFocusComparable =
      item.category_number === 1 || item.category_number === 2; // Only cat 1–2 use focus codes
    if (isFocusComparable && aiScoring.focus_code !== 'NotApplicable' && humanFinalFocusCode !== 'NotApplicable') {
      focusCodeComparableItems++;
      focusCodeAgrees = aiScoring.focus_code === humanFinalFocusCode;
      if (focusCodeAgrees) {
        focusCodeAgreements++;
      }
    }

    // Accepted vs Overridden
    if (reviewStatus === 'Accepted') {
      acceptedWithoutChange++;
    } else if (reviewStatus === 'Overridden') {
      overriddenItems++;
    }

    // Determine agreement status
    let agreementStatus = 'exact_agreement';
    if (!scoreAgrees) {
      agreementStatus = 'disagreement';
    } else if (isFocusComparable && !focusCodeAgrees && aiScoring.focus_code !== 'NotApplicable') {
      agreementStatus = 'partial_agreement';
    }

    itemComparisons.push({
      item_number: itemNum,
      category: item.category_number,
      stem: item.sentence_stem || '—',
      response_text: response?.response_text || '(ריק)',
      ai_score: aiScoring.proposed_score,
      ai_focus_code: aiScoring.focus_code,
      ai_confidence: aiScoring.confidence,
      ai_explanation: aiScoring.explanation || null,
      ai_status: aiScoring.status || 'Completed',
      human_final_score: humanFinalScore,
      human_final_focus_code: humanFinalFocusCode,
      review_status: reviewStatus,
      agreement_status: agreementStatus,
      error_categories: [],
      evaluator_comment: '',
    });

    // Error tracking by confidence (only on disagreement)
    if (!scoreAgrees) {
      const conf = aiScoring.confidence;
      if (conf === 'High') {
        aiHighConfErrors[aiScoring.proposed_score] = (aiHighConfErrors[aiScoring.proposed_score] || 0) + 1;
      } else if (conf === 'Medium') {
        aiMediumConfErrors[aiScoring.proposed_score] = (aiMediumConfErrors[aiScoring.proposed_score] || 0) + 1;
      } else if (conf === 'Low') {
        aiLowConfErrors[aiScoring.proposed_score] = (aiLowConfErrors[aiScoring.proposed_score] || 0) + 1;
      }
    }

    // Category comparison (only for comparable items)
    const catComp = categoryComparison[item.category_number];
    if (aiScoring.proposed_score === 'Plus') {
      catComp.ai_positive_count++;
    }
    if (humanFinalScore === 'Plus') {
      catComp.human_final_positive_count++;
    }
    catComp.items.push(itemNum);
  });

  // Calculate absolute differences per category
  Object.values(categoryComparison).forEach(cat => {
    cat.absolute_difference = Math.abs(cat.ai_positive_count - cat.human_final_positive_count);
  });

  // Compile error type counts
  const errorTypeCounts = {};
  Object.keys(ERROR_TYPES).forEach(et => { errorTypeCounts[et] = 0; });

  // Calculate percentages
  const scoreAgreementPercentage = comparableItems > 0 ? Math.round((exactAgreements / comparableItems) * 100) : 0;
  const focusCodeAgreementPercentage = focusCodeComparableItems > 0
    ? Math.round((focusCodeAgreements / focusCodeComparableItems) * 100)
    : 0;

  // Determine next version number (non-destructive — previous records are preserved)
  const existingEvals = await base44.entities.PilotEvaluation.filter({ assessment_id: assessmentId }, '-pilot_version', 100);
  const maxVersion = existingEvals.reduce((max, e) => Math.max(max, e.pilot_version || 1), 0);
  const nextVersion = maxVersion + 1;

  // Mark all previous Active records as Superseded
  for (const oe of existingEvals) {
    if (oe.status === 'Active') {
      await base44.entities.PilotEvaluation.update(oe.id, { status: 'Superseded' });
    }
  }

  const evaluation = {
    assessment_id: assessmentId,
    evaluator_id: ass.evaluator_id || null,
    evaluation_version: '0.4A',
    pilot_version: nextVersion,
    snapshot_type: snapshotType || 'RefreshedComparison',
    status: 'Active',
    total_items: totalItems,
    finalized_by_professional_count: finalizedByProfessionalCount,
    comparable_items: comparableItems,
    not_comparable_no_proposal_count: notComparableNoProposalCount,
    not_comparable_technical_failure_count: notComparableTechnicalFailureCount,
    exact_score_agreements: exactAgreements,
    score_agreement_percentage: scoreAgreementPercentage,
    focus_code_comparable_items: focusCodeComparableItems,
    focus_code_agreements: focusCodeAgreements,
    focus_code_agreement_percentage: focusCodeAgreementPercentage,
    ai_high_confidence_errors: Object.values(aiHighConfErrors).reduce((sum, count) => sum + count, 0),
    ai_medium_confidence_errors: Object.values(aiMediumConfErrors).reduce((sum, count) => sum + count, 0),
    ai_low_confidence_errors: Object.values(aiLowConfErrors).reduce((sum, count) => sum + count, 0),
    accepted_without_change: acceptedWithoutChange,
    overridden_items: overriddenItems,
    unresolved_items: unresolved,
    pending_review_items: pendingReviewItems,
    category_comparison_json: JSON.stringify(categoryComparison),
    error_type_counts_json: JSON.stringify(errorTypeCounts),
    evaluator_summary: mockAIItemCount > 0
      ? `⚠️ ${mockAIItemCount} פריטים עם הצעות MockAI הוחרגו מהמדדים הרשמיים. נתוני פיילוט אלו אינם מיועדים לשימוש רשמי.`
      : null,
  };

  // Create the new versioned PilotEvaluation record (never delete old ones)
  const savedEval = await base44.entities.PilotEvaluation.create(evaluation);

  // Normalize internal lowercase agreement_status into entity enum values
  const AGREEMENT_MAP = {
    exact_agreement: 'ExactAgreement',
    partial_agreement: 'PartialAgreement',
    disagreement: 'Disagreement',
    technical_failure: 'TechnicalFailure',
    not_comparable_technical_failure: 'TechnicalFailure',
    not_comparable_no_proposal: 'NotComparable',
    not_comparable: 'NotComparable',
    pending_review: 'PendingReview',
  };

  const normalizeAgreement = (ic) => {
    if (ic.review_status === 'ממתין לבקרת מעריך') return 'PendingReview';
    return AGREEMENT_MAP[ic.agreement_status] || 'NotComparable';
  };

  // Restrict optional enum fields to valid values only
  const SCORE_ENUM = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
  const FOCUS_ENUM = ['P', 'O', 'S', 'NotApplicable'];
  const CONF_ENUM = ['High', 'Medium', 'Low'];
  const REVIEW_ENUM = ['Pending', 'Accepted', 'Overridden', 'ממתין לבקרת מעריך'];
  const pick = (val, allowed) => (allowed.includes(val) ? val : null);

  // Create individual PilotItemComparison records for each item
  const itemRecords = itemComparisons.map(ic => ({
    pilot_evaluation_id: savedEval.id,
    assessment_id: assessmentId,
    item_number: ic.item_number,
    category_number: ic.category,
    test_item_id: null,
    response_id: null,
    ai_scoring_id: null,
    scoring_review_id: null,
    sentence_stem: ic.stem || null,
    response_text: ic.response_text || null,
    ai_score: pick(ic.ai_score, SCORE_ENUM),
    ai_focus_code: pick(ic.ai_focus_code, FOCUS_ENUM),
    ai_confidence: pick(ic.ai_confidence, CONF_ENUM),
    ai_explanation: ic.ai_explanation || null,
    ai_prompt_version: ic.prompt_version || null,
    human_final_score: pick(ic.human_final_score, SCORE_ENUM),
    human_final_focus_code: pick(ic.human_final_focus_code, FOCUS_ENUM),
    review_status: pick(ic.review_status, REVIEW_ENUM),
    agreement_status: normalizeAgreement(ic),
    error_category: ic.error_categories?.[0] || null,
    evaluator_comment: ic.evaluator_comment || null,
  }));

  // Batch create with error handling
  const failedItems = [];
  for (let i = 0; i < itemRecords.length; i += 10) {
    const batch = itemRecords.slice(i, i + 10);
    try {
      await base44.entities.PilotItemComparison.bulkCreate(batch);
    } catch (err) {
      // Track failed items but continue
      batch.forEach(rec => failedItems.push(rec.item_number));
    }
  }

  if (failedItems.length > 0) {
    // Mark evaluation as partial if some items failed
    await base44.entities.PilotEvaluation.update(savedEval.id, {
      evaluator_summary: `Partial: Failed items ${failedItems.join(', ')}`
    });
  }

  return { ...savedEval, failedItems };
}

/**
 * Create a refreshed comparison (new versioned snapshot, previous records preserved).
 */
export async function rebuildPilotEvaluation(assessmentId) {
  return calculatePilotEvaluation(assessmentId, 'RefreshedComparison');
}

/**
 * Create the initial baseline snapshot.
 * Records the original system proposals before any Professional edits.
 * Freezes itself immediately after creation.
 */
export async function createInitialBaseline(assessmentId, userId) {
  const pilot = await calculatePilotEvaluation(assessmentId, 'InitialBaseline');
  // Freeze the baseline so it can never be overwritten
  await base44.entities.PilotEvaluation.update(pilot.id, {
    status: 'Frozen',
    frozen_at: new Date().toISOString(),
    frozen_by_user_id: userId || null,
  });
  return { ...pilot, status: 'Frozen' };
}

/**
 * Repair legacy pilot records: mark the oldest existing active record
 * as InitialBaseline (if it has no snapshot_type set) without destroying any data.
 */
export async function repairLegacyPilotVersions(assessmentId) {
  const evals = await base44.entities.PilotEvaluation.filter(
    { assessment_id: assessmentId }, 'created_date', 100
  );
  if (evals.length === 0) return { repaired: 0 };
  let repaired = 0;
  for (let i = 0; i < evals.length; i++) {
    const e = evals[i];
    const updates = {};
    if (!e.pilot_version) updates.pilot_version = i + 1;
    if (!e.snapshot_type) updates.snapshot_type = i === 0 ? 'InitialBaseline' : 'RefreshedComparison';
    if (!e.status) updates.status = i === evals.length - 1 ? 'Active' : 'Superseded';
    if (Object.keys(updates).length > 0) {
      await base44.entities.PilotEvaluation.update(e.id, updates);
      repaired++;
    }
  }
  return { repaired };
}

/**
 * Export item comparison to CSV from PilotItemComparison records
 */
export async function exportPilotToCSV(pilotEval) {
  // Load the item records for this pilot evaluation
  const itemRecs = await base44.entities.PilotItemComparison.filter(
    { pilot_evaluation_id: pilotEval.id },
    'item_number',
    100
  );

  const headers = [
    'assessment_code',
    'item_number',
    'category',
    'sentence_stem',
    'response',
    'ai_score',
    'ai_focus_code',
    'ai_confidence',
    'ai_explanation',
    'prompt_version',
    'human_final_score',
    'human_final_focus_code',
    'review_status',
    'agreement_status',
    'error_category',
    'evaluator_comment',
  ];

  const rows = itemRecs.map(ic => [
    pilotEval.assessment_id.slice(0, 8),
    ic.item_number,
    ic.category_number,
    `"${(ic.sentence_stem || '').replace(/"/g, '""')}"`,
    `"${(ic.response_text || '').replace(/"/g, '""')}"`,
    ic.ai_score || '',
    ic.ai_focus_code || '',
    ic.ai_confidence || '',
    `"${(ic.ai_explanation || '').replace(/"/g, '""')}"`,
    ic.ai_prompt_version || '',
    ic.human_final_score || '',
    ic.human_final_focus_code || '',
    ic.review_status || '',
    ic.agreement_status || '',
    ic.error_category || '',
    `"${(ic.evaluator_comment || '').replace(/"/g, '""')}"`,
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  return csv;
}

/**
 * Export summary (one row per assessment)
 */
export function exportPilotSummaryToCSV(pilotEvals) {
  const headers = [
    'assessment_id',
    'comparable_items',
    'score_agreement_%',
    'focus_code_agreement_%',
    'overridden_items',
    'unresolved_items',
  ];

  const rows = pilotEvals.map(pe => [
    pe.assessment_id.slice(0, 8),
    pe.comparable_items,
    pe.score_agreement_percentage,
    pe.focus_code_agreement_percentage,
    pe.overridden_items,
    pe.unresolved_items,
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  return csv;
}