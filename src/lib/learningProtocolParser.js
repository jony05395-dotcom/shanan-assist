/**
 * Learning Protocol Parser — client-side, mirrors the professional xlsxParser.
 * Reuses parseWorkbookFile (xlsx npm) for reliable CSV/XLSX parsing.
 *
 * Robust column detection: header alias + content-inference fallback.
 * Handles messy Hebrew headers, duplicate "פריט" columns, V/X scoring, US(-), etc.
 *
 * No server upload, no ExtractDataFromUploadedFile, no LLM calls.
 * Writes only to Learning data structures (Response + LearningItemDecision).
 */
import { parseWorkbookFile, normalizeHeader } from '@/lib/xlsxParser';

export const PARSER_VERSION = 'learning-parser-debug-v3-item-number-name-column';

// ─── Alias lists (normalized: lowercase, spaces→underscores, punctuation stripped) ───

const ITEM_NUMBER_ALIASES = [
  'item_number', 'item_num', 'item', 'item_no', 'number', 'no', 'num', '#',
  'מספר_פריט', 'מס_פריט', 'מס׳_פריט', 'פריט', 'מספר', 'מס', 'מס׳',
];

const RESPONSE_ALIASES = [
  'response_text', 'response', 'answer', 'completion', 'subject_response', 'resp',
  'תשובה', 'תגובה', 'השלמה', 'תשובת_נבדק', 'תשובת_הנבדק',
  'תשובת_מועמד', 'השלמת_משפט',
];

const SENTENCE_STEM_ALIASES = [
  'sentence_stem', 'stem', 'prompt', 'item_text',
  'משפט', 'תחילית', 'תחילית_משפט', 'נוסח_פריט',
  'פריט', 'נוסח', 'התחלת_משפט',
];

const HUMAN_SCORE_ALIASES = [
  'human_score', 'learner_score', 'score', 'final_score', 'scoring',
  'human_scoring', 'expert_score', 'imported_score', 'h_score',
  'ציון', 'ציון_אדם', 'ציון_מעריך', 'ציון_מומחה', 'ציינון', 'הכרעה',
  'הכרעה_כמותית', 'ציון_כמותי', 'ציון_פריט', 'ציון_שנן', 'סימון',
  'r_us', 'r_us_', 'us_', 'פלוס_מינוס',
];

const FOCUS_CODE_ALIASES = [
  'focus_code', 'focus', 'pos', 'p_o_s', 'area', 'focus_area',
  'מוקד', 'קוד_מוקד', 'מוקד_השקעה', 'מוקד_ציינון', 'קוד_איכותי',
  'o_p_s', 'p_o_s', 'pos',
];

const CATEGORY_ALIASES = [
  'category', 'category_number', 'cat', 'קטגוריה', 'קטגוריה_מספר',
  'קט', 'num_category',
];

const PATHOLOGY_FLAG_ALIASES = [
  'pathology_flag', 'pathology', 'pt', 'special_review', 'special_review_flag',
  'פתולוגיה', 'דגל_פתולוגיה', 'בדיקה_מיוחדת', 'חריג',
];

const REASONING_ALIASES = [
  'reasoning', 'rationale', 'explanation', 'notes', 'note', 'comments', 'reason',
  'נימוק', 'הסבר', 'הערה', 'הערות', 'הערת_מעריך', 'תמה', 'ניתוח', 'פירוש',
];

// ─── Score normalization (maps messy values to canonical score strings) ───────
// Canonical values: ["+", "-", "R", "R1", "R2", "R3", "US"]

export function normalizeLearningScore(rawValue) {
  if (rawValue === null || rawValue === undefined) return null;
  const s = String(rawValue).trim();
  if (s === '') return null;
  // Clean: lowercase, remove spaces, remove parentheses
  const cleaned = s.toLowerCase().replace(/\s+/g, '').replace(/[()]/g, '');

  // Plus: +, *, V, v, positive, חיובי, פלוס, plus, Plus
  if (['+', '*', 'v', 'positive', 'חיובי', 'פלוס', 'plus'].includes(cleaned)) return '+';
  // Minus: -, X, x, negative, שלילי, מינוס, minus, Minus
  if (['-', 'x', 'negative', 'שלילי', 'מינוס', 'minus'].includes(cleaned)) return '-';
  // US variants: US, US(-), US(+), US+, US-
  if (cleaned.startsWith('us')) return 'US';
  // R variants: bare R → R, R1, R2, R3
  if (cleaned === 'r') return 'R';
  if (cleaned === 'r1') return 'R1';
  if (cleaned === 'r2') return 'R2';
  if (cleaned === 'r3') return 'R3';

  return null;
}

export function normalizeFocusCode(rawValue) {
  if (rawValue === null || rawValue === undefined) return null;
  const f = String(rawValue).trim().toUpperCase().replace(/\s+/g, '');
  if (f === '') return null;
  if (['P', 'O', 'S'].includes(f)) return f;
  const cleaned = f.replace(/[\/\-]/g, '');
  if (['NA', 'לארלוונטי', 'לאחל', 'NOTAPPLICABLE'].includes(cleaned)) return 'NotApplicable';
  return null;
}

export function normalizePathologyFlag(rawValue) {
  if (rawValue === null || rawValue === undefined) return false;
  const s = String(rawValue).trim().toLowerCase();
  if (s === '') return false;
  return ['true', '1', 'כן', 'yes', 'y', 'pt', 'דרוש', 'required', 'חריג'].includes(s);
}

// ─── Header matching helpers ───────────────────────────────────────────────────

function isHebrewText(s) {
  return /[\u0590-\u05FF]/.test(s);
}

// More aggressive normalization: strips / + - ( ) so headers like
// "R / US / + / -" → "r_us" and "O / P / S" → "o_p_s" match aliases.
function normalizeHeaderAggressive(value) {
  return normalizeHeader(value)
    .replace(/[\/+\-()]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function matchesAlias(header, aliases) {
  const n = normalizeHeaderAggressive(header);
  return aliases.some((a) => n === a);
}

function findAllAliasIndices(headerRow, aliases) {
  const indices = [];
  for (let i = 0; i < headerRow.length; i++) {
    if (matchesAlias(headerRow[i], aliases)) indices.push(i);
  }
  return indices;
}

// ─── Content inference helpers ─────────────────────────────────────────────────

function getColumnSample(dataRows, colIdx, maxRows = 20) {
  const values = [];
  for (let i = 0; i < dataRows.length && values.length < maxRows; i++) {
    const row = dataRows[i];
    if (!Array.isArray(row)) continue;
    const v = row[colIdx];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      values.push(v);
    }
  }
  return values;
}

function isItemNumberContent(values) {
  if (values.length < 3) return false;
  let valid = 0;
  const unique = new Set();
  let maxVal = 0;
  let minVal = Infinity;
  for (const v of values) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 65) {
      valid++;
      unique.add(n);
      if (n > maxVal) maxVal = n;
      if (n < minVal) minVal = n;
    }
  }
  if (valid / values.length < 0.7) return false;
  // Distinguish item_number (broad range, unique) from category_number (1-6, repeated)
  if (maxVal - minVal < 10) return false;
  if (unique.size / valid < 0.5) return false;
  return true;
}

function isCategoryNumberContent(values) {
  if (values.length < 3) return false;
  let valid = 0;
  const unique = new Set();
  for (const v of values) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 6) {
      valid++;
      unique.add(n);
    }
  }
  if (valid / values.length < 0.7) return false;
  // Category numbers have low uniqueness (1-6, many repeats)
  if (unique.size > 6) return false;
  return true;
}

function isScoreContent(values) {
  if (values.length < 3) return false;
  let valid = 0;
  for (const v of values) {
    if (normalizeLearningScore(v) !== null) valid++;
  }
  return valid / values.length >= 0.5;
}

function isFocusCodeContent(values) {
  if (values.length < 3) return false;
  let valid = 0;
  for (const v of values) {
    const f = normalizeFocusCode(v);
    if (f && f !== 'NotApplicable') valid++;
  }
  return valid / values.length >= 0.5;
}

function isResponseContent(values) {
  if (values.length < 3) return false;
  let textCount = 0;
  const unique = new Set();
  for (const v of values) {
    const s = String(v).trim();
    if (s === '') continue;
    if (normalizeLearningScore(v) !== null) continue;
    const f = normalizeFocusCode(v);
    if (f && f !== 'NotApplicable') continue;
    if (Number.isFinite(Number(s)) && s.length < 4) continue;
    textCount++;
    unique.add(s.toLowerCase());
  }
  return textCount / values.length >= 0.6 && unique.size >= Math.min(3, Math.floor(values.length / 2));
}

// ─── Column detection (header alias + content inference) ────────────────────────

function makeDetection(index, originalHeader, method, confidence, reason, exampleValues) {
  return { index, originalHeader, method, confidence, reason, exampleValues: exampleValues.slice(0, 5).map(String) };
}

function detectItemNumber(headerRow, dataRows) {
  const matching = findAllAliasIndices(headerRow, ITEM_NUMBER_ALIASES);
  const categoryIdxs = findAllAliasIndices(headerRow, CATEGORY_ALIASES);

  // Check if any alias match has numeric content (excluding category columns)
  for (const idx of matching) {
    if (categoryIdxs.includes(idx)) continue;
    const values = getColumnSample(dataRows, idx);
    if (isItemNumberContent(values)) {
      return makeDetection(idx, headerRow[idx], 'header_alias', 'high', 'Header alias match + content confirms numeric 1-65', values);
    }
  }

  // Content inference on all columns (excluding category columns)
  let bestItemCol = -1;
  let bestItemUnique = 0;
  for (let i = 0; i < headerRow.length; i++) {
    if (categoryIdxs.includes(i)) continue;
    const values = getColumnSample(dataRows, i);
    if (isItemNumberContent(values)) {
      const uniqueCount = new Set(
        values.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 65)
      ).size;
      if (uniqueCount > bestItemUnique) {
        bestItemUnique = uniqueCount;
        bestItemCol = i;
      }
    }
  }
  if (bestItemCol >= 0) {
    const values = getColumnSample(dataRows, bestItemCol);
    return makeDetection(bestItemCol, headerRow[bestItemCol] || `(col ${bestItemCol + 1})`, 'content_inference', 'medium', 'No header alias — column content is numeric 1-65 (unique, broad range)', values);
  }

  // Last resort: if there was a header alias match (even with non-numeric content), use it
  if (matching.length >= 1) {
    const idx = matching[0];
    const values = getColumnSample(dataRows, idx);
    return makeDetection(idx, headerRow[idx], 'header_alias', 'low', 'Header alias match (content not numeric, no better candidate found)', values);
  }

  return makeDetection(-1, null, 'not_detected', 'low', 'No item_number column found', []);
}

function detectByAliasAndContent(headerRow, dataRows, aliases, contentDetector, fieldName, excludeIdxs) {
  const matching = findAllAliasIndices(headerRow, aliases).filter((i) => !excludeIdxs.includes(i));

  if (matching.length >= 1) {
    const idx = matching[0];
    const values = getColumnSample(dataRows, idx);
    return makeDetection(idx, headerRow[idx], 'header_alias', 'high', `${fieldName} header alias match`, values);
  }

  // Content inference fallback
  for (let i = 0; i < headerRow.length; i++) {
    if (excludeIdxs.includes(i)) continue;
    const values = getColumnSample(dataRows, i);
    if (contentDetector && contentDetector(values)) {
      return makeDetection(i, headerRow[i] || `(col ${i + 1})`, 'content_inference', 'medium', `${fieldName} inferred from column content`, values);
    }
  }

  return makeDetection(-1, null, 'not_detected', 'low', `${fieldName} not detected`, []);
}

function detectSentenceStem(headerRow, dataRows, excludeIdxs) {
  const matching = findAllAliasIndices(headerRow, SENTENCE_STEM_ALIASES).filter((i) => !excludeIdxs.includes(i));
  if (matching.length >= 1) {
    const idx = matching[0];
    return makeDetection(idx, headerRow[idx], 'header_alias', 'high', 'sentence_stem header alias match', getColumnSample(dataRows, idx));
  }
  return makeDetection(-1, null, 'not_detected', 'low', 'sentence_stem not detected', []);
}

function detectCategoryNumber(headerRow, dataRows, excludeIdxs) {
  const matching = findAllAliasIndices(headerRow, CATEGORY_ALIASES).filter((i) => !excludeIdxs.includes(i));
  if (matching.length >= 1) {
    const idx = matching[0];
    return makeDetection(idx, headerRow[idx], 'header_alias', 'high', 'category_number header alias match', getColumnSample(dataRows, idx));
  }
  // Content inference fallback
  for (let i = 0; i < headerRow.length; i++) {
    if (excludeIdxs.includes(i)) continue;
    const values = getColumnSample(dataRows, i);
    if (isCategoryNumberContent(values)) {
      return makeDetection(i, headerRow[i] || `(col ${i + 1})`, 'content_inference', 'medium', 'category_number inferred from content (values 1-6, repeated)', values);
    }
  }
  return makeDetection(-1, null, 'not_detected', 'low', 'category_number not detected', []);
}

// ─── Header row detection ───────────────────────────────────────────────────────

function scoreHeaderRow(row) {
  let score = 0;
  const hasItem = row.some((c) => matchesAlias(c, ITEM_NUMBER_ALIASES));
  const hasResponse = row.some((c) => matchesAlias(c, RESPONSE_ALIASES));
  if (hasItem) score += 10;
  if (hasResponse) score += 10;
  if (hasItem && hasResponse) score += 5;
  return score;
}

function detectHeaderRow(matrix) {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(25, matrix.length);
  for (let i = 0; i < limit; i++) {
    const s = scoreHeaderRow(matrix[i]);
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  }
  return { headerRowIdx: bestIdx, headerScore: bestScore };
}

// ─── Main: parse file → structured preview data ─────────────────────────────────

export async function parseLearningFile(file) {
  const sheets = await parseWorkbookFile(file);
  if (!sheets || sheets.length === 0) {
    throw new Error('הקובץ ריק או אינו מכיל גיליונות.');
  }

  // Pick the sheet with the best header score
  let bestSheet = sheets[0];
  let bestHeaderIdx = 0;
  let bestScore = -1;
  for (const sheet of sheets) {
    const { headerRowIdx, headerScore } = detectHeaderRow(sheet.matrix);
    if (headerScore > bestScore) {
      bestScore = headerScore;
      bestSheet = sheet;
      bestHeaderIdx = headerRowIdx;
    }
  }

  const headerRow = bestSheet.matrix[bestHeaderIdx] || [];
  const dataRows = bestSheet.matrix.slice(bestHeaderIdx + 1);
  const allColumns = headerRow.filter((h) => String(h ?? '').trim() !== '');

  // ── Detect columns (header alias + content inference) ──
  const itemDet = detectItemNumber(headerRow, dataRows);
  if (itemDet.index < 0) {
    throw new Error(
      `לא ניתן למפות עמודת מספר פריט. עמודות בקובץ: ${allColumns.join(', ')}`
    );
  }

  const responseDet = detectByAliasAndContent(
    headerRow, dataRows, RESPONSE_ALIASES, isResponseContent, 'response', [itemDet.index]
  );
  if (responseDet.index < 0) {
    throw new Error(
      `לא ניתן למפות עמודת תשובה. עמודות בקובץ: ${allColumns.join(', ')}`
    );
  }

  const excludeSoFar = [itemDet.index, responseDet.index];

  const categoryDet = detectCategoryNumber(headerRow, dataRows, excludeSoFar);
  const categoryIdx = categoryDet.index;

  const humanScoreDet = detectByAliasAndContent(
    headerRow, dataRows, HUMAN_SCORE_ALIASES, isScoreContent, 'human_score', excludeSoFar
  );
  const focusCodeDet = detectByAliasAndContent(
    headerRow, dataRows, FOCUS_CODE_ALIASES, isFocusCodeContent, 'focus_code', [...excludeSoFar, humanScoreDet.index]
  );
  const pathologyDet = detectByAliasAndContent(
    headerRow, dataRows, PATHOLOGY_FLAG_ALIASES, null, 'pathology_flag', [...excludeSoFar, humanScoreDet.index, focusCodeDet.index]
  );
  const reasoningDet = detectByAliasAndContent(
    headerRow, dataRows, REASONING_ALIASES, null, 'reasoning', [...excludeSoFar, humanScoreDet.index, focusCodeDet.index, pathologyDet.index]
  );
  const stemDet = detectSentenceStem(headerRow, dataRows, [...excludeSoFar, humanScoreDet.index, focusCodeDet.index, pathologyDet.index, reasoningDet.index]);

  const itemIdx = itemDet.index;
  const responseIdx = responseDet.index;
  const humanScoreIdx = humanScoreDet.index;
  const focusCodeIdx = focusCodeDet.index;
  const pathologyIdx = pathologyDet.index;
  const reasoningIdx = reasoningDet.index;

  const detectedColumns = {
    item: itemIdx >= 0 ? headerRow[itemIdx] : null,
    category: categoryIdx >= 0 ? headerRow[categoryIdx] : null,
    response: responseIdx >= 0 ? headerRow[responseIdx] : null,
    human_score: humanScoreIdx >= 0 ? headerRow[humanScoreIdx] : null,
    focus_code: focusCodeIdx >= 0 ? headerRow[focusCodeIdx] : null,
    pathology_flag: pathologyIdx >= 0 ? headerRow[pathologyIdx] : null,
    reasoning: reasoningIdx >= 0 ? headerRow[reasoningIdx] : null,
    sentence_stem: stemDet.index >= 0 ? headerRow[stemDet.index] : null,
  };

  const hasScoringColumns = humanScoreIdx >= 0;

  // ── Build parsed rows ──
  const rows = [];
  const seenItems = new Set();
  const duplicates = [];
  const invalidItems = [];
  const skippedScoreRows = [];
  let ignoredScoreCount = 0;
  let nonEmptyDataRows = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) continue;
    nonEmptyDataRows++;

    const rawItem = String(row[itemIdx] ?? '').trim();
    const responseText = String(row[responseIdx] ?? '').trim();

    if (rawItem === '' && responseText === '') continue;

    const itemNum = Number(rawItem);

    if (!Number.isInteger(itemNum) || itemNum < 1 || itemNum > 65) {
      invalidItems.push(`שורה ${bestHeaderIdx + 2 + i}: מספר פריט "${rawItem}" אינו תקף (1-65)`);
      continue;
    }

    if (seenItems.has(itemNum)) {
      duplicates.push(itemNum);
      continue;
    }
    seenItems.add(itemNum);

    const parsedRow = {
      item_number: itemNum,
      response_text: responseText,
    };

    // Parse category number from detected column (if available)
    if (categoryIdx >= 0) {
      const catNum = Number(row[categoryIdx]);
      parsedRow.category_number = Number.isInteger(catNum) && catNum >= 1 && catNum <= 6 ? catNum : null;
    }

    // Normalize scoring fields
    if (humanScoreIdx >= 0) {
      const rawScore = row[humanScoreIdx];
      const normalized = normalizeLearningScore(rawScore);
      parsedRow.human_score = normalized;
      parsedRow.raw_human_score = rawScore !== null && rawScore !== undefined && String(rawScore).trim() !== '' ? String(rawScore).trim() : null;

      // Classify non-normalizing scores:
      // - Hebrew text (e.g. "לא פותח ציינון") or blank → ignored (likely cat 5-6)
      // - Looks like a quantitative score but couldn't normalize → invalid
      if (parsedRow.raw_human_score && !normalized) {
        if (isHebrewText(parsedRow.raw_human_score)) {
          ignoredScoreCount++;
        } else {
          skippedScoreRows.push({
            item_number: itemNum,
            rawValue: parsedRow.raw_human_score,
            reason: 'לא ניתן לנרמל ערך ציון',
          });
        }
      } else if (!parsedRow.raw_human_score) {
        // Blank score — ignored (likely category 5-6)
        ignoredScoreCount++;
      }
    }

    if (focusCodeIdx >= 0) {
      parsedRow.focus_code = normalizeFocusCode(row[focusCodeIdx]);
    }
    if (pathologyIdx >= 0) {
      parsedRow.pathology_flag = normalizePathologyFlag(row[pathologyIdx]);
    }
    if (reasoningIdx >= 0) {
      const r = row[reasoningIdx];
      parsedRow.reasoning = r !== null && r !== undefined && String(r).trim() !== '' ? String(r).trim() : '';
    }

    rows.push(parsedRow);
  }

  // Missing items
  const missing = [];
  for (let i = 1; i <= 65; i++) {
    if (!seenItems.has(i)) missing.push(i);
  }

  // Valid human score rows (normalized score is not null)
  const validScoreRows = rows.filter((r) => r.human_score !== null && r.human_score !== undefined);

  // Debug: raw + normalized score samples
  const rawScoreSamples = [];
  const normalizedScoreSamples = [];
  if (humanScoreIdx >= 0) {
    for (const row of rows.slice(0, 10)) {
      if (row.raw_human_score) {
        rawScoreSamples.push(row.raw_human_score);
        normalizedScoreSamples.push({
          raw: row.raw_human_score,
          normalized: row.human_score,
          typeof: typeof row.human_score,
        });
      }
    }
  }

  return {
    parser_version: PARSER_VERSION,
    parser_file: 'lib/learningProtocolParser.js',
    parser_function: 'parseLearningFile',
    rawHeaderRow: headerRow,
    rawDataRows: dataRows,
    sheetName: bestSheet.sheetName,
    headerRowNumber: bestHeaderIdx + 1,
    detectedColumns,
    allColumns,
    rows,
    previewRows: rows.slice(0, 5),
    validation: {
      detectedRows: nonEmptyDataRows,
      validRows: rows.length,
      duplicateItems: duplicates,
      invalidItems,
      missingItems: missing,
      hasScoringColumns,
      humanScoreCount: validScoreRows.length,
      ignoredScoreCount,
      skippedScoreRows,
    },
    detection: {
      item: itemDet,
      category: categoryDet,
      response: responseDet,
      human_score: humanScoreDet,
      focus_code: focusCodeDet,
      pathology_flag: pathologyDet,
      reasoning: reasoningDet,
      sentence_stem: stemDet,
    },
    debug: {
      rawScoreSamples,
      normalizedScoreSamples,
      itemDetection: itemDet,
      categoryDetection: categoryDet,
      scoreRawValues: humanScoreIdx >= 0
        ? rows.slice(0, 20).map((r) => ({ item: r.item_number, raw: r.raw_human_score, normalized: r.human_score }))
        : [],
      focusRawValues: focusCodeIdx >= 0
        ? rows.slice(0, 20).map((r) => ({ item: r.item_number, focus: r.focus_code }))
        : [],
      rowCountsWith: {
        validItemNumber: rows.length,
        validResponse: rows.filter((r) => r.response_text && r.response_text.trim()).length,
        validNormalizedScore: rows.filter((r) => r.human_score).length,
        category1to4NormalizedScore: rows.filter((r) => r.human_score && r.category_number && r.category_number >= 1 && r.category_number <= 4).length,
        ignoredCat5to6: rows.filter((r) => !r.human_score && r.category_number && r.category_number >= 5).length,
        invalidQuantitativeScore: skippedScoreRows.length,
      },
    },
  };
}

/**
 * Re-parse with manually selected column indices.
 * Used when automatic detection fails or is uncertain.
 * Takes the raw header row and data rows from the initial parse result,
 * plus a mapping object with column indices selected by the user.
 */
export function reparseWithManualMapping(rawHeaderRow, rawDataRows, mapping) {
  const itemIdx = mapping.item_number ?? -1;
  const responseIdx = mapping.response_text ?? -1;
  const categoryIdx = mapping.category_number ?? -1;
  const humanScoreIdx = mapping.human_score ?? -1;
  const focusCodeIdx = mapping.focus_code ?? -1;
  const pathologyIdx = mapping.pathology_flag ?? -1;
  const reasoningIdx = mapping.reasoning ?? -1;

  const rows = [];
  const seenItems = new Set();
  const duplicates = [];
  const invalidItems = [];
  const skippedScoreRows = [];
  let ignoredScoreCount = 0;
  let nonEmptyDataRows = 0;

  for (let i = 0; i < rawDataRows.length; i++) {
    const row = rawDataRows[i];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) continue;
    nonEmptyDataRows++;

    const rawItem = itemIdx >= 0 ? String(row[itemIdx] ?? '').trim() : '';
    const responseText = responseIdx >= 0 ? String(row[responseIdx] ?? '').trim() : '';

    if (rawItem === '' && responseText === '') continue;

    const itemNum = Number(rawItem);

    if (!Number.isInteger(itemNum) || itemNum < 1 || itemNum > 65) {
      invalidItems.push(`שורה ${i + 2}: מספר פריט "${rawItem}" אינו תקף (1-65)`);
      continue;
    }

    if (seenItems.has(itemNum)) {
      duplicates.push(itemNum);
      continue;
    }
    seenItems.add(itemNum);

    const parsedRow = {
      item_number: itemNum,
      response_text: responseText,
    };

    if (categoryIdx >= 0) {
      const catNum = Number(row[categoryIdx]);
      parsedRow.category_number = Number.isInteger(catNum) && catNum >= 1 && catNum <= 6 ? catNum : null;
    }

    if (humanScoreIdx >= 0) {
      const rawScore = row[humanScoreIdx];
      const normalized = normalizeLearningScore(rawScore);
      parsedRow.human_score = normalized;
      parsedRow.raw_human_score = rawScore !== null && rawScore !== undefined && String(rawScore).trim() !== '' ? String(rawScore).trim() : null;

      if (parsedRow.raw_human_score && !normalized) {
        if (isHebrewText(parsedRow.raw_human_score)) {
          ignoredScoreCount++;
        } else {
          skippedScoreRows.push({
            item_number: itemNum,
            rawValue: parsedRow.raw_human_score,
            reason: 'לא ניתן לנרמל ערך ציון',
          });
        }
      } else if (!parsedRow.raw_human_score) {
        ignoredScoreCount++;
      }
    }

    if (focusCodeIdx >= 0) {
      parsedRow.focus_code = normalizeFocusCode(row[focusCodeIdx]);
    }
    if (pathologyIdx >= 0) {
      parsedRow.pathology_flag = normalizePathologyFlag(row[pathologyIdx]);
    }
    if (reasoningIdx >= 0) {
      const r = row[reasoningIdx];
      parsedRow.reasoning = r !== null && r !== undefined && String(r).trim() !== '' ? String(r).trim() : '';
    }

    rows.push(parsedRow);
  }

  const missing = [];
  for (let i = 1; i <= 65; i++) {
    if (!seenItems.has(i)) missing.push(i);
  }

  const validScoreRows = rows.filter((r) => r.human_score !== null && r.human_score !== undefined);

  const detectedColumns = {
    item: itemIdx >= 0 ? rawHeaderRow[itemIdx] : null,
    category: categoryIdx >= 0 ? rawHeaderRow[categoryIdx] : null,
    response: responseIdx >= 0 ? rawHeaderRow[responseIdx] : null,
    human_score: humanScoreIdx >= 0 ? rawHeaderRow[humanScoreIdx] : null,
    focus_code: focusCodeIdx >= 0 ? rawHeaderRow[focusCodeIdx] : null,
    pathology_flag: pathologyIdx >= 0 ? rawHeaderRow[pathologyIdx] : null,
    reasoning: reasoningIdx >= 0 ? rawHeaderRow[reasoningIdx] : null,
  };

  return {
    parser_version: PARSER_VERSION + '-manual',
    parser_file: 'lib/learningProtocolParser.js',
    parser_function: 'reparseWithManualMapping',
    rawHeaderRow,
    rawDataRows,
    detectedColumns,
    allColumns: rawHeaderRow.filter((h) => String(h ?? '').trim() !== ''),
    rows,
    previewRows: rows.slice(0, 5),
    validation: {
      detectedRows: nonEmptyDataRows,
      validRows: rows.length,
      duplicateItems: duplicates,
      invalidItems,
      missingItems: missing,
      hasScoringColumns: humanScoreIdx >= 0,
      humanScoreCount: validScoreRows.length,
      ignoredScoreCount,
      skippedScoreRows,
    },
    detection: { manual: true },
    debug: {
      manual: true,
      rowCountsWith: {
        validItemNumber: rows.length,
        validResponse: rows.filter((r) => r.response_text && r.response_text.trim()).length,
        validNormalizedScore: rows.filter((r) => r.human_score).length,
        category1to4NormalizedScore: rows.filter((r) => r.human_score && r.category_number && r.category_number >= 1 && r.category_number <= 4).length,
        ignoredCat5to6: rows.filter((r) => !r.human_score && r.category_number && r.category_number >= 5).length,
        invalidQuantitativeScore: skippedScoreRows.length,
      },
    },
    isManualMapping: true,
  };
}