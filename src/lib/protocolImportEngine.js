/**
 * Shared protocol-ingestion boundary for every upload surface.
 *
 * The UI must never read workbook cells directly. This engine profiles the
 * workbook, resolves columns by stable numeric index, normalizes values and
 * returns one canonical row shape that both professional and learning flows
 * consume.
 */
import { parseLearningFile } from '@/lib/learningProtocolParser';

export const PROTOCOL_IMPORT_VERSION = 'protocol-import-v1';

function columnLabel(detection, fallback) {
  if (!detection || detection.index < 0) return null;
  const header = String(detection.originalHeader ?? '').trim();
  const syntheticHeader = /^\(col \d+\)$/i.test(header);
  return !header || syntheticHeader
    ? `${fallback} (עמודה ${detection.index + 1}, זוהתה לפי תוכן)`
    : header;
}

export async function processProtocolFile(file) {
  const parsed = await parseLearningFile(file);
  const canonicalRows = parsed.rows.map((row) => ({
    item_number: row.item_number,
    response_text: row.response_text || '',
    category_number: row.category_number ?? null,
    sentence_stem: row.sentence_stem ?? null,
    observation_note: row.reasoning || null,
    human_score: row.human_score ?? null,
    raw_human_score: row.raw_human_score ?? null,
    focus_code: row.focus_code ?? null,
    pathology_flag: row.pathology_flag ?? false,
  }));

  const completeItemSet = canonicalRows.length === 65
    && new Set(canonicalRows.map(row => row.item_number)).size === 65
    && parsed.validation.missingItems.length === 0
    && parsed.validation.duplicateItems.length === 0
    && parsed.validation.invalidItems.length === 0;

  return {
    ...parsed,
    parser_version: `${PROTOCOL_IMPORT_VERSION}/${parsed.parser_version}`,
    rows: canonicalRows,
    previewRows: canonicalRows.slice(0, 8),
    detectedColumns: {
      item: columnLabel(parsed.detection.item, 'מספר פריט'),
      category: columnLabel(parsed.detection.category, 'קטגוריה'),
      response: columnLabel(parsed.detection.response, 'תשובה'),
      human_score: columnLabel(parsed.detection.human_score, 'ציון'),
      focus_code: columnLabel(parsed.detection.focus_code, 'מוקד'),
      pathology_flag: columnLabel(parsed.detection.pathology_flag, 'פתולוגיה'),
      reasoning: columnLabel(parsed.detection.reasoning, 'הערות'),
      sentence_stem: columnLabel(parsed.detection.sentence_stem, 'תחילית משפט'),
    },
    quality: {
      completeItemSet,
      canImport: canonicalRows.length > 0
        && parsed.validation.invalidItems.length === 0
        && parsed.validation.duplicateItems.length === 0,
      requiresReview: !completeItemSet || parsed.validation.skippedScoreRows.length > 0,
    },
  };
}

export function toProfessionalPreviewRows(result) {
  return result.rows.map((row, index) => ({
    raw_item_number: String(row.item_number),
    response_text: row.response_text,
    observation_note: row.observation_note,
    response_time_seconds: null,
    row_index: result.headerRowNumber + 1 + index,
  }));
}
