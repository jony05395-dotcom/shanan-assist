import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeKnowledgeRow } from '../src/knowledge-base-import.js';

const itemIds = new Map([[7, 'local-item-7']]);

test('knowledge rows discard Base44 metadata and remap item references', () => {
  const data = sanitizeKnowledgeRow('ScoringExample', {
    id: 'base44-example-id',
    item_number: '7',
    example_response: 'example',
    approved_for_ai: 'true',
    active: 'true',
    test_item_id: 'old-base44-item-id',
    created_by: 'private@example.com',
    created_by_id: 'private-user-id',
  }, itemIds);

  assert.deepEqual(data, {
    test_item_id: 'local-item-7',
    item_number: 7,
    example_response: 'example',
    approved_for_ai: true,
    active: true,
    base44_source_id: 'base44-example-id',
  });
  assert.equal('created_by' in data, false);
  assert.equal('created_by_id' in data, false);
});
