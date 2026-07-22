/**
 * Client-side XLSX/XLS/CSV parser for Shanan test response workbooks.
 * Uses the `xlsx` npm package. No server upload required.
 */
import * as XLSX from 'xlsx';

// ─── Alias lists (normalized: lowercase, spaces→underscores, punctuation stripped) ───

export const ITEM_NUMBER_ALIASES = [
  'item_number', 'item', 'item_no', 'number', 'no', 'num', '#',
  'מספר_פריט', 'מס_פריט', 'פריט', 'מספר',
];

export const RESPONSE_ALIASES = [
  'response_text', 'response', 'answer', 'completion',
  'תשובה', 'תגובה', 'תשובת_הנבדק', 'השלמה', 'השלמת_משפט',
];

export const OBS_ALIASES = [
  'observation_note', 'observation', 'notes', 'note',
  'הערה', 'הערת_תצפית', 'תצפית', 'חריגות',
];

export const TIME_ALIASES = [
  'response_time_seconds', 'response_time', 'time', 'זמן', 'זמן_תשובה',
];

// Columns that should never be treated as responses
export const IGNORE_ALIASES = [
  'score', 'scoring', 'ציון', 'ניתוח', 'theme', 'תמה', 'category', 'קטגוריה',
  'interpretation', 'פרשנות', 'rating', 'דירוג', 'ps', 'pt',
  '+/-', 'r', 'us', 'o/p/s', 'פרסברציה',
];

// Preferred sheet names (lowercased)
const PREFERRED_SHEETS = ['responses', 'תשובות', 'שנן', 'shanan', 'גיליון1', 'sheet1'];

// ─── Header normalization ───────────────────────────────────────────────────────

export function normalizeHeader(value) {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')   // BOM
    .trim()
    .toLowerCase()
    .replace(/[״"'':.,]/g, '')
    .replace(/\s+/g, '_');
}

function matchesAlias(header, aliases) {
  const n = normalizeHeader(header);
  return aliases.some(a => n === a);
}

function findColByAliases(headers, aliases) {
  const idx = headers.findIndex(h => matchesAlias(h, aliases));
  return idx === -1 ? null : headers[idx];
}

// ─── Read workbook into sheet matrices ─────────────────────────────────────────

export async function parseWorkbookFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: true,
    raw: false,
  });

  return workbook.SheetNames.map(sheetName => {
    const worksheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    });
    // Remove fully-empty rows
    const nonEmpty = matrix.filter(row =>
      Array.isArray(row) && row.some(cell => String(cell ?? '').trim() !== '')
    );
    return { sheetName, matrix: nonEmpty };
  });
}

// ─── Score a candidate header row ─────────────────────────────────────────────

function scoreHeaderRow(row) {
  let score = 0;
  const cells = row.map(c => normalizeHeader(c));
  const hasItem = cells.some(c => ITEM_NUMBER_ALIASES.includes(c));
  const hasResponse = cells.some(c => RESPONSE_ALIASES.includes(c));
  if (hasItem) score += 10;
  if (hasResponse) score += 10;
  // bonus if both present
  if (hasItem && hasResponse) score += 5;
  return score;
}

// ─── Score a sheet (how likely it contains Shanan responses) ─────────────────

function scoreSheet(sheetName, matrix) {
  let score = 0;
  const nameLc = sheetName.toLowerCase();
  const prefIdx = PREFERRED_SHEETS.indexOf(nameLc);
  if (prefIdx === 0) score += 20;          // "responses" exact match
  else if (prefIdx > 0) score += 10;       // other preferred names

  // Look at first 25 rows for header-like patterns
  const candidates = matrix.slice(0, 25);
  const bestHeaderScore = Math.max(0, ...candidates.map(r => scoreHeaderRow(r)));
  score += bestHeaderScore;

  return score;
}

// ─── Detect the best header row in a matrix (first 25 non-empty rows) ─────────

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

// ─── Infer columns from a header row ──────────────────────────────────────────

export function inferColumns(headerRow) {
  const itemCol = findColByAliases(headerRow, ITEM_NUMBER_ALIASES);
  const responseCol = findColByAliases(headerRow, RESPONSE_ALIASES);
  const obsCol = findColByAliases(headerRow, OBS_ALIASES);
  const timeCol = findColByAliases(headerRow, TIME_ALIASES);

  const ignoredCols = headerRow.filter(h =>
    !matchesAlias(h, ITEM_NUMBER_ALIASES) &&
    !matchesAlias(h, RESPONSE_ALIASES) &&
    !matchesAlias(h, OBS_ALIASES) &&
    !matchesAlias(h, TIME_ALIASES) &&
    IGNORE_ALIASES.some(ig => normalizeHeader(h).includes(ig))
  );

  return { itemCol, responseCol, obsCol, timeCol, ignoredCols };
}

// Some exported workbooks contain a broken formula/error in the item-number
// header (for example "#NAME?") while a neighbouring sentence-stem column is
// labelled "item"/"פריט". In that case header aliases alone select the wrong
// column. Prefer the column whose values actually look like unique item
// numbers in the supported 1-65 range.
function itemNumberColumnScore(matrix, headerRowIdx, columnIdx) {
  const values = matrix
    .slice(headerRowIdx + 1)
    .map(row => String(row[columnIdx] ?? '').trim())
    .filter(Boolean);

  if (values.length === 0) return 0;
  const valid = values
    .map(Number)
    .filter(value => Number.isInteger(value) && value >= 1 && value <= 65);
  if (valid.length === 0) return 0;

  const validRatio = valid.length / values.length;
  const uniqueRatio = new Set(valid).size / valid.length;
  const coverage = Math.min(valid.length / 40, 1);
  return validRatio * 0.65 + uniqueRatio * 0.25 + coverage * 0.1;
}

export function inferItemNumberColumn(matrix, headerRowIdx, currentItemCol) {
  const headerRow = matrix[headerRowIdx] || [];
  const currentIdx = currentItemCol == null ? -1 : headerRow.indexOf(currentItemCol);
  const currentScore = currentIdx >= 0
    ? itemNumberColumnScore(matrix, headerRowIdx, currentIdx)
    : 0;

  let bestIdx = currentIdx;
  let bestScore = currentScore;
  headerRow.forEach((_header, idx) => {
    const score = itemNumberColumnScore(matrix, headerRowIdx, idx);
    if (score > bestScore) {
      bestIdx = idx;
      bestScore = score;
    }
  });

  // Require strong evidence before overriding a header-based match.
  return bestIdx >= 0 && bestScore >= 0.85 ? headerRow[bestIdx] : currentItemCol;
}

// ─── Build parsed rows from matrix + column assignments ───────────────────────

export function buildParsedRows(matrix, headerRowIdx, itemCol, responseCol, obsCol, timeCol) {
  const headerRow = matrix[headerRowIdx];
  const dataRows = matrix.slice(headerRowIdx + 1);

  const colIndex = (name) => name ? headerRow.findIndex(h => h === name) : -1;
  const itemIdx = colIndex(itemCol);
  const respIdx = colIndex(responseCol);
  const obsIdx = colIndex(obsCol);
  const timeIdx = colIndex(timeCol);

  return dataRows
    .map((row, i) => {
      const rawItem = itemIdx >= 0 ? String(row[itemIdx] ?? '').trim() : '';
      const responseText = respIdx >= 0 ? String(row[respIdx] ?? '').trim() : '';
      const obs = obsIdx >= 0 ? String(row[obsIdx] ?? '').trim() : '';
      const time = timeIdx >= 0 ? row[timeIdx] : null;
      return {
        raw_item_number: rawItem,
        response_text: responseText,
        observation_note: obs || null,
        response_time_seconds: time ? Number(time) : null,
        row_index: headerRowIdx + 2 + i, // 1-based spreadsheet row
      };
    })
    // Drop rows with no item number AND no response (completely empty data rows)
    .filter(r => r.raw_item_number !== '' || r.response_text !== '');
}

// ─── Sequential fallback (no item-number column, exactly 65 rows) ─────────────

export function buildSequentialRows(matrix, headerRowIdx, responseCol, obsCol) {
  const headerRow = matrix[headerRowIdx];
  const dataRows = matrix.slice(headerRowIdx + 1).filter(row =>
    row.some(c => String(c ?? '').trim() !== '')
  );
  const respIdx = responseCol
    ? headerRow.findIndex(h => h === responseCol)
    : 0;
  const obsIdx = obsCol ? headerRow.findIndex(h => h === obsCol) : -1;

  return dataRows.map((row, i) => ({
    raw_item_number: String(i + 1),
    response_text: respIdx >= 0 ? String(row[respIdx] ?? '').trim() : '',
    observation_note: obsIdx >= 0 ? String(row[obsIdx] ?? '').trim() || null : null,
    response_time_seconds: null,
    row_index: headerRowIdx + 2 + i,
    sequentialMapping: true,
  }));
}

// ─── Main: auto-detect best sheet + columns ────────────────────────────────────

export function autoDetect(sheets) {
  if (!sheets || sheets.length === 0) return null;

  // Score sheets and pick best
  const scored = sheets.map(s => ({
    ...s,
    sheetScore: scoreSheet(s.sheetName, s.matrix),
  })).sort((a, b) => b.sheetScore - a.sheetScore);

  const best = scored[0];
  const { headerRowIdx, headerScore } = detectHeaderRow(best.matrix);
  const headerRow = best.matrix[headerRowIdx] || [];
  const cols = inferColumns(headerRow);
  cols.itemCol = inferItemNumberColumn(best.matrix, headerRowIdx, cols.itemCol);

  // Confidence: both columns found = high, one = medium, none = low
  let confidence = 'low';
  if (cols.itemCol && cols.responseCol) confidence = 'high';
  else if (cols.itemCol || cols.responseCol) confidence = 'medium';

  // Detect if sequential mapping might be needed
  const dataRows = best.matrix.slice(headerRowIdx + 1).filter(r =>
    r.some(c => String(c ?? '').trim() !== '')
  );
  const needsSequential = !cols.itemCol && dataRows.length === 65;

  return {
    sheets: scored,
    selectedSheet: best.sheetName,
    selectedSheetIdx: sheets.findIndex(s => s.sheetName === best.sheetName),
    headerRowIdx,
    headerScore,
    headerRow,
    ...cols,
    confidence,
    needsSequential,
    allColumns: headerRow.filter(h => String(h).trim() !== ''),
  };
}
