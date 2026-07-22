/**
 * Report Draft Engine — Phase D
 *
 * Generates and manages report drafts from approved thematic findings
 * and finalized quantitative profile.
 *
 * Only approved/edited/manually_added themes enter the report.
 * Rejected/pending themes are excluded.
 * Safety language is applied to all generated text.
 */
import { base44 } from '@/api/base44Client';
import { sanitizeText, SAFETY_INSTRUCTIONS } from './safetyLanguage';

const CATEGORY_NAMES = {
  1: 'יעדים ושאיפות',
  2: 'מקורות קושי',
  3: 'אסטרטגיות התמודדות',
  4: 'דימוי עצמי / הערכה עצמית',
  5: 'דימוי הילד',
  6: 'דימוי ההורה',
};

/**
 * Load all data needed for report generation.
 */
export async function loadReportData(assessmentId) {
  const [assessment, findings, snapshots, responses, reviews] = await Promise.all([
    base44.entities.Assessment.filter({ id: assessmentId }),
    base44.entities.ThematicFinding.filter({ assessment_id: assessmentId }, '-created_date', 200),
    base44.entities.QuantitativeScoreSnapshot.filter({ assessment_id: assessmentId }, '-created_date', 1),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.ScoringReview.filter({ assessment_id: assessmentId }, 'item_number', 100),
  ]);

  return {
    assessment: assessment[0],
    findings,
    quantSnapshot: snapshots[0] || null,
    responses,
    reviews,
  };
}

/**
 * Get themes that are approved for report inclusion.
 */
export function getApprovedThemes(findings) {
  return findings.filter(f =>
    ['approved', 'edited', 'manually_added'].includes(f.status)
  );
}

function generateOpeningCaution() {
  return 'דוח זה הוא טיוטה מסייעת AI המבוססת על מבחן שנן (Shanan Sentence Completion Test). אינו מהווה אבחנה עצמאית או החלטת מיון, ומצריך סקירה מקצועית.';
}

function generateQuantitativeSummary(snapshot) {
  if (!snapshot) {
    return 'הפרופיל הכמותי טרם הושלם. יש לסיים את הציינון והחישוב הכמותי לפני הפקת הדוח.';
  }

  const parts = [];
  parts.push(`הציון הכמותי הסופי הוא ${snapshot.final_score} (בסולם 1-5).`);
  parts.push(`סך הכל חיוביות: ${snapshot.total_positive} מתוך 40 פריטים כמותיים.`);

  const catPos = [];
  for (let c = 1; c <= 4; c++) {
    catPos.push(`קטגוריה ${c} (${CATEGORY_NAMES[c]}): ${snapshot[`category_${c}_positive`]}/10`);
  }
  parts.push(catPos.join('. '));

  const deductions = [];
  if (snapshot.r1_deduction > 0) deductions.push(`הפחתת R1: ${snapshot.r1_deduction} (${snapshot.total_r1} פריטים)`);
  if (snapshot.r2_deduction > 0) deductions.push(`הפחתת R2: ${snapshot.r2_deduction} (${snapshot.total_r2} פריטים)`);
  if (snapshot.gap_deduction > 0) deductions.push(`הפחתת פערים: ${snapshot.gap_deduction} (${snapshot.gap_count} פערים)`);
  if (snapshot.pathology_deduction > 0) deductions.push(`הפחתת פתולוגיה: ${snapshot.pathology_deduction}`);
  if (deductions.length > 0) {
    parts.push(`הפחתות: ${deductions.join(', ')}.`);
  }

  if (snapshot.total_r1 > 0 || snapshot.total_r2 > 0 || snapshot.total_r3 > 0) {
    parts.push(`דפוס דחייה: R1=${snapshot.total_r1}, R2=${snapshot.total_r2}, R3=${snapshot.total_r3}, US=${snapshot.total_us}.`);
  }

  return sanitizeText(parts.join(' '));
}

function generateCategoryProfile(approvedThemes) {
  const parts = [];
  for (let cat = 1; cat <= 6; cat++) {
    const themes = approvedThemes.filter(t =>
      t.theme_scope === 'category_specific' && String(t.category_number) === String(cat)
    );
    if (themes.length === 0) {
      parts.push(`${CATEGORY_NAMES[cat]}: לא זוהתה תמה מאושרת בקטגוריה זו.`);
    } else {
      const themeTexts = themes.map(t => {
        const title = t.theme_title || t.theme_name || '';
        const obs = t.textual_observation || t.observation_text || t.final_observation_text || '';
        const interp = t.theme_interpretation || t.professional_hypothesis || '';
        return `${title}: ${obs} ${interp}`;
      });
      parts.push(`${CATEGORY_NAMES[cat]}: ${sanitizeText(themeTexts.join(' '))}`);
    }
  }
  return parts.join('\n\n');
}

function generateThematicSummary(approvedThemes) {
  const crossThemes = approvedThemes.filter(t => t.theme_scope === 'cross_category');
  if (crossThemes.length === 0) {
    return 'לא אושרו תמות בין-קטגוריאליות.';
  }
  return sanitizeText(crossThemes.map(t => {
    const title = t.theme_title || t.theme_name || '';
    const obs = t.textual_observation || t.observation_text || '';
    const interp = t.theme_interpretation || t.professional_hypothesis || '';
    const hyp = t.integrative_hypothesis || t.final_integrative_hypothesis || '';
    return `${title}: ${obs} ${interp} ${hyp ? hyp : ''}`.trim();
  }).join('\n\n'));
}

function generateIntegrativeSummary(approvedThemes, quantSnapshot) {
  const parts = [];

  const copingThemes = approvedThemes.filter(t =>
    t.theme_scope === 'category_specific' && String(t.category_number) === '3'
  );
  if (copingThemes.length > 0) {
    parts.push('פרופיל התמודדות פעילה מצוין בתמות שאושרו לקטגוריית אסטרטגיות התמודדות.');
  }

  const goalThemes = approvedThemes.filter(t =>
    t.theme_scope === 'category_specific' && String(t.category_number) === '1'
  );
  if (goalThemes.length > 0) {
    parts.push('תחומי כוח אפשריים עולים מהתמות בקטגוריית יעדים ושאיפות.');
  }

  const difficultyThemes = approvedThemes.filter(t =>
    t.theme_scope === 'category_specific' && String(t.category_number) === '2'
  );
  if (difficultyThemes.length > 0) {
    parts.push('תחומי קושי אפשריים עולים מהתמות בקטגוריית מקורות קושי.');
  }

  const themesWithContradictions = approvedThemes.filter(t => {
    try {
      const c = JSON.parse(t.contradicting_item_numbers || '[]');
      return c.length > 0;
    } catch { return false; }
  });
  if (themesWithContradictions.length > 0) {
    parts.push('עולות מתחים או סתירות בין תגובות שונות, המצריכות הערכה נוספת.');
  }

  parts.push('הממצאים מצריכים שילוב עם ראיון, רקע, תצפיות וכלים נוספים.');

  return sanitizeText(parts.join(' '));
}

function generateLimitations(assessment) {
  const parts = [];
  parts.push('המבחן הינו חצי-פרויקטיבי.');
  parts.push('הפרשנויות מצריכות שיקול דעת מקצועי.');
  parts.push('יש לשלב את הממצאים עם ראיון, רקע, תצפיות וכלים נוספים.');

  const adminMode = assessment?.administration_mode || 'unknown';
  if (adminMode === 'online_self_administered') {
    parts.push('הפרוטוקול הושלם בהשלמה עצמית מקוונת. לא היו נתוני תצפית של בוחן אלא אם נרשמו במפורש.');
  }
  if (!assessment?.observation_available) {
    parts.push('לא הוזנו נתוני תצפית. הניתוח מבוסס על תוכן התגובות, הציינון הסופי, חזרות, השמטות ודפוסים טקסטואליים בלבד.');
  }

  return parts.join(' ');
}

/**
 * Generate a full report draft from approved themes.
 * Makes 1 AI call to synthesize the integrative paragraph.
 */
export async function generateReportDraft(assessmentId, userId, onProgress) {
  onProgress?.('טוען נתונים...');

  const { assessment, findings, quantSnapshot } = await loadReportData(assessmentId);
  const approvedThemes = getApprovedThemes(findings);

  if (approvedThemes.length === 0) {
    throw new Error('אין תמות מאושרות. יש לאשר לפחות תמה אחת לפני הפקת הדוח.');
  }

  const openingCaution = generateOpeningCaution();
  const quantitativeSummary = generateQuantitativeSummary(quantSnapshot);
  const categoryProfile = generateCategoryProfile(approvedThemes);
  const thematicSummary = generateThematicSummary(approvedThemes);
  const limitations = generateLimitations(assessment);

  onProgress?.('מייצר פסקה אינטגרטיבית...');

  const themesContext = approvedThemes.map(t => ({
    title: t.theme_title || t.theme_name,
    scope: t.theme_scope,
    category: t.category_number,
    observation: t.textual_observation || t.observation_text,
    interpretation: t.theme_interpretation || t.professional_hypothesis,
    hypothesis: t.integrative_hypothesis || t.final_integrative_hypothesis,
    supporting: JSON.parse(t.supporting_item_numbers || '[]'),
    contradicting: JSON.parse(t.contradicting_item_numbers || '[]'),
    confidence: t.confidence,
  }));

  const prompt = `
אתה מערכת סיכום מקצועית למבחן שנן.

${SAFETY_INSTRUCTIONS()}

משימה:
כתוב פסקה אינטגרטיבית אחת (3-5 משפטים) המסנתזת את הממצאים התמטיים המאושרים.

הפסקה צריכה לכלול:
- פרופיל התמודדות פעילה
- נקודות כוח עיקריות
- קשיים עיקריים
- סתירות או מתחים
- מגבלות

תמות מאושרות:
${JSON.stringify(themesContext, null, 2)}

פרופיל כמותי:
${quantSnapshot ? JSON.stringify({ final_score: quantSnapshot.final_score, total_positive: quantSnapshot.total_positive }) : 'לא זמין'}

החזר טקסט בלבד (ללא JSON).
`.trim();

  let integrativeSummary;
  try {
    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      model: 'claude_sonnet_4_6',
    });
    integrativeSummary = sanitizeText(typeof result === 'string' ? result : result?.text || String(result));
  } catch {
    integrativeSummary = generateIntegrativeSummary(approvedThemes, quantSnapshot);
  }

  onProgress?.('שומר טיוטה...');

  const existingDrafts = await base44.entities.ReportDraft.filter(
    { assessment_id: assessmentId }, '-version_number', 1
  );
  const nextVersion = (existingDrafts[0]?.version_number || 0) + 1;

  const approvedThemeIds = approvedThemes.map(t => t.id);

  const draft = await base44.entities.ReportDraft.create({
    assessment_id: assessmentId,
    version_number: nextVersion,
    opening_caution_text: openingCaution,
    quantitative_summary_text: quantitativeSummary,
    category_profile_text: categoryProfile,
    thematic_summary_text: thematicSummary,
    integrative_summary_text: integrativeSummary,
    limitations_text: limitations,
    approved_theme_ids: JSON.stringify(approvedThemeIds),
    draft_status: 'draft',
    quantitative_summary: quantitativeSummary,
    thematic_summary: thematicSummary,
    final_summary: integrativeSummary,
    status: 'Draft',
    audit_notes: `נוצר על ידי ${userId || 'מערכת'} ב-${new Date().toLocaleString('he-IL')}`,
  });

  return draft;
}

/**
 * Update a report draft section.
 */
export async function updateReportDraftSection(draftId, field, value) {
  const sanitized = sanitizeText(value);
  const update = { [field]: sanitized, draft_status: 'edited' };

  if (field === 'quantitative_summary_text') update.quantitative_summary = sanitized;
  if (field === 'thematic_summary_text') update.thematic_summary = sanitized;
  if (field === 'integrative_summary_text') update.final_summary = sanitized;

  return await base44.entities.ReportDraft.update(draftId, update);
}

/**
 * Update multiple report draft sections at once (manual save).
 */
export async function updateReportDraftSections(draftId, sections) {
  const update = {
    opening_caution_text: sanitizeText(sections.opening_caution_text || ''),
    quantitative_summary_text: sanitizeText(sections.quantitative_summary_text || ''),
    category_profile_text: sanitizeText(sections.category_profile_text || ''),
    thematic_summary_text: sanitizeText(sections.thematic_summary_text || ''),
    integrative_summary_text: sanitizeText(sections.integrative_summary_text || ''),
    limitations_text: sanitizeText(sections.limitations_text || ''),
    quantitative_summary: sanitizeText(sections.quantitative_summary_text || ''),
    thematic_summary: sanitizeText(sections.thematic_summary_text || ''),
    final_summary: sanitizeText(sections.integrative_summary_text || ''),
    draft_status: 'under_review',
    status: 'UnderReview',
  };
  return await base44.entities.ReportDraft.update(draftId, update);
}

/**
 * Approve a report draft.
 */
export async function approveReportDraft(draftId, userId) {
  return await base44.entities.ReportDraft.update(draftId, {
    draft_status: 'final',
    status: 'Approved',
    approved_by: userId,
    approved_at: new Date().toISOString(),
  });
}

export async function setReportStatus(draftId, newStatus) {
  const statusMap = {
    draft: { draft_status: 'draft', status: 'Draft' },
    under_review: { draft_status: 'under_review', status: 'UnderReview' },
    final: { draft_status: 'final', status: 'Approved' },
  };
  const update = statusMap[newStatus];
  if (!update) throw new Error('סטטוס לא תקין');
  return await base44.entities.ReportDraft.update(draftId, update);
}

/**
 * Get the latest report draft for an assessment.
 */
export async function getLatestDraft(assessmentId) {
  const drafts = await base44.entities.ReportDraft.filter(
    { assessment_id: assessmentId }, '-version_number', 1
  );
  return drafts[0] || null;
}