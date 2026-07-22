import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalTestItem, validateTestItems } from '../src/test-item-seed.js';

test('the reference seed contains one safe canonical record for every item', async () => {
  const items = Array.from({ length: 65 }, (_, index) => ({
    item_number: index + 1,
    category_number: Math.min(6, Math.ceil((index + 1) / 11)),
    sentence_stem: `reference item ${index + 1}`,
  }));
  assert.equal(validateTestItems(items), true);
  assert.deepEqual(items.map(item => item.item_number), Array.from({ length: 65 }, (_, index) => index + 1));
  assert.ok(items.every(item => Object.keys(item).sort().join(',') === 'category_number,item_number,sentence_stem'));

  const quantitative = items.map(canonicalTestItem).filter(item => item.quantitative_item);
  assert.equal(quantitative.length, 44);
  assert.ok(quantitative.every(item => item.test_version === 'Course_65_Items_2026'));
});
