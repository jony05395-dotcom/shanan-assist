import { randomUUID } from 'node:crypto';
import XLSX from 'xlsx';

export const TEST_VERSION = 'Course_65_Items_2026';

const CATEGORY_NAMES = {
  1: 'מטרות ושאיפות',
  2: 'מקורות קושי',
  3: 'סגנון התמודדות',
  4: 'דימוי עצמי',
  5: 'דימוי הילד',
  6: 'דימוי ההורה',
};

export function extractTestItemsFromWorkbook(sourcePath) {
  const workbook = XLSX.readFile(sourcePath, { cellDates: true, raw: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  return matrix.slice(1).flatMap((row) => {
    const categoryNumber = Number(row[0]);
    const itemNumber = Number(row[1]);
    const sentenceStem = String(row[2] ?? '').trim();
    if (!Number.isInteger(categoryNumber) || !Number.isInteger(itemNumber) || !sentenceStem) return [];
    return [{ item_number: itemNumber, category_number: categoryNumber, sentence_stem: sentenceStem }];
  }).sort((a, b) => a.item_number - b.item_number);
}

export function validateTestItems(items) {
  if (!Array.isArray(items) || items.length !== 65) {
    throw new Error(`Expected exactly 65 test items, received ${items?.length ?? 0}`);
  }
  const numbers = new Set();
  for (const item of items) {
    if (!Number.isInteger(item.item_number) || item.item_number < 1 || item.item_number > 65) {
      throw new Error(`Invalid item number: ${item.item_number}`);
    }
    if (numbers.has(item.item_number)) throw new Error(`Duplicate item number: ${item.item_number}`);
    if (!Number.isInteger(item.category_number) || item.category_number < 1 || item.category_number > 6) {
      throw new Error(`Invalid category for item ${item.item_number}`);
    }
    if (!String(item.sentence_stem || '').trim()) {
      throw new Error(`Missing sentence stem for item ${item.item_number}`);
    }
    numbers.add(item.item_number);
  }
  return true;
}

export function canonicalTestItem(item) {
  return {
    test_version: TEST_VERSION,
    item_number: item.item_number,
    sentence_stem: String(item.sentence_stem).trim(),
    category_number: item.category_number,
    category_name: CATEGORY_NAMES[item.category_number],
    quantitative_item: item.category_number >= 1 && item.category_number <= 4,
    display_order: item.item_number,
  };
}

export async function upsertTestItems(client, items) {
  validateTestItems(items);
  let inserted = 0;
  let updated = 0;

  await client.query('BEGIN');
  try {
    for (const source of items) {
      const data = canonicalTestItem(source);
      const existing = await client.query(
        `SELECT id FROM records
         WHERE entity='TestItem'
           AND data->>'test_version'=$1
           AND data->>'item_number'=$2
         LIMIT 1`,
        [TEST_VERSION, String(data.item_number)],
      );
      if (existing.rows[0]) {
        await client.query(
          `UPDATE records SET data=data || $1::jsonb, updated_at=now() WHERE id=$2`,
          [JSON.stringify(data), existing.rows[0].id],
        );
        updated++;
      } else {
        await client.query(
          `INSERT INTO records(id,entity,data,created_by) VALUES($1,'TestItem',$2::jsonb,NULL)`,
          [randomUUID(), JSON.stringify(data)],
        );
        inserted++;
      }
    }
    await client.query('COMMIT');
    return { inserted, updated, total: items.length };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
