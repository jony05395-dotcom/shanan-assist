/**
 * Deterministic thematic attention classification.
 * No AI calls. Classifies each InitialThematicProposal.
 *
 * QuickApproval  — high confidence, full structure, ≥2 validated supporting evidence, no blocking alerts
 * NeedsReview    — medium confidence, valid but limited evidence, correctable alerts
 * RequiresDecision — low confidence, structural problems, blocking alerts, safety content
 */

export const THEMATIC_ATTENTION = {
  QuickApproval:    'QuickApproval',
  NeedsReview:      'NeedsReview',
  RequiresDecision: 'RequiresDecision',
};

/**
 * Alert codes that always block QuickApproval.
 */
const BLOCKING_ALERTS = new Set([
  'StrongContradictingEvidence',
  'DiagnosticWording',
  'UnsupportedHypothesis',
  'SensitiveSafetyContent',
  'EvidenceQuoteValidationFailure',
  'ConflictingThemes',
  'TechnicalFailure',
  'SingleItemDependence',
  'InsufficientSupportingEvidence',
]);

/**
 * Parse confidence value (0-1 number or 'High'/'Medium'/'Low' string).
 * Returns { label: 'High'|'Medium'|'Low', value: number }
 */
export function parseConfidence(confidence) {
  if (typeof confidence === 'number') {
    if (confidence >= 0.85) return { label: 'High', value: confidence };
    if (confidence >= 0.60) return { label: 'Medium', value: confidence };
    return { label: 'Low', value: confidence };
  }
  // String label
  if (confidence === 'High') return { label: 'High', value: 0.9 };
  if (confidence === 'Medium') return { label: 'Medium', value: 0.7 };
  return { label: 'Low', value: 0.4 };
}

/**
 * Classify a single thematic proposal.
 *
 * @param {object} proposal   - InitialThematicProposal record
 * @param {Array}  evidence   - InitialThematicEvidence records for this proposal
 * @returns {{ classification: string, reason: string }}
 */
export function classifyThematicProposal(proposal, evidence = []) {
  if (!proposal) return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'אין הצעה' };

  const { label: confLabel } = parseConfidence(proposal.confidence);
  const alerts = parseAlerts(proposal.specific_alerts);

  // Structural completeness check
  const isStructurallyComplete = !!(
    proposal.observation_text?.trim() &&
    proposal.theme_text?.trim() &&
    proposal.integrative_hypothesis?.trim() &&
    proposal.system_explanation?.trim()
  );

  // Evidence analysis
  const supportingEvidence = evidence.filter(e => e.evidence_type === 'Supporting' && e.quote_validated);
  const validatedSupportingCount = supportingEvidence.length;
  const uniqueResponseIds = new Set(supportingEvidence.map(e => e.response_id));
  const hasTwoDistinctResponses = uniqueResponseIds.size >= 2;

  const contradictingChecked = proposal.contradicting_evidence_checked !== 'NotChecked';
  const qualifyingChecked = proposal.qualifying_evidence_checked !== 'NotChecked';

  const hasBlockingAlert = alerts.some(a => BLOCKING_ALERTS.has(a));
  const hasSafetyContent = alerts.includes('SensitiveSafetyContent');
  const hasTechnicalFailure = alerts.includes('TechnicalFailure');

  // RequiresDecision conditions (highest priority)
  if (hasTechnicalFailure) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'כשל טכני בניתוח' };
  }
  if (hasSafetyContent) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'התוכן מחייב בדיקה מקצועית ישירה ואינו מתאים לאישור מהיר' };
  }
  if (confLabel === 'Low') {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'ביטחון נמוך' };
  }
  if (validatedSupportingCount < 1) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'אין ראיות תומכות מאומתות' };
  }
  if (alerts.includes('EvidenceQuoteValidationFailure')) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'כשל אימות ציטוט ראיה' };
  }
  if (alerts.includes('StrongContradictingEvidence')) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'ראיות סותרות חזקות' };
  }
  if (alerts.includes('DiagnosticWording')) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'ניסוח אבחוני' };
  }
  if (alerts.includes('UnsupportedHypothesis')) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'השערה לא מגובה' };
  }
  if (alerts.includes('SingleItemDependence') && validatedSupportingCount < 2) {
    return { classification: THEMATIC_ATTENTION.RequiresDecision, reason: 'התמה תלויה בפריט יחיד' };
  }

  // QuickApproval conditions (only when all gates pass)
  if (
    confLabel === 'High' &&
    isStructurallyComplete &&
    validatedSupportingCount >= 2 &&
    hasTwoDistinctResponses &&
    contradictingChecked &&
    qualifyingChecked &&
    !hasBlockingAlert
  ) {
    return { classification: THEMATIC_ATTENTION.QuickApproval, reason: 'ביטחון גבוה, מבנה מלא, ≥2 ראיות מאומתות' };
  }

  // NeedsReview — everything else that isn't RequiresDecision
  return { classification: THEMATIC_ATTENTION.NeedsReview, reason: 'ביטחון בינוני או ראיות מוגבלות' };
}

/**
 * Compute thematic triage summary counts.
 */
export function computeThematicTriageSummary(proposals, evidenceByProposalId, findings) {
  const counts = {
    quickApproval: 0,
    needsReview: 0,
    requiresDecision: 0,
    approved: 0,
    edited: 0,
    rejected: 0,
    manual: 0,
    failed: 0,
  };

  // Count final findings
  if (findings) {
    findings.forEach(f => {
      if (f.review_status === 'Approved') counts.approved++;
      else if (f.review_status === 'Edited') counts.edited++;
      else if (f.review_status === 'Rejected') counts.rejected++;
      else if (f.review_status === 'ManuallyAdded' || f.source_type === 'ProfessionalManual') counts.manual++;
    });
  }

  // Count proposals not yet reviewed
  proposals.forEach(p => {
    const evidence = evidenceByProposalId[p.id] || [];
    const { classification } = classifyThematicProposal(p, evidence);
    if (classification === THEMATIC_ATTENTION.QuickApproval) counts.quickApproval++;
    else if (classification === THEMATIC_ATTENTION.NeedsReview) counts.needsReview++;
    else counts.requiresDecision++;
    if (parseAlerts(p.specific_alerts).includes('TechnicalFailure')) counts.failed++;
  });

  return counts;
}

/**
 * Get proposals eligible for bulk QuickApproval.
 * Server-side revalidation: re-checks every condition.
 */
export function getEligibleThematicProposals(proposals, evidenceByProposalId, existingFindingsByProposalId, runId) {
  return proposals.filter(p => {
    // Must belong to active run
    if (runId && p.thematic_analysis_run_id !== runId) return false;

    // Must not already have a final decision
    if (existingFindingsByProposalId[p.id]) return false;

    const evidence = evidenceByProposalId[p.id] || [];
    const { classification } = classifyThematicProposal(p, evidence);
    return classification === THEMATIC_ATTENTION.QuickApproval;
  });
}

/** Parse specific_alerts JSON string to array of strings. */
export function parseAlerts(specific_alerts) {
  if (!specific_alerts) return [];
  try {
    const parsed = JSON.parse(specific_alerts);
    if (Array.isArray(parsed)) {
      return parsed.map(a => (typeof a === 'string' ? a : a?.code || '')).filter(Boolean);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Hebrew labels for alert codes.
 */
export const ALERT_LABELS = {
  SingleItemDependence:          'התמה מבוססת בעיקר על פריט יחיד',
  InsufficientSupportingEvidence:'ראיות תומכות אינן מספיקות לתמה מגובשת',
  StrongContradictingEvidence:   'קיימות ראיות סותרות חזקות הדורשות הכרעה מקצועית',
  MissingQualifyingEvidenceReview:'לא נבדקו ראיות מסייגות',
  ObservationInterpretationBlur: 'הגבול בין תצפית לפרשנות אינו ברור',
  UnsupportedHypothesis:         'ההשערה האינטגרטיבית אינה מגובה מספיק על ידי התמה',
  DiagnosticWording:             'הניסוח מכיל שפה אבחונית שאינה מתאימה',
  OverlyCategoricalWording:      'הניסוח קטגורי מדי ואינו מאפשר גמישות',
  EvidenceQuoteValidationFailure:'ציטוט הראיה לא אומת מול התגובה המקורית',
  SensitiveSafetyContent:        'התוכן מחייב בדיקה מקצועית ישירה ואינו מתאים לאישור מהיר',
  ConflictingThemes:             'קיים קונפליקט בין תמות שונות',
  TechnicalFailure:              'כשל טכני בניתוח — נדרשת בדיקה',
};

export const CONFIDENCE_LABELS = {
  High:   'גבוה',
  Medium: 'בינוני',
  Low:    'נמוך',
};