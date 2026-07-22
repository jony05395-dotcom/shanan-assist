/**
 * Learning Protocol File Parser
 * Robust column mapping for Hebrew & English headers
 * Supports responses-only and human-scored files
 */

// Header aliases
const ITEM_NUMBER_ALIASES = [
  'item_number', 'item_num', 'item', 'number', 'num', 'מספר פריט',
  'פריט', 'מס׳ פריט', 'מספר', 'מס', 'מס׳'
];

const SENTENCE_STEM_ALIASES = [
  'sentence_stem', 'stem', 'prompt', 'התחלת משפט', 'תחילית',
  'משפט', 'opening', 'starter'
];

const RESPONSE_ALIASES = [
  'response', 'answer', 'subject_response', 'completion', 'תשובה',
  'תגובה', 'השלמה', 'תשובת נבדק', 'השלמת משפט', 'resp'
];

const HUMAN_SCORE_ALIASES = [
  'human_score', 'learner_score', 'score', 'final_score', 'ציון',
  'ציון אדם', 'ציון מעריך', 'ציינון', 'הכרעה', 'h_score',
  'expert_score', 'scoring', 'human_scoring'
];

const FOCUS_CODE_ALIASES = [
  'focus_code', 'focus', 'pos', 'p_o_s', 'מוקד', 'קוד מוקד',
  'פוקוס', 'focus_area', 'area'
];

const PATHOLOGY_FLAG_ALIASES = [
  'pathology_flag', 'pt', 'special_review', 'special_review_flag',
  'דגל פתולוגיה', 'פתולוגיה', 'בדיקה מיוחדת', 'חריג', 'pathology',
  'special'
];

const REASONING_ALIASES = [
  'reasoning', 'rationale', 'explanation', 'notes', 'נימוק',
  'הסבר', 'הערת מעריך', 'הערה', 'comments', 'reason'
];

// Normalize score value
function normalizeScore(val) {
  if (!val) return null;
  const s = String(val).trim().toLowerCase().replace(/\s+/g, '');
  
  // Positive
  if (['positive', '+', 'חיובי', 'פלוס', 'plus'].includes(s)) return 'Plus';
  // Negative
  if (['negative', '-', 'שלילי', 'מינוס', 'minus'].includes(s)) return 'Minus';
  // R1-R3, US
  if (['r1', 'r2', 'r3', 'us'].includes(s)) return s.toUpperCase();
  
  return null;
}

// Normalize focus code
function normalizeFocus(val) {
  if (!val) return null;
  const f = String(val).trim().toUpperCase().replace(/\s+/g, '');
  
  if (['P', 'O', 'S'].includes(f)) return f;
  if (['NA', 'N/A', 'לא רלוונטי', 'לא חל', 'notapplicable'].includes(f.replace(/[\/\-]/g, '')))
    return 'NotApplicable';
  
  return null;
}

// Normalize boolean flag
function normalizeFlag(val) {
  if (!val) return false;
  const s = String(val).trim().toLowerCase();
  return ['true', '1', 'כן', 'yes', 'y', 'דרוש', 'required'].includes(s);
}

/**
 * Parse raw sheet data (array of objects) into learning response + scoring data
 */
export function parseProtocolData(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new Error('לא נמצאו שורות בקובץ');
  }

  // Detect headers (keys from first row)
  const firstRow = rawRows[0];
  const headerKeys = Object.keys(firstRow || {});
  
  // Find mapped columns (case-insensitive search)
  const findHeader = (aliases) => {
    const key = headerKeys.find((k) =>
      aliases.some((a) => k.toLowerCase().replace(/\s+/g, '') === a.toLowerCase().replace(/\s+/g, ''))
    );
    return key || null;
  };

  const itemNumberCol = findHeader(ITEM_NUMBER_ALIASES);
  const responseCol = findHeader(RESPONSE_ALIASES);
  const humanScoreCol = findHeader(HUMAN_SCORE_ALIASES);
  const focusCodeCol = findHeader(FOCUS_CODE_ALIASES);
  const pathologyCol = findHeader(PATHOLOGY_FLAG_ALIASES);
  const reasoningCol = findHeader(REASONING_ALIASES);

  if (!itemNumberCol || !responseCol) {
    throw new Error(
      `לא ניתן למפות עמודות. נדרשות עמודות לפחות: מספר פריט ותשובה.\n` +
      `עמודות בקובץ: ${headerKeys.join(', ')}`
    );
  }

  const responses = [];
  const humanScores = [];
  const seenItems = new Set();
  const duplicates = [];
  const invalidItems = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const itemNum = Number(row[itemNumberCol]);

    // Validate item number
    if (!Number.isInteger(itemNum) || itemNum < 1 || itemNum > 65) {
      invalidItems.push(`שורה ${i + 1}: מספר פריט "${row[itemNumberCol]}" אינו תקף (1-65)`);
      continue;
    }

    // Check duplicates
    if (seenItems.has(itemNum)) {
      duplicates.push(itemNum);
      continue;
    }
    seenItems.add(itemNum);

    const responseText = String(row[responseCol] || '').trim();

    responses.push({
      item_number: itemNum,
      response_text: responseText,
    });

    // Parse human scoring if columns exist
    if (humanScoreCol || focusCodeCol || pathologyCol || reasoningCol) {
      const score = humanScoreCol ? normalizeScore(row[humanScoreCol]) : null;
      const focus = focusCodeCol ? normalizeFocus(row[focusCodeCol]) : null;
      const pathFlag = pathologyCol ? normalizeFlag(row[pathologyCol]) : false;
      const reasoning = reasoningCol ? String(row[reasoningCol] || '').trim() : null;

      // Only save if at least one scoring field is present
      if (score || focus || pathFlag || reasoning) {
        humanScores.push({
          item_number: itemNum,
          learner_score: score,
          learner_focus_code: focus,
          learner_special_review_flag: pathFlag,
          learner_reasoning: reasoning,
        });
      }
    }
  }

  // Detect missing item numbers
  const missing = [];
  for (let i = 1; i <= 65; i++) {
    if (!seenItems.has(i)) {
      missing.push(i);
    }
  }

  const result = {
    responses,
    humanScores: humanScores.length > 0 ? humanScores : null,
    validation: {
      detectedRows: rawRows.length,
      validRows: responses.length,
      duplicateItems: duplicates,
      invalidItems,
      missingItems: missing,
      hasScoringColumns: humanScores.length > 0,
    },
  };

  return result;
}

/**
 * Load and parse file via ExtractDataFromUploadedFile
 * Returns parsed protocol data ready for saving
 */
export async function parseUploadedFile(fileUrl, base44Client) {
  // Extract as generic array of objects (no nested structure)
  const schema = {
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: true, // Allow any columns
    },
  };

  const extracted = await base44Client.integrations.Core.ExtractDataFromUploadedFile({
    file_url: fileUrl,
    json_schema: schema,
  });

  if (extracted.status !== 'success') {
    throw new Error(extracted.details || 'שגיאה בפענוח הקובץ');
  }

  const rawRows = extracted.output || [];
  return parseProtocolData(rawRows);
}