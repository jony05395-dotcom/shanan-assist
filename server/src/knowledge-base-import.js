import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import XLSX from 'xlsx';

const DEFINITIONS = {
  ScoringRule: {
    file: 'ScoringRule_export.csv',
    required: ['rule_code', 'title', 'definition'],
    number: ['category_number', 'deterministic_priority'],
    boolean: ['active', 'deterministic_auto_apply'],
    fields: ['negative_criteria', 'positive_criteria', 'rule_type', 'rule_code', 'active', 'definition', 'exclusions', 'title', 'source_authority', 'source_reference', 'category_number', 'deterministic_auto_apply', 'deterministic_priority', 'deterministic_result_score', 'deterministic_result_focus_code', 'deterministic_explanation_template', 'deterministic_evidence_template'],
  },
  ItemScoringGuide: {
    file: 'ItemScoringGuide_export.csv',
    required: ['item_number'],
    number: ['item_number', 'category_number'],
    boolean: ['active'],
    fields: ['test_item_id', 'item_number', 'category_number', 'scoring_purpose', 'positive_guidance', 'negative_guidance', 'rejection_guidance', 'ambiguity_notes', 'special_notes', 'source_authority', 'active'],
  },
  ScoringExample: {
    file: 'ScoringExample_export.csv',
    required: ['item_number', 'example_response'],
    number: ['item_number'],
    boolean: ['approved_for_ai', 'is_training_approved', 'pathology_flag_approved', 'active'],
    fields: ['test_item_id', 'item_number', 'example_response', 'proposed_score', 'focus_code', 'explanation', 'authority_level', 'source_reference', 'approved_for_ai', 'is_training_approved', 'training_source_type', 'training_example_key', 'difficulty_level', 'evidence_text', 'teaching_point', 'ambiguity_note', 'forbidden_inference', 'test_version', 'pathology_flag_approved', 'active'],
  },
  SafetyRule: {
    file: 'SafetyRule_export.csv',
    required: ['rule_code', 'title'],
    number: [],
    boolean: ['active'],
    fields: ['rule_code', 'title', 'forbidden_behavior', 'required_behavior', 'example_forbidden_output', 'example_allowed_output', 'active'],
  },
};

function parseBoolean(value) {
  return ['true', '1', 'yes', 'כן'].includes(String(value).trim().toLowerCase());
}

export function sanitizeKnowledgeRow(entity, source, itemIds = new Map()) {
  const definition = DEFINITIONS[entity];
  if (!definition) throw new Error(`Unsupported knowledge entity: ${entity}`);
  const data = {};
  for (const field of definition.fields) {
    const raw = source[field];
    if (raw === undefined || raw === null || String(raw).trim() === '') continue;
    if (definition.boolean.includes(field)) data[field] = parseBoolean(raw);
    else if (definition.number.includes(field)) data[field] = Number(raw);
    else data[field] = String(raw).trim();
  }
  for (const field of definition.required) {
    if (data[field] === undefined || data[field] === null || data[field] === '') {
      throw new Error(`${entity} source ${source.id || '(unknown)'} is missing ${field}`);
    }
  }
  if ('item_number' in data) {
    if (!Number.isInteger(data.item_number) || data.item_number < 1 || data.item_number > 65) {
      throw new Error(`${entity} has invalid item_number ${data.item_number}`);
    }
    const localItemId = itemIds.get(data.item_number);
    if (!localItemId) throw new Error(`${entity} item ${data.item_number} has no local TestItem`);
    data.test_item_id = localItemId;
  }
  data.base44_source_id = String(source.id || '').trim();
  if (!data.base44_source_id) throw new Error(`${entity} row has no stable source id`);
  return data;
}

function readCsv(filePath) {
  const workbook = XLSX.readFile(filePath, { raw: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
}

export async function importKnowledgeBase(client, directory) {
  const available = new Set(await readdir(directory));
  for (const { file } of Object.values(DEFINITIONS)) {
    if (!available.has(file)) throw new Error(`Missing required export: ${file}`);
  }

  const itemResult = await client.query(
    `SELECT id, data->>'item_number' AS item_number FROM records
     WHERE entity='TestItem' AND data->>'test_version'='Course_65_Items_2026'`,
  );
  const itemIds = new Map(itemResult.rows.map(row => [Number(row.item_number), row.id]));
  if (itemIds.size !== 65) throw new Error(`Expected 65 local TestItems, found ${itemIds.size}`);

  const summary = {};
  await client.query('BEGIN');
  try {
    for (const [entity, definition] of Object.entries(DEFINITIONS)) {
      const sourceRows = readCsv(path.join(directory, definition.file));
      const seenSourceIds = new Set();
      summary[entity] = { inserted: 0, updated: 0, total: sourceRows.length };
      for (const source of sourceRows) {
        const data = sanitizeKnowledgeRow(entity, source, itemIds);
        if (seenSourceIds.has(data.base44_source_id)) throw new Error(`${entity} contains duplicate source id ${data.base44_source_id}`);
        seenSourceIds.add(data.base44_source_id);
        const existing = await client.query(
          `SELECT id FROM records WHERE entity=$1 AND data->>'base44_source_id'=$2 LIMIT 1`,
          [entity, data.base44_source_id],
        );
        if (existing.rows[0]) {
          await client.query(`UPDATE records SET data=$1::jsonb, updated_at=now() WHERE id=$2`, [JSON.stringify(data), existing.rows[0].id]);
          summary[entity].updated++;
        } else {
          await client.query(
            `INSERT INTO records(id,entity,data,created_by) VALUES($1,$2,$3::jsonb,NULL)`,
            [randomUUID(), entity, JSON.stringify(data)],
          );
          summary[entity].inserted++;
        }
      }
    }
    await client.query('COMMIT');
    return summary;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
