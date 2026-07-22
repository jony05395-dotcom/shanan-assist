/**
 * Learning workflow helpers
 * Session setup, example selection, validation
 */
import { base44 } from '@/api/base44Client';

const TRAINING_CATEGORIES = [1, 2, 3, 4]; // Only quantitative categories for learning
const MAX_EXAMPLES_PER_SESSION = 20;

/**
 * Select approved examples for a learning session
 * Query: active + is_training_approved + training_source_type = Synthetic
 * Note: approved_for_ai is SEPARATE permission for professional AI engine
 */
export async function selectApprovedExamples(
  requestedCount,
  categoryFilter
) {
  try {
    // Build query for approved training examples
    const query = {
      active: true,
      is_training_approved: true,
      training_source_type: 'Synthetic',
      item_number: {
        // Only items 1-40 (quantitative scoring items)
        $gte: 1,
        $lte: 40,
      },
    };

    // Add category filter if not "all"
    if (categoryFilter && categoryFilter !== 'all') {
      const categoryNum = parseInt(categoryFilter);
      if (TRAINING_CATEGORIES.includes(categoryNum)) {
        // Join with TestItem to filter by category
        // For now, we'll fetch all and filter in code
      }
    }

    // Fetch examples and TestItem records in parallel
    const [examples, testItems] = await Promise.all([
      base44.entities.ScoringExample.filter(
        query,
        '-created_date',
        100
      ),
      base44.entities.TestItem.filter(
        { test_version: 'Course_65_Items_2026' },
        'item_number',
        65
      ),
    ]);

    // Build item_number → category_number map
    const itemCategoryMap = {};
    testItems.forEach((ti) => {
      itemCategoryMap[ti.item_number] = Number(ti.category_number);
    });

    // Filter by category if specified
    let filtered = examples;
    if (categoryFilter && categoryFilter !== 'all') {
      const categoryNum = parseInt(categoryFilter);
      if (TRAINING_CATEGORIES.includes(categoryNum)) {
        filtered = examples.filter(
          (ex) => itemCategoryMap[ex.item_number] === categoryNum
        );
      }
    }

    // Shuffle and select
    const shuffled = [...filtered].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, Math.min(requestedCount, MAX_EXAMPLES_PER_SESSION));

    return {
      examples: selected,
      actualCount: selected.length,
      requestedCount,
      availableTotal: filtered.length,
    };
  } catch (err) {
    console.error('Error selecting examples:', err);
    throw err;
  }
}

/**
 * Get test item and category info for an example
 */
export async function getItemInfo(itemNumber) {
  try {
    const items = await base44.entities.TestItem.filter({
      item_number: itemNumber,
      test_version: 'Course_65_Items_2026',
    });

    return items?.[0] || null;
  } catch (err) {
    console.error('Error fetching item info:', err);
    throw err;
  }
}

/**
 * Get scoring rule for a category
 */
export async function getScoringRule(categoryNumber) {
  try {
    const rules = await base44.entities.ScoringRule.filter({
      active: true,
      category_number: categoryNumber,
    });

    return rules?.[0] || null;
  } catch (err) {
    console.error('Error fetching scoring rule:', err);
    throw err;
  }
}

/**
 * Get item guidance
 */
export async function getItemGuide(itemNumber) {
  try {
    const guides = await base44.entities.ItemScoringGuide.filter({
      item_number: itemNumber,
      active: true,
    });

    return guides?.[0] || null;
  } catch (err) {
    console.error('Error fetching item guide:', err);
    throw err;
  }
}

/**
 * Validate user's score/focus combination against stored rules
 */
export async function validateUserScore(categoryNumber, score, focusCode) {
  // For now, basic validation:
  // - Categories 1-2 require P/O/S
  // - Categories 3-4 don't require P/O/S

  if (categoryNumber <= 2) {
    if (focusCode === 'NotApplicable') {
      return {
        valid: false,
        message: 'בקטגוריה זו נדרש קוד פוקוס (P, O או S)',
      };
    }
  }

  return { valid: true };
}

/**
 * Validate reasoning text length
 */
export function validateReasoning(text) {
  // Minimum 20 chars excluding spaces
  const cleanText = text.replace(/\s/g, '');
  if (cleanText.length < 20) {
    return {
      valid: false,
      message: 'הנימוק חייב להכיל לפחות 20 תווים (בלא רווחים)',
    };
  }

  return { valid: true };
}