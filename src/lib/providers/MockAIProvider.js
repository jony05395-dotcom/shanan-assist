/**
 * Shanan Assist — MockAI Provider (AI-Cost-2A)
 *
 * Deterministic mock proposals through the provider abstraction.
 * Never makes any real AI or integration call.
 *
 * ⚠️  MockAI output is clearly labeled as test-only:
 *   - model_name='MockAI'
 *   - prompt_version='mock-test'
 *   - Excluded from official pilot baselines by pilotComparisonEngine
 *   - Only available when assessment is Learning/test-mode/admin
 */
import { generateMockProposal, MOCK_MODEL_NAME, MOCK_PROMPT_VERSION } from './mockGenerator';
import { SCHEMA_VERSION, emptyProviderResponse } from './providerSchema';

export const PROVIDER_NAME = 'mock';

export default {
  name: PROVIDER_NAME,

  isAvailable() {
    return { available: true, reason: null };
  },

  /**
   * Execute a batch scoring request with deterministic mock proposals.
   * Returns the normalized provider response shape.
   */
  async executeBatch(request) {
    const response = emptyProviderResponse(PROVIDER_NAME);
    response.model_name = MOCK_MODEL_NAME;
    response.prompt_version = MOCK_PROMPT_VERSION;
    response.provider_run_id = `mock_${Date.now()}`;

    response.items = (request.items || []).map(reqItem => {
      const mock = generateMockProposal({
        testItem: {
          item_number: reqItem.item_number,
          category_number: reqItem.category,
        },
        response: { response_text: reqItem.response_text },
      });

      return {
        item_number: mock.item_number,
        proposed_score: mock.proposed_score,
        proposed_focus_code: mock.focus_code,
        confidence: mock.confidence,
        requires_human_review: mock.requires_human_review,
        explanation: mock.explanation,
        evidence_text: mock.evidence_quote,
        safety_flags: [],
        uncertainty_reason: mock.alternative_explanation ?? null,
        pathology_flag: mock.pathology_flag ?? false,
        alternative_score: mock.alternative_score ?? null,
        alternative_explanation: mock.alternative_explanation ?? null,
        knowledge_rule_codes: [],
        knowledge_example_ids: [],
      };
    });

    // Mock provider does not consume tokens
    response.usage = {
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      estimated_cost: 0,
      currency: null,
    };
    response.raw_response_stored = false;

    return response;
  },
};