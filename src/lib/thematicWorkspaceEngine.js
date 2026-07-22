/**
 * Thematic Workspace Engine — Phase D
 *
 * Generates AI thematic suggestions in 1-2 calls (not per-item, not per-category).
 * Saves results directly to ThematicFinding with the new v2 field names.
 *
 * Safety: applies safetyLanguage sanitization to all AI output.
 * Observations: respects administration_mode rules.
 */
import { base44 } from '@/api/base44Client';
import { sanitizeText, checkSafety, SAFETY_INSTRUCTIONS } from './safetyLanguage';
import { hasAuthoritativeFinalDecision } from './decisionHelpers';

export const THEMATIC_WORKSPACE_PROMPT_VERSION = 'thematic_workspace_v1.0';

export const CATEGORY_NAMES = {
  1: 'מטרות ושאיפות',
  2: 'מקורות קושי',
  3: 'אסטרטגיות התמודדות',
  4: 'דימוי עצמי / הערכה עצמית',
  5: 'דימוי הילד',
  6: 'דימוי ההורה',
};

/**
 * Gather all data needed for thematic generation.
 */
export async function loadThematicContext(assessmentId) {
  const [assessment, allItems, responses, reviews, scorings, observations, snapshots] = await Promise.all([
    base44.entities.Assessment.filter({ id: assessmentId }),
    base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 100),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.ScoringReview.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.AIScoring.filter({ assessment_id: assessmentId }, 'item_number', 100),
    base44.entities.ProtocolObservation.filter({ assessment_id: assessmentId }, '-created_date', 100),
    base44.entities.QuantitativeScoreSnapshot.filter({ assessment_id: assessmentId }, '-created_date', 1),
  ]);

  const a = assessment[0];
  const items = allItems.sort((x, y) => x.item_number - y.item_number);
  const quantSnapshot = snapshots[0] || null;

  const scoringByItem = {};
  scorings.forEach(s => {
    if (s.prompt_version?.startsWith('superseded_')) return;
    const cur = scoringByItem[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      scoringByItem[s.item_number] = s;
    }
  });

  return { assessment: a, allItems: items, responses, reviews, scorings: Object.values(scoringByItem), observations, quantSnapshot };
}

function buildItemsContext(allItems, responses, reviews, scorings) {
  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });
  const reviewMap = {};
  reviews.forEach(r => { reviewMap[r.item_number] = r; });
  const scoringMap = {};
  scorings.forEach(s => { scoringMap[s.item_number] = s; });

  const byCategory = {};
  for (let cat = 1; cat <= 6; cat++) { byCategory[cat] = []; }

  allItems.forEach(ti => {
    const cat = Number(ti.category_number);
    if (cat < 1 || cat > 6) return;
    const resp = responseMap[ti.item_number];
    const review = reviewMap[ti.item_number];
    const scoring = scoringMap[ti.item_number];
    const hasFinal = hasAuthoritativeFinalDecision(review);

    byCategory[cat].push({
      item_number: ti.item_number,
      sentence_stem: ti.sentence_stem,
      response_text: resp?.response_text || '',
      is_blank: resp?.is_blank || !resp?.response_text?.trim(),
      response_time_seconds: resp?.response_time_seconds || null,
      observation_note: resp?.observation_note || null,
      final_score: hasFinal ? review.final_score : (scoring?.proposed_score || null),
      final_focus_code: hasFinal ? (review.final_focus_code || null) : (scoring?.focus_code || null),
      pathology_flag: hasFinal ? (review.final_pathology_flag || false) : (scoring?.pathology_flag || false),
      review_required: !hasFinal,
      is_finalized: hasFinal,
    });
  });

  return byCategory;
}

function buildThematicPrompt(itemsContext, quantSnapshot, assessment, observations) {
  const adminMode = assessment?.administration_mode || 'unknown';
  const hasObservations = assessment?.observation_available === true && assessment?.observation_notes?.trim();
  const obsNotes = hasObservations ? assessment.observation_notes : null;
  const obsList = observations?.length > 0 ? observations : [];

  let observationContext = '';
  if (adminMode === 'online_self_administered') {
    observationContext = 'מצב העברה: השלמה עצמית מקוונת. אין נתוני תצפית של בוחן. הניתוח מתבסס על תוכן התשובות והציונים/מטא-דאטה הזמינים בלבד. אל תסיק היסוס, התנגדות, שפת גוף, או תגובות רגשיות אלא אם נתונים אלו נמסרו במפורש. ציין בפירוש שהניתוח מבוסס על תוכן התשובות והציונים בלבד.';
  } else if (adminMode === 'examiner_present' && hasObservations) {
    observationContext = `מצב העברה: בוחן נוכח. הערות תצפית:\n${obsNotes}\n\nתצפיות מובנות:\n${JSON.stringify(obsList.map(o => ({ type: o.observation_type, description: o.description, items: o.related_item_numbers })), null, 2)}`;
  } else {
    observationContext = 'מצב העברה: לא ידוע או ללא נתוני תצפית. אל תסיק ממצאים התנהגותיים אלא אם נמסרו במפורש.';
  }

  const quantProfile = quantSnapshot ? {
    final_score: quantSnapshot.final_score,
    calculation_status: quantSnapshot.calculation_status,
    total_positive: quantSnapshot.total_positive,
    total_negative: quantSnapshot.total_negative,
    total_r1: quantSnapshot.total_r1,
    total_r2: quantSnapshot.total_r2,
    total_r3: quantSnapshot.total_r3,
    total_us: quantSnapshot.total_us,
    category_1_positive: quantSnapshot.category_1_positive,
    category_2_positive: quantSnapshot.category_2_positive,
    category_3_positive: quantSnapshot.category_3_positive,
    category_4_positive: quantSnapshot.category_4_positive,
    gap_count: quantSnapshot.gap_count,
    pathology_deduction: quantSnapshot.pathology_deduction,
  } : null;

  const categoryNamesBlock = Object.entries(CATEGORY_NAMES)
    .map(([n, name]) => `קטגוריה ${n}: ${name}`)
    .join('\n');

  return `
אתה מערכת ניתוח תמטי מקצועית למבחן שנן (Shanan Sentence Completion Test).

משימה:
נתח את 65 התשובות הבאות וספק הצעות תמטיות מובנות.

שמות הקטגוריות הקבועים של מבחן שנן (השתמש בהם בלבד, אל תמציא שמות חלופיים):
${categoryNamesBlock}

${SAFETY_INSTRUCTIONS()}

כללי תוכן:
1. הצע לכל היותר תמה אחת לכל קטגוריה (1-6). סה"כ עד 6 תמות קטגוריאליות.
2. הצע לכל היותר 2 תמות בין-קטגוריאליות.
3. אם אין ראיות מספיקות לקטגוריה — אל תציע תמה. החזר מערך ריק עבור אותה קטגוריה.
4. כל תמה חייבת להסתמך על לפחות 2 פריטים, אלא אם סומנה כביטחון נמוך עם הסבר.
5. הפרד בין: תצפית ישירה (textual_observation), פרשנות תמטית (theme_interpretation), והשערה אינטגרטיבית (integrative_hypothesis).
6. כל תמה חייבת לציין מספרי פריטים תומכים ספציפיים.
7. קח בחשבון את טון הפריט (sentence_stem). תגובה שלילית לפריט שלילי אינה בהכרח קלינית.
8. לקטגוריות 5-6 (דימוי הילד, דימוי ההורה) — אל תציג ציונים כמותיים, רק תוכן תמטי/קליני.

כללי שפה פרשנית:
- השתמש בשפה זהירה כברירת מחדל: "עשוי להצביע", "ייתכן ש", "הראיות מצביעות על".
- מותר להשתמש במונחים תיאוריים-פרשניים משמעותיים (כגון "דיכוטומי", "דימוי עצמי לא יציב", "מתח פנימי") כאשר ראיות הפריטים תומכות בהן בבירור.
- כאשר הראיות חלקיות או מעורבות — העדף ניסוחים רכים יותר (למשל "נטייה ל", "דפוס חלקי של").
- עדיין אסור: אבחנה, תוויות הפרעות אישיות, החלטות התאמה תעסוקתית, המלצות דחייה, או ודאות המבוססת על תגובה אחת.

${observationContext}

פרופיל כמותי:
${quantProfile ? JSON.stringify(quantProfile, null, 2) : 'לא זמין'}

תשובות מקובצות לפי קטגוריה:
${JSON.stringify(itemsContext, null, 2)}

החזר אך ורק אובייקט JSON תקין בפורמט הבא בדיוק — ללא טקסט מסביר, ללא תגי markdown, ללא מעטפת:

{
  "category_themes": [
    {
      "theme_scope": "category_specific",
      "category_number": 1,
      "category_name": "מטרות ושאיפות",
      "theme_title": "...",
      "textual_observation": "...",
      "theme_interpretation": "...",
      "integrative_hypothesis": "...",
      "supporting_item_numbers": [1, 2],
      "contradicting_item_numbers": [],
      "confidence": "Medium"
    }
  ],
  "cross_category_themes": [
    {
      "theme_scope": "cross_category",
      "category_number": null,
      "category_name": "בין-קטגוריאלי",
      "theme_title": "...",
      "textual_observation": "...",
      "theme_interpretation": "...",
      "integrative_hypothesis": "...",
      "supporting_item_numbers": [1, 2],
      "contradicting_item_numbers": [],
      "confidence": "Medium"
    }
  ]
}

כללים נוקשים לפורמט הפלט:
- אל תעטוף את ה-JSON ב-markdown (ללא תגי \`\`\`).
- אל תוסיף טקסט לפני או אחרי ה-JSON.
- supporting_item_numbers חייב להיות מערך של מספרים בלבד.
- אם אין תמות לקטגוריה מסוימת, החזר מערך ריק [].
`.trim();
}

const THEMATIC_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    category_themes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          theme_scope: { type: 'string', enum: ['category_specific'] },
          category_number: { type: 'number' },
          theme_title: { type: 'string' },
          textual_observation: { type: 'string' },
          theme_interpretation: { type: 'string' },
          integrative_hypothesis: { type: 'string' },
          supporting_item_numbers: { type: 'array', items: { type: 'number' } },
          contradicting_item_numbers: { type: 'array', items: { type: 'number' } },
          relevant_observation_notes: { type: 'string' },
          performance_features: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          safety_notes: { type: 'string' },
        },
      },
    },
    cross_category_themes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          theme_scope: { type: 'string', enum: ['cross_category'] },
          theme_title: { type: 'string' },
          textual_observation: { type: 'string' },
          theme_interpretation: { type: 'string' },
          integrative_hypothesis: { type: 'string' },
          supporting_item_numbers: { type: 'array', items: { type: 'number' } },
          contradicting_item_numbers: { type: 'array', items: { type: 'number' } },
          relevant_observation_notes: { type: 'string' },
          performance_features: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          safety_notes: { type: 'string' },
        },
      },
    },
  },
};

function normalizeConfidence(conf) {
  if (!conf) return 'Medium';
  const c = String(conf).toLowerCase();
  if (c === 'high') return 'High';
  if (c === 'low') return 'Low';
  return 'Medium';
}

/**
 * Normalize supporting item numbers from various AI output formats.
 * Accepts: arrays of numbers, arrays of numeric strings, comma-separated strings.
 */
function normalizeSupportingItems(raw) {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw
      .map(v => typeof v === 'number' ? v : parseInt(String(v).trim(), 10))
      .filter(n => !isNaN(n) && n > 0);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[,;\s]+/)
      .map(s => parseInt(s.trim(), 10))
      .filter(n => !isNaN(n) && n > 0);
  }
  return [];
}

// ── Robust theme extraction (handles wrappers, strings, mixed arrays) ──

const CATEGORY_ARRAY_KEYS = [
  'category_themes', 'category_specific_themes', 'categoryThemes', 'categorySpecificThemes',
];
const CROSS_ARRAY_KEYS = [
  'cross_category_themes', 'crossCategoryThemes', 'cross_category', 'crossCategory',
];
const MIXED_ARRAY_KEYS = [
  'themes', 'thematic_suggestions', 'thematicSuggestions', 'suggestions',
  'findings', 'thematic_findings', 'thematicFindings',
];
const WRAPPER_KEYS = [
  'response', 'output', 'content', 'text', 'data', 'result', 'message',
];

function extractJsonFromCodeFence(str) {
  const m = str.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/i);
  return m ? m[1].trim() : null;
}

function tryParseJsonString(str, debug) {
  try {
    const parsed = JSON.parse(str);
    debug.parsedFromString = true;
    return parsed;
  } catch (e) {
    if (!debug.parseErrorType) debug.parseErrorType = e?.name || 'ParseError';
  }
  const fenced = extractJsonFromCodeFence(str);
  if (fenced) {
    try {
      const parsed = JSON.parse(fenced);
      debug.parsedFromString = true;
      return parsed;
    } catch (e) {
      if (!debug.parseErrorType) debug.parseErrorType = e?.name || 'ParseError';
    }
  }
  return null;
}

function isThemeLike(obj) {
  return !!(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    (obj.theme_title || obj.title || obj.textual_observation ||
     obj.observation_text || obj.theme_text || obj.theme_name));
}

function classifyMixedTheme(theme) {
  const scope = theme.theme_scope || theme.scope || theme.themeScope || theme.type || '';
  const cat = theme.category_number ?? theme.categoryNumber ?? theme.category ?? null;
  if (['cross_category', 'crossCategory', 'cross'].includes(scope)) return 'cross_category';
  if (['category_specific', 'categorySpecific'].includes(scope)) return 'category_specific';
  if (cat == null || cat === 'CrossCategory' || cat === '') return 'cross_category';
  const n = Number(cat);
  return (n >= 1 && n <= 6) ? 'category_specific' : 'cross_category';
}

function splitMixedArray(arr) {
  const categoryThemes = [];
  const crossCategoryThemes = [];
  for (const theme of arr) {
    if (!isThemeLike(theme)) continue;
    if (classifyMixedTheme(theme) === 'cross_category') crossCategoryThemes.push(theme);
    else categoryThemes.push(theme);
  }
  return { categoryThemes, crossCategoryThemes };
}

function tryExtractNode(node, debug, pathPrefix) {
  if (!node) return null;

  if (typeof node === 'string') {
    const parsed = tryParseJsonString(node, debug);
    if (parsed) return tryExtractNode(parsed, debug, pathPrefix || '(parsed-string)');
    return null;
  }

  if (Array.isArray(node)) {
    if (node.length === 0 || !node.some(isThemeLike)) return null;
    debug.candidateArrayPaths.push({ path: pathPrefix || '(root-array)', count: node.length });
    return splitMixedArray(node);
  }

  if (typeof node !== 'object') return null;

  if (!pathPrefix) debug.topLevelKeys = Object.keys(node);

  // Direct category + cross arrays
  let cat = null, cross = null;
  for (const key of CATEGORY_ARRAY_KEYS) {
    if (Array.isArray(node[key]) && node[key].length > 0) {
      debug.candidateArrayPaths.push({ path: pathPrefix ? `${pathPrefix}.${key}` : key, count: node[key].length });
      cat = node[key];
      break;
    }
  }
  for (const key of CROSS_ARRAY_KEYS) {
    if (Array.isArray(node[key]) && node[key].length > 0) {
      debug.candidateArrayPaths.push({ path: pathPrefix ? `${pathPrefix}.${key}` : key, count: node[key].length });
      cross = node[key];
      break;
    }
  }
  if (cat || cross) return { categoryThemes: cat || [], crossCategoryThemes: cross || [] };

  // Mixed arrays
  for (const key of MIXED_ARRAY_KEYS) {
    if (Array.isArray(node[key]) && node[key].length > 0) {
      debug.candidateArrayPaths.push({ path: pathPrefix ? `${pathPrefix}.${key}` : key, count: node[key].length });
      return splitMixedArray(node[key]);
    }
  }

  // OpenAI-style choices array
  if (Array.isArray(node.choices) && node.choices.length > 0) {
    const first = node.choices[0];
    if (first?.message?.content) {
      const inner = tryExtractNode(first.message.content, debug, pathPrefix ? `${pathPrefix}.choices[0].message.content` : 'choices[0].message.content');
      if (inner) return inner;
    }
    if (first) {
      const inner = tryExtractNode(first, debug, pathPrefix ? `${pathPrefix}.choices[0]` : 'choices[0]');
      if (inner) return inner;
    }
  }

  // Wrapper fields
  for (const key of WRAPPER_KEYS) {
    if (node[key] == null) continue;
    const innerPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    const inner = tryExtractNode(node[key], debug, innerPath);
    if (inner) return inner;
  }

  return null;
}

/**
 * Extract themes from AI result using tolerant structural parsing.
 * Handles: direct arrays, wrapper objects, JSON strings (with code fences),
 * mixed arrays with scope/category classification, and nested wrappers.
 * Returns a structural debug summary for zero-theme runs.
 */
function extractThemes(result) {
  const debug = {
    rawType: result === null ? 'null' : Array.isArray(result) ? 'array' : typeof result,
    topLevelKeys: [],
    candidateArrayPaths: [],
    parsedFromString: false,
    parseErrorType: null,
    extractedCategoryCount: 0,
    extractedCrossCategoryCount: 0,
    extractedMixedThemeCount: 0,
  };

  const found = tryExtractNode(result, debug, '');
  if (found) {
    const mixedCount = found.categoryThemes.length + found.crossCategoryThemes.length;
    debug.extractedCategoryCount = found.categoryThemes.length;
    debug.extractedCrossCategoryCount = found.crossCategoryThemes.length;
    debug.extractedMixedThemeCount = mixedCount;
    return { ...found, rawCount: mixedCount, debug };
  }
  return { categoryThemes: [], crossCategoryThemes: [], rawCount: 0, debug };
}

/**
 * Generate AI thematic suggestions. Makes 1 AI call.
 * Returns a summary with counts. Preserves existing pending AI suggestions
 * if the new run yields 0 valid suggestions.
 */
export async function generateThematicSuggestions(assessmentId, userId, onProgress) {
  onProgress?.('מכין את נתוני הפרוטוקול...');
  const ctx = await loadThematicContext(assessmentId);
  const { assessment, allItems, responses, reviews, scorings, observations, quantSnapshot } = ctx;

  if (!assessment) throw new Error('הערכה לא נמצאה');

  const itemsContext = buildItemsContext(allItems, responses, reviews, scorings);
  const prompt = buildThematicPrompt(itemsContext, quantSnapshot, assessment, observations);

  onProgress?.('שולח לניתוח תמטי...');
  const result = await base44.integrations.Core.InvokeLLM({
    prompt,
    model: 'claude_sonnet_4_6',
    response_json_schema: THEMATIC_OUTPUT_SCHEMA,
  });

  onProgress?.('ממתין להצעות AI...');

  // Tolerant extraction with aliases
  const { categoryThemes, crossCategoryThemes, rawCount, debug } = extractThemes(result);

  // Enforce limits (1 per category, max 2 cross-category)
  const seenCategories = new Set();
  const filteredCategoryThemes = [];
  for (const theme of categoryThemes) {
    const cat = theme.category_number;
    if (cat && !seenCategories.has(cat) && cat >= 1 && cat <= 6) {
      seenCategories.add(cat);
      filteredCategoryThemes.push(theme);
    }
  }
  const filteredCrossCategoryThemes = crossCategoryThemes.slice(0, 2);

  onProgress?.('בודק ושומר הצעות תקינות...');

  // Build valid suggestions list (normalize supporting items, skip invalid)
  const validSuggestions = [];
  const skipped = [];

  for (const theme of filteredCategoryThemes) {
    const supporting = normalizeSupportingItems(
      theme.supporting_item_numbers ?? theme.supporting_items ?? theme.supportingItems
    );
    if (supporting.length === 0) {
      skipped.push({ title: theme.theme_title || `קטגוריה ${theme.category_number}`, reason: 'אין פריטים תומכים תקינים' });
      continue;
    }
    validSuggestions.push({ theme, supporting, scope: 'category_specific' });
  }

  for (const theme of filteredCrossCategoryThemes) {
    const supporting = normalizeSupportingItems(
      theme.supporting_item_numbers ?? theme.supporting_items ?? theme.supportingItems
    );
    if (supporting.length === 0) {
      skipped.push({ title: theme.theme_title || 'בין-קטגוריאלי', reason: 'אין פריטים תומכים תקינים' });
      continue;
    }
    validSuggestions.push({ theme, supporting, scope: 'cross_category' });
  }

  // If no valid suggestions, preserve existing — do NOT delete
  if (validSuggestions.length === 0) {
    let reason = 'לא נמצאו הצעות תקינות לשמירה';
    if (rawCount === 0) {
      reason = !result ? 'תגובת AI ריקה' : 'לא נמצאו תמות בפלט ה-AI (ייתכן שמדובר בבעיית פרסור או מפתחות שגויים)';
    } else if (skipped.length > 0) {
      reason = `כל ${skipped.length} ההצעות נפסלו — חסרים פריטים תומכים תקינים`;
    }

    const skippedReasons = skipped.map(s => ({ title: s.title, reason: s.reason }));
    onProgress?.('הושלם ללא הצעות תקינות');
    return {
      success: false,
      warning: true,
      warningMessage: 'ה-AI השלים את ההרצה אך לא נמצאו הצעות תקינות לשמירה. ההצעות הקיימות לא נמחקו.',
      reason,
      rawCategoryCount: categoryThemes.length,
      rawCrossCategoryCount: crossCategoryThemes.length,
      savedCount: 0,
      skippedCount: skipped.length,
      skipped,
      debug: {
        rawType: debug.rawType,
        topLevelKeys: debug.topLevelKeys,
        candidateArrayPaths: debug.candidateArrayPaths,
        parsedFromString: debug.parsedFromString,
        parseErrorType: debug.parseErrorType,
        extractedCategoryCount: debug.extractedCategoryCount,
        extractedCrossCategoryCount: debug.extractedCrossCategoryCount,
        extractedMixedThemeCount: debug.extractedMixedThemeCount,
        validSuggestionsCount: 0,
        skippedReasons,
      },
    };
  }

  // We have valid suggestions — now safe to delete old pending AI suggestions
  const existingFindings = await base44.entities.ThematicFinding.filter({
    assessment_id: assessmentId,
    source: 'ai_suggested',
    status: 'pending_review',
  });
  for (const f of existingFindings) {
    await base44.entities.ThematicFinding.delete(f.id);
  }

  // Save valid suggestions
  const errors = [];
  let savedCount = 0;

  for (const { theme, supporting, scope } of validSuggestions) {
    try {
      const title = sanitizeText(theme.theme_title || '');
      const observation = sanitizeText(theme.textual_observation || '');
      const interpretation = sanitizeText(theme.theme_interpretation || '');
      const hypothesis = sanitizeText(theme.integrative_hypothesis || '');
      const confNorm = normalizeConfidence(theme.confidence);
      const contradicting = normalizeSupportingItems(theme.contradicting_item_numbers);
      const isCross = scope === 'cross_category';

      await base44.entities.ThematicFinding.create({
        assessment_id: assessmentId,
        theme_scope: scope,
        category_number: isCross ? 'CrossCategory' : String(theme.category_number),
        theme_title: title,
        textual_observation: observation,
        theme_interpretation: interpretation,
        integrative_hypothesis: hypothesis || null,
        supporting_item_numbers: JSON.stringify(supporting),
        contradicting_item_numbers: JSON.stringify(contradicting),
        relevant_observation_notes: theme.relevant_observation_notes || null,
        performance_features: theme.performance_features || null,
        confidence: confNorm,
        status: 'pending_review',
        source: 'ai_suggested',
        theme_name: title,
        observation_text: observation,
        professional_hypothesis: interpretation,
        final_observation_text: observation,
        final_theme_text: title,
        final_integrative_hypothesis: hypothesis,
        final_confidence: confNorm,
        source_type: 'AIProposal',
        review_status: 'Draft',
        counterevidence_item_numbers: JSON.stringify(contradicting),
        audit_notes: `נוצר על ידי AI ב-${new Date().toLocaleString('he-IL')}`,
      });
      savedCount++;
    } catch (err) {
      errors.push(`${theme.theme_title || 'תמה'}: ${err.message}`);
    }
  }

  onProgress?.('הושלם.');
  return {
    success: savedCount > 0,
    warning: savedCount === 0,
    rawCategoryCount: categoryThemes.length,
    rawCrossCategoryCount: crossCategoryThemes.length,
    savedCount,
    skippedCount: skipped.length,
    skipped,
    errors,
    debug: {
      rawType: debug.rawType,
      topLevelKeys: debug.topLevelKeys,
      candidateArrayPaths: debug.candidateArrayPaths,
      parsedFromString: debug.parsedFromString,
      parseErrorType: debug.parseErrorType,
      extractedCategoryCount: debug.extractedCategoryCount,
      extractedCrossCategoryCount: debug.extractedCrossCategoryCount,
      extractedMixedThemeCount: debug.extractedMixedThemeCount,
      validSuggestionsCount: savedCount,
      skippedReasons: skipped.map(s => ({ title: s.title, reason: s.reason })),
    },
  };
}

/**
 * Save a manual theme.
 */
export async function saveManualTheme(assessmentId, userId, data) {
  const supporting = data.supporting_item_numbers || [];
  if (supporting.length === 0) {
    throw new Error('חובה לציין לפחות פריט תומך אחד');
  }

  const confNorm = normalizeConfidence(data.confidence);

  return await base44.entities.ThematicFinding.create({
    assessment_id: assessmentId,
    theme_scope: data.theme_scope || 'category_specific',
    category_number: data.theme_scope === 'cross_category' ? 'CrossCategory' : String(data.category_number || ''),
    theme_title: data.theme_title || '',
    textual_observation: data.textual_observation || '',
    theme_interpretation: data.theme_interpretation || '',
    integrative_hypothesis: data.integrative_hypothesis || null,
    supporting_item_numbers: JSON.stringify(supporting),
    contradicting_item_numbers: JSON.stringify(data.contradicting_item_numbers || []),
    confidence: confNorm,
    status: 'manually_added',
    source: 'human_added',
    evaluator_notes: data.evaluator_notes || null,
    approved_by: userId,
    approved_at: new Date().toISOString(),
    theme_name: data.theme_title || '',
    observation_text: data.textual_observation || '',
    professional_hypothesis: data.theme_interpretation || '',
    final_observation_text: data.textual_observation || '',
    final_theme_text: data.theme_title || '',
    final_integrative_hypothesis: data.integrative_hypothesis || null,
    final_confidence: confNorm,
    source_type: 'ProfessionalManual',
    review_status: 'ManuallyAdded',
    counterevidence_item_numbers: JSON.stringify(data.contradicting_item_numbers || []),
    reviewed_by_user_id: userId,
    reviewed_at: new Date().toISOString(),
    audit_notes: `נוספה ידנית ב-${new Date().toLocaleString('he-IL')}`,
  });
}

/**
 * Update theme status (approve, edit, reject).
 */
export async function updateThemeStatus(findingId, status, userId, edits) {
  const update = {
    status,
    approved_by: (status === 'approved' || status === 'edited') ? userId : null,
    approved_at: (status === 'approved' || status === 'edited') ? new Date().toISOString() : null,
  };

  const legacyStatus = status === 'approved' ? 'Approved'
    : status === 'edited' ? 'Edited'
    : status === 'rejected' ? 'Rejected'
    : status === 'manually_added' ? 'ManuallyAdded'
    : 'Draft';
  update.review_status = legacyStatus;
  update.reviewed_by_user_id = userId;
  update.reviewed_at = new Date().toISOString();

  if (edits) {
    if (edits.theme_scope !== undefined) {
      update.theme_scope = edits.theme_scope;
      update.category_number = edits.theme_scope === 'cross_category' ? 'CrossCategory' : String(edits.category_number || '');
    }
    if (edits.theme_title !== undefined) {
      update.theme_title = edits.theme_title;
      update.theme_name = edits.theme_title;
      update.final_theme_text = edits.theme_title;
    }
    if (edits.textual_observation !== undefined) {
      update.textual_observation = edits.textual_observation;
      update.observation_text = edits.textual_observation;
      update.final_observation_text = edits.textual_observation;
    }
    if (edits.theme_interpretation !== undefined) {
      update.theme_interpretation = edits.theme_interpretation;
      update.professional_hypothesis = edits.theme_interpretation;
    }
    if (edits.integrative_hypothesis !== undefined) {
      update.integrative_hypothesis = edits.integrative_hypothesis;
      update.final_integrative_hypothesis = edits.integrative_hypothesis;
    }
    if (edits.supporting_item_numbers !== undefined) {
      update.supporting_item_numbers = JSON.stringify(edits.supporting_item_numbers);
    }
    if (edits.contradicting_item_numbers !== undefined) {
      update.contradicting_item_numbers = JSON.stringify(edits.contradicting_item_numbers);
      update.counterevidence_item_numbers = JSON.stringify(edits.contradicting_item_numbers);
    }
    if (edits.confidence !== undefined) {
      const confNorm = normalizeConfidence(edits.confidence);
      update.confidence = confNorm;
      update.final_confidence = confNorm;
    }
    if (edits.evaluator_notes !== undefined) {
      update.evaluator_notes = edits.evaluator_notes;
    }
    update.source = 'human_edited';
  }

  return await base44.entities.ThematicFinding.update(findingId, update);
}