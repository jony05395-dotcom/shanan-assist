/**
 * Validation rules for thematic analysis v0.3A
 */

export const validateThematicFinding = (finding) => {
  const errors = [];

  // Required fields
  if (!finding.observation_text?.trim()) {
    errors.push('תצפית מבוססת טקסט היא חובה');
  }

  if (!finding.theme_name?.trim()) {
    errors.push('שם התמה הוא חובה');
  }

  // Supporting items validation
  let supporting = [];
  try {
    supporting = JSON.parse(finding.supporting_item_numbers || '[]');
  } catch {
    supporting = [];
  }

  if (supporting.length === 0) {
    errors.push('יש לבחור לפחות פריט תומך אחד');
  }

  // High confidence requires at least 2 supporting items
  if (finding.confidence === 'High' && supporting.length < 2) {
    errors.push('ביטחון גבוה דורש לפחות שני פריטים תומכים');
  }

  return { valid: errors.length === 0, errors };
};

export const validateCrossCategoryTheme = (finding, supportingItems) => {
  const errors = [];

  let supporting = [];
  try {
    supporting = JSON.parse(finding.supporting_item_numbers || '[]');
  } catch {
    supporting = [];
  }

  if (supporting.length < 2) {
    errors.push('תמה בין-קטגוריאלית דורשת לפחות שני פריטים תומכים');
  }

  // Check that supporting items come from at least 2 categories
  const categories = new Set();
  supporting.forEach(itemNum => {
    const item = supportingItems.find(si => si.item_number === itemNum);
    if (item) {
      categories.add(String(item.category_number));
    }
  });

  if (categories.size < 2) {
    errors.push('תמה בין-קטגוריאלית חייבת לכלול פריטים מלפחות שתי קטגוריות שונות');
  }

  return { valid: errors.length === 0, errors };
};

/**
 * Validates that a report may be finalized.
 * @param {object|null} quantSnapshot — latest QuantitativeScoreSnapshot
 * @param {Array} approvedFindings — ThematicFinding records with Approved/Edited/ManuallyAdded status
 * @param {object} report — current ReportDraft object
 */
export const validateReportApproval = (quantSnapshot, approvedFindings, report) => {
  const errors = [];

  // 1. Quantitative snapshot required
  if (!quantSnapshot) {
    errors.push('לא ניתן לאשר את הדוח לפני השלמת הפרופיל הכמותי.');
  } else {
    let unresolvedUS = [];
    let missingItems = [];
    try {
      unresolvedUS = JSON.parse(quantSnapshot.unresolved_us_item_numbers || '[]');
      missingItems = JSON.parse(quantSnapshot.missing_item_numbers || '[]');
    } catch { /* silent */ }

    if (unresolvedUS.length > 0) {
      errors.push(`פריטי US שטרם הוכרעו: ${unresolvedUS.join(', ')}`);
    }
    if (missingItems.length > 0) {
      errors.push(`פריטים ללא ציונים: ${missingItems.join(', ')}`);
    }
  }

  // 2. At least one approved Professional thematic finding
  const validFindings = (approvedFindings || []).filter(f =>
    ['Approved', 'Edited', 'ManuallyAdded'].includes(f.review_status)
  );
  if (validFindings.length === 0) {
    errors.push('יש לאשר לפחות תמה מקצועית אחת לפני אישור הדוח.');
  }

  // 3. Non-empty report content
  if (report) {
    const REPORT_KEYS = [
      'quantitative_summary', 'thematic_summary', 'strengths_text',
      'difficulty_areas_text', 'limitations_text', 'final_summary',
    ];
    const hasContent = REPORT_KEYS.some(k => report[k]?.trim?.());
    if (!hasContent) {
      errors.push('הדוח אינו מכיל תוכן. יש למלא לפחות סעיף אחד לפני האישור.');
    }
  }

  return { valid: errors.length === 0, errors };
};