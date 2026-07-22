/**
 * Shanan Assist — Mock Proposal Generator (AI-Cost-2A)
 *
 * Deterministic mock proposal generation logic, shared between
 * MockAIProvider and mockScoringEngine.
 * Extracted to avoid circular dependencies.
 *
 * Never makes any real AI or integration call.
 */

export const MOCK_PROMPT_VERSION = 'mock-test';
export const MOCK_MODEL_NAME = 'MockAI';
export const MOCK_LABEL_HE = 'פלט בדיקה בלבד — לא הופק על ידי AI אמיתי';
export const MOCK_WARNING_HE = 'הצעות אלו נוצרו במצב בדיקה ואינן מיועדות לנתוני פיילוט רשמיים.';

/**
 * Generate a deterministic mock proposal for a single item.
 * Uses item_number % to produce varied but stable output.
 * Never calls any real AI or integration.
 */
export function generateMockProposal({ testItem, response }) {
  const itemNum = testItem.item_number;
  const normalizedText = String(response?.response_text || '').trim();
  const isBlank = normalizedText === '';
  const cat = Number(testItem.category_number);

  if (isBlank) {
    return {
      item_number: itemNum,
      proposed_score: 'R1',
      focus_code: 'NotApplicable',
      pathology_flag: false,
      confidence: 'High',
      explanation: '[MockAI] תשובה ריקה — R1 דטרמיניסטי.',
      evidence_quote: '',
      alternative_score: null,
      alternative_explanation: null,
      requires_human_review: false,
      knowledge_rule_codes: [],
      knowledge_example_ids: [],
      isMock: true,
    };
  }

  const scoreIdx = itemNum % 3;
  const scoreMap = { 0: 'Plus', 1: 'Minus', 2: 'US' };
  const proposed_score = scoreMap[scoreIdx];

  let focus_code = 'NotApplicable';
  if ((cat === 1 || cat === 2) && (proposed_score === 'Plus' || proposed_score === 'Minus')) {
    const focusOptions = ['P', 'O', 'S'];
    focus_code = focusOptions[itemNum % 3];
  }

  const confidence = proposed_score === 'US' ? 'Low' : (itemNum % 2 === 0 ? 'Medium' : 'High');
  const requires_human_review = proposed_score === 'US' || confidence === 'Low';

  return {
    item_number: itemNum,
    proposed_score,
    focus_code,
    pathology_flag: false,
    confidence,
    explanation: `[MockAI] הצעת בדיקה לפריט ${itemNum}. תשובה: "${normalizedText.slice(0, 40)}${normalizedText.length > 40 ? '...' : ''}". לא הופק על ידי AI אמיתי.`,
    evidence_quote: normalizedText.slice(0, 60),
    alternative_score: proposed_score === 'Minus' ? 'US' : null,
    alternative_explanation: proposed_score === 'Minus' ? '[MockAI] חלופה לבדיקה' : null,
    requires_human_review,
    knowledge_rule_codes: [],
    knowledge_example_ids: [],
    isMock: true,
  };
}