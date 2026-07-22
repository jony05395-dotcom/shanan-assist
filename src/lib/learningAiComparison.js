/**
 * Learning AI Comparison — utilities
 * Runs AI scoring on 65 responses and compares to locked learner decisions.
 * No professional entities. No per-item AI calls. Learner decisions are never overwritten.
 */
import { base44 } from '@/api/base44Client';
import { sanitizeText, SAFETY_INSTRUCTIONS } from './safetyLanguage';
import {
  normalizeScore,
  normalizeFocus,
  generateDisagreementExplanation,
  mapComparisonItemFields,
} from './learningComparisonDisplay';

export const COMPARISON_PROMPT_VERSION = 'learning_comparison_v1.0';
export const AI_MODEL = 'automatic';

const BATCH_SIZE = 33; // Split 65 items into 2 batches

/**
 * Load all data needed for the comparison page.
 */
export async function loadComparisonContext(assessmentId) {
  const [assessments, responses, testItems, decisions, comparisons] = await Promise.all([
    base44.entities.Assessment.filter({ id: assessmentId }),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
    base44.entities.LearningItemDecision.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.LearningAIComparison.filter({ assessment_id: assessmentId }, '-created_date', 5),
  ]);

  return {
    assessment: assessments[0] || null,
    responses,
    testItems,
    decisions,
    existingComparison: comparisons[0] || null,
  };
}

/**
 * Build the batch prompt for AI scoring.
 */
function buildBatchPrompt(items) {
  const itemsText = items
    .map(
      (it) =>
        `פריט ${it.item_number} (קטגוריה ${it.category_number}): "${it.sentence_stem}" → "${it.response_text || ''}"`
    )
    .join('\n');

  return `
אתה מערכת ציינון מבחן השלמת משפטים שאנן (Shanan SCT).
מטרתך: לצייין כל פריט באופן מדויק לפי הכללים שסופקו, ללא שיקול דעת אישי, אבחנה, או השלכה.

${SAFETY_INSTRUCTIONS()}

## כללי ציינון
- Plus (+): תשובה חיובית, מותאמת, ללא קושי משמעותי
- Minus (−): תשובה שלילית, מציינת קושי או מצוקה
- R1: דחייה — הנבדק דוחה את תוכן הפריט
- R2: דחייה — סירוב גלוי ("לא רוצה לענות", "פסס", שתיקה מפורשת)
- R3: דחייה — תשובה חסרת משמעות לשונית לחלוטין
- US: לא ניתן לציינן — תשובה ריקה, לא ברורה, או דו-משמעית משמעותית

## קודי פוקוס (קטגוריות 1–2 בלבד)
- P: פרודוקטיביות / עצמי / אדם
- O: אוריינטציה / אחר / חיצוני
- S: סטרס / מצב / מצוקה
- NotApplicable: חובה לקטגוריות 3–6 ולכל ציון דחייה (R1/R2/R3/US)

## דגל פתולוגיה
- pathology_flag=true רק אם יש תוכן המעיד על פגיעה עצמית, פגיעה באחר, ניתוק מהמציאות, או אשמה הרסנית.

## פריטים לציינון
${itemsText}

החזר אך ורק אובייקט JSON תקין בפורמט הבא — ללא טקסט מסביב, ללא תגי markdown:
{
  "items": [
    {
      "item_number": 1,
      "proposed_score": "Plus",
      "focus_code": "P",
      "pathology_flag": false,
      "confidence": "Medium",
      "explanation": "הסבר קצר בעברית",
      "evidence_quote": "ציטוט מדויק מהתשובה"
    }
  ]
}
`.trim();
}

const BATCH_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item_number: { type: 'number' },
          proposed_score: { type: 'string', enum: ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'] },
          focus_code: { type: 'string', enum: ['P', 'O', 'S', 'NotApplicable'] },
          pathology_flag: { type: 'boolean' },
          confidence: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          explanation: { type: 'string' },
          evidence_quote: { type: 'string' },
        },
      },
    },
  },
};

/**
 * Run AI scoring on all responses in 2 batch calls (parallel).
 * Returns a map: item_number → aiScore.
 */
export async function runAiScoringBatch(responses, testItems, onProgress) {
  onProgress?.('מכין את נתוני הפרוטוקול...');

  const responseMap = {};
  responses.forEach((r) => {
    responseMap[r.item_number] = r;
  });

  const items = testItems.map((ti) => ({
    item_number: ti.item_number,
    category_number: ti.category_number,
    sentence_stem: ti.sentence_stem || '',
    response_text: responseMap[ti.item_number]?.response_text || '',
  }));

  // Split into 2 batches
  const batch1 = items.slice(0, BATCH_SIZE);
  const batch2 = items.slice(BATCH_SIZE);

  onProgress?.('מריץ ציינון AI...');

  const [result1, result2] = await Promise.all([
    base44.integrations.Core.InvokeLLM({
      prompt: buildBatchPrompt(batch1),
      model: AI_MODEL,
      response_json_schema: BATCH_OUTPUT_SCHEMA,
    }),
    base44.integrations.Core.InvokeLLM({
      prompt: buildBatchPrompt(batch2),
      model: AI_MODEL,
      response_json_schema: BATCH_OUTPUT_SCHEMA,
    }),
  ]);

  // Merge results
  const aiScores = {};
  const extractItems = (result) => {
    if (!result) return [];
    if (Array.isArray(result.items)) return result.items;
    if (result && typeof result === 'object' && Array.isArray(result)) return result;
    return [];
  };

  const allItems = [...extractItems(result1), ...extractItems(result2)];
  for (const item of allItems) {
    if (item && item.item_number) {
      aiScores[item.item_number] = {
        proposed_score: item.proposed_score,
        focus_code: item.focus_code || 'NotApplicable',
        pathology_flag: item.pathology_flag || false,
        confidence: item.confidence || 'Medium',
        explanation: sanitizeText(item.explanation || ''),
        evidence_quote: sanitizeText(item.evidence_quote || ''),
      };
    }
  }

  return aiScores;
}

/**
 * Compare learner decisions to AI scores.
 * Returns an array of comparison objects with normalized scores and clear status.
 *
 * Status values:
 * - full_agreement: score + focus + pathology all match
 * - score_disagreement: both scores valid but different
 * - focus_disagreement: score matches, cat 1-2, focus codes differ
 * - partial_agreement: score matches, pathology flag differs
 * - not_comparable: missing/invalid score on either side
 *
 * needs_review is a SEPARATE boolean flag (ai pathology or low confidence),
 * not a replacement for the agreement status.
 */
export function compareDecisionsToAi(decisions, aiScores, testItems) {
  const decisionMap = {};
  decisions.forEach((d) => {
    decisionMap[d.item_number] = d;
  });

  const comparisons = [];
  for (const ti of testItems) {
    const itemNum = ti.item_number;
    const cat = Number(ti.category_number);
    // Only compare quantitative items (categories 1–4); cat 5–6 are thematic-only
    if (cat < 1 || cat > 4) continue;
    const decision = decisionMap[itemNum];
    const ai = aiScores[itemNum];
    const showFocus = cat === 1 || cat === 2;

    const learnerScore = normalizeScore(decision?.learner_score);
    const aiScore = normalizeScore(ai?.proposed_score);
    const learnerFocus = normalizeFocus(decision?.learner_focus_code);
    const aiFocus = normalizeFocus(ai?.focus_code);

    // Not comparable if either score is missing or invalid
    if (!learnerScore || !aiScore) {
      const explanation = generateDisagreementExplanation({ status: 'not_comparable', category_number: cat });
      comparisons.push({
        item_number: itemNum,
        category_number: cat,
        status: 'not_comparable',
        learner_score: learnerScore,
        ai_score: aiScore,
        score_match: false,
        learner_focus_code: learnerFocus || 'NotApplicable',
        ai_focus_code: aiFocus || 'NotApplicable',
        focus_match: false,
        learner_pathology_flag: decision?.learner_special_review_flag || false,
        ai_pathology_flag: ai?.pathology_flag || false,
        pathology_match: false,
        learner_reasoning: decision?.learner_reasoning || '',
        ai_explanation: ai?.explanation || '',
        ai_evidence: ai?.evidence_quote || '',
        ai_confidence: ai?.confidence || 'Medium',
        needs_review: false,
        learning_note: explanation,
        disagreement_explanation: explanation,
      });
      continue;
    }

    const scoreMatch = learnerScore === aiScore;
    const focusMatch = showFocus
      ? learnerFocus && aiFocus && learnerFocus === aiFocus
      : true;
    const pathologyMatch =
      (decision.learner_special_review_flag || false) === (ai.pathology_flag || false);
    const needsReview = ai.pathology_flag || ai.confidence === 'Low';

    let status;
    if (scoreMatch && focusMatch && pathologyMatch) {
      status = 'full_agreement';
    } else if (!scoreMatch) {
      status = 'score_disagreement';
    } else if (scoreMatch && !focusMatch && showFocus) {
      status = 'focus_disagreement';
    } else if (scoreMatch && !pathologyMatch) {
      status = 'partial_agreement';
    } else {
      status = 'full_agreement';
    }

    const explanation = generateDisagreementExplanation({
      status,
      category_number: cat,
      learner_score: learnerScore,
      ai_score: aiScore,
      learner_focus_code: learnerFocus,
      ai_focus_code: aiFocus,
    });

    comparisons.push({
      item_number: itemNum,
      category_number: cat,
      status,
      learner_score: learnerScore,
      ai_score: aiScore,
      score_match: scoreMatch,
      learner_focus_code: learnerFocus || 'NotApplicable',
      ai_focus_code: aiFocus || 'NotApplicable',
      focus_match: focusMatch,
      learner_pathology_flag: decision.learner_special_review_flag || false,
      ai_pathology_flag: ai.pathology_flag || false,
      pathology_match: pathologyMatch,
      learner_reasoning: decision.learner_reasoning || '',
      ai_explanation: ai.explanation || '',
      ai_evidence: ai.evidence_quote || '',
      ai_confidence: ai.confidence || 'Medium',
      needs_review: needsReview,
      learning_note: explanation,
      disagreement_explanation: explanation,
    });
  }

  return comparisons;
}

/**
 * Compute summary statistics from comparisons.
 */
export function computeSummary(comparisons) {
  const comparable = comparisons.filter((c) => c.status !== 'not_comparable');
  const total = comparable.length;
  const fullAgreements = comparable.filter((c) => c.status === 'full_agreement').length;
  const scoreMatches = comparable.filter((c) => c.score_match).length;
  const scoreMismatches = comparable.filter((c) => c.status === 'score_disagreement').length;
  const focusDisagreements = comparable.filter((c) => c.status === 'focus_disagreement').length;
  const partialMatches = comparable.filter((c) => c.status === 'partial_agreement').length;
  const focusComparisons = comparable.filter((c) => Number(c.category_number) <= 2);
  const focusMatches = focusComparisons.filter((c) => c.focus_match).length;
  const focusMismatches = focusComparisons.length - focusMatches;
  const pathologyMatches = comparable.filter((c) => c.pathology_match).length;
  const pathologyMismatches = total - pathologyMatches;
  const needsReview = comparable.filter((c) => c.needs_review).length;
  const agreementPct = total > 0 ? Math.round((scoreMatches / total) * 100) : 0;

  return {
    total,
    fullAgreements,
    scoreMatches,
    scoreMismatches,
    focusDisagreements,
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
 * Compute category breakdown from comparisons.
 */
export function computeCategoryBreakdown(comparisons) {
  const breakdown = {};
  for (let cat = 1; cat <= 4; cat++) {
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
 * Generate a short educational summary text.
 */
export function generateLearningSummary(comparisons, categoryBreakdown) {
  const summary = computeSummary(comparisons);
  const lines = [];

  if (summary.total === 0) {
    return 'לא נמצאו פריטים בני השוואה.';
  }

  // Overall agreement
  if (summary.agreementPct >= 80) {
    lines.push(`נמצאה התאמה גבוהה בין ציינון הלומד לציינון המערכת (${summary.agreementPct}% התאמה).`);
  } else if (summary.agreementPct >= 60) {
    lines.push(`נמצאה התאמה חלקית בין ציינון הלומד לציינון המערכת (${summary.agreementPct}% התאמה).`);
  } else {
    lines.push(`נמצאו פערים משמעותיים בין ציינון הלומד לציינון המערכת (${summary.agreementPct}% התאמה). מומלץ לבדוק את כללי הציינון.`);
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
      `פערים חוזרים הופיעו בעיקר בקטגוריה ${catMismatches[0].cat}. מומלץ לחזור על כללי ציינון בקטגוריה זו.`
    );
  }

  // Focus code issues
  if (summary.focusMismatches > 0) {
    lines.push(
      `פערים בזיהוי קוד פוקוס (P/O/S) הופיעו ב-${summary.focusMismatches} פריטים בקטגוריות 1–2. מומלץ לבדוק את ההבחנה בין P, O ו-S.`
    );
  }

  // Pathology flag issues
  if (summary.pathologyMismatches > 0) {
    lines.push(
      `פערים בסימון דגל פתולוגיה הופיעו ב-${summary.pathologyMismatches} פריטים. נדרש עיון נוסף בפריטים אלו.`
    );
  }

  // Needs review
  if (summary.needsReview > 0) {
    lines.push(
      `${summary.needsReview} פריטים דורשים עיון נוסף. פריטים שסומנו כעמומים דורשים שיקול דעת נוסף.`
    );
  }

  return lines.join(' ');
}

/**
 * Build a compact summary object small enough for entity field storage.
 * Full per-item details are uploaded separately via UploadFile.
 */
function buildCompactSummary(comparisons, categoryBreakdown, testItems, decisions) {
  const summary = computeSummary(comparisons);

  // Determine which quantitative items (cat 1–4) are missing learner scoring
  const quantitativeItems = testItems.filter((ti) => {
    const cat = Number(ti.category_number);
    return cat >= 1 && cat <= 4;
  });
  const decisionMap = {};
  decisions.forEach((d) => { decisionMap[d.item_number] = d; });
  const missingQuantitative = quantitativeItems
    .filter((ti) => {
      const d = decisionMap[ti.item_number];
      return !d || !d.learner_score;
    })
    .map((ti) => ti.item_number);

  const comparisonType = missingQuantitative.length === 0 ? 'full' : 'partial';

  // Score confusion counts: learner_score → ai_score
  const scoreConfusion = {};
  comparisons.forEach((c) => {
    if (c.status === 'not_comparable') return;
    const key = `${c.learner_score || 'null'}→${c.ai_score || 'null'}`;
    scoreConfusion[key] = (scoreConfusion[key] || 0) + 1;
  });

  // Main disagreement item numbers
  const mainDisagreements = comparisons
    .filter((c) => c.status !== 'not_comparable' && !c.score_match)
    .map((c) => c.item_number);

  return {
    comparison_type: comparisonType,
    included_items_count: comparisons.filter((c) => c.status !== 'not_comparable').length,
    total_required_quantitative_items: quantitativeItems.length,
    missing_quantitative_item_numbers: missingQuantitative,
    comparable_items_count: summary.total,
    full_agreement_count: summary.fullAgreements,
    agreement_count: summary.scoreMatches,
    disagreement_count: summary.scoreMismatches,
    focus_disagreement_count: summary.focusDisagreements,
    partial_match_count: summary.partialMatches,
    agreement_rate: summary.agreementPct,
    category_breakdown: categoryBreakdown,
    score_confusion_counts: scoreConfusion,
    focus_code_agreement_count: summary.focusMatches,
    focus_code_disagreement_count: summary.focusMismatches,
    pathology_flag_agreement_count: summary.pathologyMatches,
    pathology_flag_disagreement_count: summary.pathologyMismatches,
    needs_review_count: summary.needsReview,
    main_disagreement_item_numbers: mainDisagreements,
    created_at: new Date().toISOString(),
    prompt_version: COMPARISON_PROMPT_VERSION,
    model_name: AI_MODEL,
  };
}

/**
 * Build the full detailed comparison object for file storage.
 * Includes response text, full AI rationale, learner reasoning, and all per-item details.
 */
function buildFullDetails(comparisons, assessmentId, responses, testItems, compactSummary) {
  const responseMap = {};
  responses.forEach((r) => { responseMap[r.item_number] = r; });
  const testItemMap = {};
  testItems.forEach((ti) => { testItemMap[ti.item_number] = ti; });

  return {
    assessment_id: assessmentId,
    comparison_type: compactSummary.comparison_type,
    included_item_numbers: comparisons.map((c) => c.item_number),
    missing_quantitative_item_numbers: compactSummary.missing_quantitative_item_numbers,
    total_required_quantitative_items: compactSummary.total_required_quantitative_items,
    created_at: compactSummary.created_at,
    prompt_version: compactSummary.prompt_version,
    model_name: compactSummary.model_name,
    items: comparisons.map((c) => ({
      item_number: c.item_number,
      category_number: c.category_number,
      sentence_stem: testItemMap[c.item_number]?.sentence_stem || '',
      response_text: responseMap[c.item_number]?.response_text || '',
      learner_score: c.learner_score,
      ai_score: c.ai_score,
      learner_focus_code: c.learner_focus_code,
      ai_focus_code: c.ai_focus_code,
      score_match: c.score_match,
      focus_match: c.focus_match,
      pathology_match: c.pathology_match,
      status: c.status,
      needs_review: c.needs_review || false,
      ai_explanation: c.ai_explanation,
      ai_evidence: c.ai_evidence,
      ai_confidence: c.ai_confidence,
      learner_reasoning: c.learner_reasoning,
      learner_pathology_flag: c.learner_pathology_flag,
      ai_pathology_flag: c.ai_pathology_flag,
      disagreement_explanation: c.disagreement_explanation || c.learning_note || '',
      learning_note: c.learning_note,
      safety_flag: c.ai_pathology_flag || c.learner_pathology_flag || false,
    })),
  };
}

/**
 * Upload the full detailed comparison JSON via UploadFile.
 * Returns the file URL or throws on failure.
 */
async function uploadComparisonDetails(fullDetails, assessmentId) {
  const blob = new Blob([JSON.stringify(fullDetails, null, 2)], { type: 'application/json' });
  const file = new File([blob], `learning_comparison_${assessmentId}_${Date.now()}.json`, {
    type: 'application/json',
  });
  const result = await base44.integrations.Core.UploadFile({ file });
  return result.file_url;
}

/**
 * Save or update a LearningAIComparison record.
 * Stores a compact summary in item_comparison_json and full details via UploadFile.
 * Returns the saved record with an _uploadWarning flag if the file upload failed.
 */
export async function saveComparison(comparisonId, data) {
  const comparisons = data.item_comparisons || [];
  const categoryBreakdown = data.category_breakdown || {};
  const testItems = data.testItems || [];
  const decisions = data.decisions || [];
  const responses = data.responses || [];

  // Build compact summary (small enough for entity field)
  const compactSummary = buildCompactSummary(comparisons, categoryBreakdown, testItems, decisions);

  // Build full details and upload via UploadFile
  const fullDetails = buildFullDetails(comparisons, data.assessment_id, responses, testItems, compactSummary);
  let fileUrl = null;
  let uploadWarning = false;
  try {
    fileUrl = await uploadComparisonDetails(fullDetails, data.assessment_id);
  } catch (uploadErr) {
    uploadWarning = true;
  }

  const payload = {
    assessment_id: data.assessment_id,
    user_id: data.user_id,
    status: data.status,
    ai_model: data.ai_model,
    prompt_version: data.prompt_version,
    completed_at: data.completed_at,
    learner_decision_count: data.learner_decision_count,
    ai_result_count: data.ai_result_count,
    comparable_items_count: data.comparable_items_count,
    score_match_count: data.score_match_count,
    score_partial_match_count: data.score_partial_match_count,
    score_mismatch_count: data.score_mismatch_count,
    focus_match_count: data.focus_match_count,
    focus_mismatch_count: data.focus_mismatch_count,
    pathology_flag_match_count: data.pathology_flag_match_count,
    pathology_flag_mismatch_count: data.pathology_flag_mismatch_count,
    category_breakdown_json: JSON.stringify(categoryBreakdown),
    item_comparison_json: JSON.stringify(compactSummary),
    item_comparison_file_url: fileUrl,
    summary_text: data.summary_text,
    error_message: data.error_message || null,
  };

  let saved;
  if (comparisonId) {
    saved = await base44.entities.LearningAIComparison.update(comparisonId, payload);
  } else {
    saved = await base44.entities.LearningAIComparison.create(payload);
  }

  return { ...saved, _uploadWarning: uploadWarning };
}

/**
 * Parse an existing comparison record into display-ready data.
 * The compact summary is parsed from item_comparison_json.
 * Full per-item details are loaded separately via loadComparisonDetailsFromFile.
 */
export function parseComparisonRecord(record) {
  if (!record) return null;
  let compactSummary = {};
  let categoryBreakdown = {};
  try {
    compactSummary = JSON.parse(record.item_comparison_json || '{}');
  } catch { /* */ }
  try {
    categoryBreakdown = JSON.parse(record.category_breakdown_json || '{}');
  } catch { /* */ }

  // Build a summary object compatible with ComparisonSummaryCards
  const summary = {
    total: compactSummary.comparable_items_count || 0,
    fullAgreements: compactSummary.full_agreement_count ?? compactSummary.agreement_count ?? 0,
    scoreMatches: compactSummary.agreement_count || 0,
    scoreMismatches: compactSummary.disagreement_count || 0,
    focusDisagreements: compactSummary.focus_disagreement_count ?? 0,
    partialMatches: compactSummary.partial_match_count || 0,
    focusMatches: compactSummary.focus_code_agreement_count || 0,
    focusMismatches: compactSummary.focus_code_disagreement_count || 0,
    pathologyMatches: compactSummary.pathology_flag_agreement_count || 0,
    pathologyMismatches: compactSummary.pathology_flag_disagreement_count || 0,
    needsReview: compactSummary.needs_review_count || 0,
    agreementPct: compactSummary.agreement_rate || 0,
  };

  return {
    ...record,
    compactSummary,
    categoryBreakdown,
    summary,
    itemComparisonFileUrl: record.item_comparison_file_url || null,
    itemComparisons: [], // loaded async from file URL
  };
}

/**
 * Load full per-item comparison details from the stored file URL.
 * Returns an array of comparison items, or throws on failure.
 */
export async function loadComparisonDetailsFromFile(fileUrl) {
  if (!fileUrl) return [];
  const res = await fetch(fileUrl);
  if (!res.ok) throw new Error(`Failed to load comparison details (HTTP ${res.status})`);
  const data = await res.json();
  const items = data.items || [];
  return items.map(mapComparisonItemFields);
}