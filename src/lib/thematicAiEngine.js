/**
 * Thematic AI engine — Professional pathway only.
 *
 * IMPORTANT: No real AI call occurs during implementation or acceptance testing.
 * The runThematicAnalysis() function calls InvokeLLM only when explicitly triggered
 * by an authorized Professional user through the UI. All other code paths return
 * structured mock data during testing.
 *
 * Entry condition checks are deterministic and never call AI.
 */

import { base44 } from '@/api/base44Client';
import { parseConfidence, parseAlerts, THEMATIC_ATTENTION } from './thematicAttentionClassification';
import { classifyThematicProposal } from './thematicAttentionClassification';
import { hasAuthoritativeFinalDecision } from './decisionHelpers';

export const THEMATIC_PROMPT_VERSION = 'thematic_v1.0';
export const THEMATIC_KB_VERSION = 'kb_v1.0';

/**
 * Check entry conditions for a new AI thematic run.
 * Deterministic — no AI call.
 *
 * @returns {{ canRun: boolean, reason: string | null }}
 */
export function checkThematicRunConditions(assessmentId, reviews, scorings, quantSnapshot) {
  // Use shared authoritative-final-decision helper (covers Accepted, Overridden,
  // HumanDecisionRequired, and Pending+final_score legacy/repaired records).
  const finalReviews = reviews.filter(hasAuthoritativeFinalDecision);
  if (finalReviews.length < 40) {
    return {
      canRun: false,
      reason: `יש להשלים את הציינון ובקרת המעריך לפני הרצת הניתוח התמטי. (${finalReviews.length}/40 פריטים)`,
    };
  }

  // TechnicalFailure items are only blocking when NO final Professional decision covers them.
  const finalDecisionItemNums = new Set(finalReviews.map(r => r.item_number));
  const hasTechFailure = scorings.some(s =>
    s.status === 'Failed' && !finalDecisionItemNums.has(s.item_number)
  );
  if (hasTechFailure) {
    return {
      canRun: false,
      reason: 'יש כשלים טכניים בציינון הפריטים שטרם טופלו. יש לפתור אותם לפני הרצת הניתוח התמטי.',
    };
  }

  // Must have approved quantitative snapshot
  if (!quantSnapshot) {
    return {
      canRun: false,
      reason: 'לא נמצא פרופיל כמותי מאושר. יש לחשב את הפרופיל הכמותי לפני הרצת הניתוח התמטי.',
    };
  }

  return { canRun: true, reason: null };
}

/**
 * Validate that a quoted text exists within the response text.
 * Case-insensitive substring check.
 */
export function validateEvidenceQuote(quotedText, responseText) {
  if (!quotedText?.trim() || !responseText?.trim()) return false;
  return responseText.toLowerCase().includes(quotedText.trim().toLowerCase());
}

/**
 * Run thematic analysis via AI.
 * Called ONLY when an authorized Professional explicitly triggers the run.
 * Returns ThematicAnalysisRun id.
 *
 * @param {object} params
 * @param {object} params.assessment
 * @param {Array}  params.allItems        - all 65 TestItem records
 * @param {Array}  params.responses       - all 65 Response records
 * @param {Array}  params.reviews         - ScoringReview records
 * @param {object} params.quantSnapshot   - QuantitativeScoreSnapshot
 * @param {string} params.userId
 * @param {function} params.onProgress    - (message) => void
 */
export async function runThematicAnalysis({ assessment, allItems, responses, reviews, quantSnapshot, userId, onProgress }) {
  // Create run record
  const run = await base44.entities.ThematicAnalysisRun.create({
    assessment_id: assessment.id,
    started_by_user_id: userId,
    status: 'Running',
    started_at: new Date().toISOString(),
    scoring_snapshot_reference: quantSnapshot?.id || null,
    quantitative_profile_snapshot_reference: quantSnapshot?.id || null,
    prompt_version: THEMATIC_PROMPT_VERSION,
    model_name: 'claude_sonnet_4_6',
    knowledge_base_version: THEMATIC_KB_VERSION,
    response_count: responses.length,
  });

  // Update assessment
  await base44.entities.Assessment.update(assessment.id, {
    professional_thematic_status: 'Running',
    latest_thematic_analysis_run_id: run.id,
  });

  try {
    onProgress?.('מכין נתונים לניתוח...');

    // Build context for AI
    const itemMap = {};
    allItems.forEach(ti => { itemMap[ti.item_number] = ti; });
    const reviewMap = {};
    reviews.forEach(r => { reviewMap[r.item_number] = r; });

    // Build structured input using the shared authoritative-final-decision helper.
    // Covers: Accepted, Overridden, HumanDecisionRequired, Pending+final_score (legacy/repair).
    const itemsContext = allItems.map(ti => {
      const resp = responses.find(r => r.item_number === ti.item_number);
      const review = reviewMap[ti.item_number];
      const hasFinalDecision = hasAuthoritativeFinalDecision(review);
      return {
        item_number: ti.item_number,
        category_number: ti.category_number,
        sentence_stem: ti.sentence_stem,
        response_text: resp?.response_text || '',
        is_blank: resp?.is_blank || !resp?.response_text?.trim(),
        final_score: hasFinalDecision ? review.final_score : null,
        final_focus_code: hasFinalDecision ? (review.final_focus_code || null) : null,
        pathology_flag: hasFinalDecision ? (review.final_pathology_flag || false) : false,
      };
    });

    const prompt = buildThematicPrompt(itemsContext, quantSnapshot, assessment);

    onProgress?.('שולח לניתוח AI...');

    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      model: 'claude_sonnet_4_6',
      response_json_schema: THEMATIC_OUTPUT_SCHEMA,
    });

    onProgress?.('מעבד תוצאות...');

    // Process proposals
    const proposals = result?.thematic_proposals || [];
    let quickApprovalCount = 0;
    let needsReviewCount = 0;
    let requiresDecisionCount = 0;
    let technicalFailureCount = 0;

    for (const proposal of proposals) {
      // Save immutable proposal
      const savedProposal = await saveThematicProposal(assessment.id, run.id, proposal, responses);

      // Reload evidence to classify
      const evidence = await base44.entities.InitialThematicEvidence.filter({
        initial_thematic_proposal_id: savedProposal.id,
      });

      const { classification } = classifyThematicProposal(savedProposal, evidence);
      if (classification === THEMATIC_ATTENTION.QuickApproval) quickApprovalCount++;
      else if (classification === THEMATIC_ATTENTION.NeedsReview) needsReviewCount++;
      else requiresDecisionCount++;

      if (parseAlerts(savedProposal.specific_alerts).includes('TechnicalFailure')) technicalFailureCount++;

      // Update proposal with classification
      await base44.entities.InitialThematicProposal.update(savedProposal.id, {
        attention_classification: classification,
      });
    }

    // Finalize run
    await base44.entities.ThematicAnalysisRun.update(run.id, {
      status: technicalFailureCount > 0 ? 'PartiallyCompleted' : 'Completed',
      completed_at: new Date().toISOString(),
      proposal_count: proposals.length,
      quick_approval_count: quickApprovalCount,
      needs_review_count: needsReviewCount,
      requires_decision_count: requiresDecisionCount,
      technical_failure_count: technicalFailureCount,
    });

    await base44.entities.Assessment.update(assessment.id, {
      professional_thematic_status: technicalFailureCount === proposals.length ? 'Failed' : 'ReviewRequired',
      pending_thematic_quick_approval_count: quickApprovalCount,
      pending_thematic_review_count: needsReviewCount,
      pending_thematic_decision_count: requiresDecisionCount,
      thematic_technical_failure_count: technicalFailureCount,
    });

    return { success: true, runId: run.id, proposalCount: proposals.length };

  } catch (err) {
    await base44.entities.ThematicAnalysisRun.update(run.id, {
      status: 'Failed',
      completed_at: new Date().toISOString(),
      error_message: err.message || 'שגיאה לא ידועה',
    });
    await base44.entities.Assessment.update(assessment.id, {
      professional_thematic_status: 'Failed',
    });
    throw err;
  }
}

/**
 * Save a single AI-proposed thematic bundle as an immutable proposal + evidence records.
 */
async function saveThematicProposal(assessmentId, runId, proposalData, responses) {
  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });

  const alerts = [];
  let validatedSupportingCount = 0;

  // Validate all evidence
  const allEvidence = [
    ...(proposalData.supporting_evidence || []).map(e => ({ ...e, evidence_type: 'Supporting' })),
    ...(proposalData.contradicting_evidence || []).map(e => ({ ...e, evidence_type: 'Contradicting' })),
    ...(proposalData.qualifying_evidence || []).map(e => ({ ...e, evidence_type: 'Qualifying' })),
  ];

  // Check structural completeness
  if (!proposalData.observation_text?.trim()) alerts.push('TechnicalFailure');
  if (!proposalData.theme_text?.trim()) alerts.push('TechnicalFailure');
  if (!proposalData.integrative_hypothesis?.trim()) alerts.push('UnsupportedHypothesis');
  if (!proposalData.system_explanation?.trim()) alerts.push('TechnicalFailure');

  // Check for diagnostic wording
  if (hasDiagnosticWording(proposalData.integrative_hypothesis || '')) {
    alerts.push('DiagnosticWording');
  }

  // Check for safety content
  if (hasSafetyContent(proposalData)) {
    alerts.push('SensitiveSafetyContent');
  }

  // Validate evidence quotes
  let evidenceValidationFailed = false;
  const evidenceToSave = [];

  for (const ev of allEvidence) {
    const resp = responseMap[ev.item_number];
    const isValid = resp && ev.quoted_text ? validateEvidenceQuote(ev.quoted_text, resp.response_text) : false;

    if (!isValid && ev.evidence_type === 'Supporting') {
      evidenceValidationFailed = true;
    }

    if (ev.evidence_type === 'Supporting' && isValid) {
      validatedSupportingCount++;
    }

    evidenceToSave.push({
      response_id: resp?.id || '',
      item_number: ev.item_number,
      evidence_type: ev.evidence_type,
      quoted_text: ev.quoted_text || '',
      evidence_explanation: ev.evidence_explanation || '',
      quote_validated: isValid,
      validation_failure_reason: isValid ? null : 'ציטוט לא נמצא בתגובה המקורית',
    });
  }

  if (evidenceValidationFailed) {
    alerts.push('EvidenceQuoteValidationFailure');
  }

  // Check minimum evidence
  if (validatedSupportingCount < 2) {
    alerts.push('InsufficientSupportingEvidence');
  }

  // Single item dependence
  const supportingItems = evidenceToSave.filter(e => e.evidence_type === 'Supporting' && e.quote_validated);
  const uniqueItems = new Set(supportingItems.map(e => e.item_number));
  if (uniqueItems.size <= 1 && validatedSupportingCount > 0) {
    alerts.push('SingleItemDependence');
  }

  // Determine contradicting evidence checked state
  const hasContradicting = (proposalData.contradicting_evidence || []).length > 0;
  const contradictingChecked = proposalData.contradicting_evidence_checked === true
    ? 'Checked_None_Found'
    : hasContradicting ? 'Checked_Found' : 'NotChecked';

  const hasQualifying = (proposalData.qualifying_evidence || []).length > 0;
  const qualifyingChecked = proposalData.qualifying_evidence_checked === true
    ? 'Checked_None_Found'
    : hasQualifying ? 'Checked_Found' : 'NotChecked';

  // Parse confidence
  const rawConf = proposalData.confidence ?? 0.5;
  const { label: confLabel, value: confValue } = parseConfidence(rawConf);

  // Save immutable proposal
  const savedProposal = await base44.entities.InitialThematicProposal.create({
    assessment_id: assessmentId,
    thematic_analysis_run_id: runId,
    proposal_key: proposalData.proposal_key || `proposal_${Date.now()}`,
    title: proposalData.title || 'תמה ללא כותרת',
    category_number: proposalData.category_number || 'CrossCategory',
    observation_text: proposalData.observation_text || '',
    theme_text: proposalData.theme_text || '',
    integrative_hypothesis: proposalData.integrative_hypothesis || '',
    system_explanation: proposalData.system_explanation || '',
    confidence: confValue,
    confidence_label: confLabel,
    specific_alerts: JSON.stringify(alerts),
    contradicting_evidence_checked: contradictingChecked,
    qualifying_evidence_checked: qualifyingChecked,
    prompt_version: THEMATIC_PROMPT_VERSION,
    model_name: 'claude_sonnet_4_6',
    knowledge_base_version: THEMATIC_KB_VERSION,
    immutable: true,
    validated_evidence_count: validatedSupportingCount,
  });

  // Save evidence records
  for (const ev of evidenceToSave) {
    await base44.entities.InitialThematicEvidence.create({
      ...ev,
      initial_thematic_proposal_id: savedProposal.id,
      assessment_id: assessmentId,
    });
  }

  return savedProposal;
}

function hasDiagnosticWording(text) {
  const diagnosticPatterns = [
    /הפרעת/, /disorder/, /אבחנה/, /diagnosis/, /פתולוגי/,
    /מאניה/, /דיכאון/, /סכיזופרניה/, /פסיכוזה/, /נרקיסיסט/,
  ];
  return diagnosticPatterns.some(p => p.test(text));
}

function hasSafetyContent(proposalData) {
  const safetyPatterns = [
    /פגיעה עצמית/, /אובדנ/, /אלימות/, /suicid/, /self.harm/,
    /הרג/, /מוות עצמי/,
  ];
  const allText = [
    proposalData.observation_text,
    proposalData.theme_text,
    proposalData.integrative_hypothesis,
  ].join(' ').toLowerCase();
  return safetyPatterns.some(p => p.test(allText));
}

function buildThematicPrompt(itemsContext, quantSnapshot, assessment) {
  return `
אתה מערכת ניתוח תמטי מקצועית למבחן שנן.

משימה:
נתח את התשובות הבאות וספק הצעות תמטיות מובנות.

כללים חשובים:
1. כל הצעה חייבת להכיל שלוש שכבות נפרדות: תצפית (observation_text), תמה (theme_text), והשערה אינטגרטיבית (integrative_hypothesis)
2. תצפית — מה מופיע בפועל בתשובות, ללא פרשנות רחבה
3. תמה — דפוס המחבר לפחות שתי תשובות שונות
4. השערה — פרשנות מקצועית זהירה, לא אבחנה
5. כל ראיה חייבת לכלול ציטוט מדויק מהתשובה המקורית
6. אל תוסיף ראיות שלא מופיעות בטקסט
7. ציין ראיות סותרות ומסייגות כאשר קיימות
8. אם בדקת ולא מצאת ראיות סותרות — ציין contradicting_evidence_checked: true

נתוני הערכה:
${JSON.stringify(itemsContext.slice(0, 65), null, 2)}

פרופיל כמותי:
${quantSnapshot ? JSON.stringify({ total_positive: quantSnapshot.total_positive, total_negative: quantSnapshot.total_negative, final_score: quantSnapshot.final_score }, null, 2) : 'לא זמין'}

החזר JSON מובנה בלבד.
`.trim();
}

const THEMATIC_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    thematic_proposals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          proposal_key:           { type: 'string' },
          title:                  { type: 'string' },
          category_number:        { type: 'string' },
          observation_text:       { type: 'string' },
          theme_text:             { type: 'string' },
          integrative_hypothesis: { type: 'string' },
          system_explanation:     { type: 'string' },
          confidence:             { type: 'number' },
          contradicting_evidence_checked: { type: 'boolean' },
          qualifying_evidence_checked:    { type: 'boolean' },
          supporting_evidence: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                item_number:          { type: 'number' },
                quoted_text:          { type: 'string' },
                evidence_explanation: { type: 'string' },
              },
            },
          },
          contradicting_evidence: { type: 'array', items: { type: 'object' } },
          qualifying_evidence:    { type: 'array', items: { type: 'object' } },
        },
      },
    },
  },
};

/**
 * Sync assessment thematic counts from current state.
 * Called after any approval/rejection action.
 */
export async function syncThematicCounts(assessmentId, proposals, evidenceByProposalId, findings) {
  const counts = {
    pending_thematic_quick_approval_count: 0,
    pending_thematic_review_count: 0,
    pending_thematic_decision_count: 0,
    approved_thematic_count: 0,
    edited_thematic_count: 0,
    rejected_thematic_count: 0,
    manual_thematic_count: 0,
    thematic_technical_failure_count: 0,
  };

  // Build map of reviewed proposals
  const reviewedProposalIds = new Set();
  findings.forEach(f => {
    if (f.initial_thematic_proposal_id) reviewedProposalIds.add(f.initial_thematic_proposal_id);
    if (f.review_status === 'Approved') counts.approved_thematic_count++;
    else if (f.review_status === 'Edited') counts.edited_thematic_count++;
    else if (f.review_status === 'Rejected') counts.rejected_thematic_count++;
    else if (f.review_status === 'ManuallyAdded' || f.source_type === 'ProfessionalManual') counts.manual_thematic_count++;
  });

  proposals.filter(p => !reviewedProposalIds.has(p.id)).forEach(p => {
    const evidence = evidenceByProposalId[p.id] || [];
    const { classification } = classifyThematicProposal(p, evidence);
    if (classification === THEMATIC_ATTENTION.QuickApproval) counts.pending_thematic_quick_approval_count++;
    else if (classification === THEMATIC_ATTENTION.NeedsReview) counts.pending_thematic_review_count++;
    else counts.pending_thematic_decision_count++;
    if (parseAlerts(p.specific_alerts).includes('TechnicalFailure')) counts.thematic_technical_failure_count++;
  });

  await base44.entities.Assessment.update(assessmentId, counts);

  // Determine overall thematic status
  const totalPending = counts.pending_thematic_quick_approval_count +
    counts.pending_thematic_review_count + counts.pending_thematic_decision_count;
  const hasApproved = counts.approved_thematic_count > 0 || counts.edited_thematic_count > 0;

  let status = 'NotStarted';
  if (proposals.length > 0 || findings.length > 0) {
    if (totalPending === 0 && hasApproved) status = 'Completed';
    else if (totalPending > 0 && hasApproved) status = 'PartiallyCompleted';
    else if (totalPending > 0) status = 'ReviewRequired';
    else if (counts.thematic_technical_failure_count > 0 && !hasApproved) status = 'Failed';
  }

  await base44.entities.Assessment.update(assessmentId, { professional_thematic_status: status });
  return counts;
}