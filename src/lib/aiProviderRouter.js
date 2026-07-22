/**
 * Shanan Assist — AI Provider Router (AI-Cost-2A)
 *
 * Central routing layer for all AI batch item-scoring calls.
 *
 * All item-level AI batch scoring calls go through executeStructuredBatch(),
 * which:
 *   1. Reads the active provider from providerConfig
 *   2. Sanitizes the request (strips PII)
 *   3. Dispatches to the selected provider
 *   4. Validates the response against the shared JSON schema
 *   5. Returns the normalized, validated response
 *
 * Scoring components never call InvokeLLM directly — they call this router.
 */
import { getActiveProvider, getProviderAvailability, PROVIDERS } from './providers/providerConfig';
import { sanitizeBatchRequest } from './providers/sanitization';
import {
  validateProviderResponse,
  SCHEMA_VERSION,
  normalizeText,
} from './providers/providerSchema';

import Base44InvokeLLMProvider from './providers/Base44InvokeLLMProvider';
import MockAIProvider from './providers/MockAIProvider';
import Base44OpenAIBackendProvider from './providers/Base44OpenAIBackendProvider';
import ExternalOpenAIProxyProvider from './providers/ExternalOpenAIProxyProvider';

const PROVIDER_MAP = {
  [PROVIDERS.BASE44]: Base44InvokeLLMProvider,
  [PROVIDERS.MOCK]: MockAIProvider,
  [PROVIDERS.BASE44_OPENAI_BACKEND]: Base44OpenAIBackendProvider,
  [PROVIDERS.EXTERNAL_OPENAI_PROXY]: ExternalOpenAIProxyProvider,
};

/**
 * Get info about the currently active provider.
 */
export function getActiveProviderInfo() {
  const name = getActiveProvider();
  const provider = PROVIDER_MAP[name] || Base44InvokeLLMProvider;
  const availability = provider.isAvailable();
  return { name, available: availability.available, reason: availability.reason };
}

/**
 * Execute a structured batch scoring request through the active provider.
 *
 * request shape:
 * {
 *   task_type: 'item_scoring_batch',
 *   assessment_id,
 *   scoring_run_id,
 *   prompt_version,
 *   rules_version,
 *   schema_version,
 *   items: [{ item_number, item_id, stem, category, response_text, ... }],
 *   knowledge_context: { rules, safety },
 *   output_schema_name,
 *   output_schema_version,
 * }
 *
 * Returns normalized response:
 * {
 *   provider_name,
 *   provider_run_id,
 *   model_name,
 *   prompt_version,
 *   schema_version,
 *   usage: { input_tokens, output_tokens, total_tokens, estimated_cost, currency },
 *   items: [validated items],
 *   invalidItems: [{ item_number, error }],
 *   raw_response_stored,
 *   errors,
 *   schema_validation_error_count,
 * }
 */
export async function executeStructuredBatch(request) {
  const providerName = getActiveProvider();
  const provider = PROVIDER_MAP[providerName] || Base44InvokeLLMProvider;

  // Check provider availability before any call
  const availability = provider.isAvailable();
  if (!availability.available) {
    return {
      provider_name: providerName,
      provider_run_id: null,
      model_name: null,
      prompt_version: request.prompt_version,
      schema_version: SCHEMA_VERSION,
      usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
      items: [],
      invalidItems: [],
      raw_response_stored: false,
      errors: [availability.reason || 'ספק AI אינו זמין'],
      schema_validation_error_count: 0,
    };
  }

  // Sanitize request — strip PII before sending to any provider
  const sanitized = sanitizeBatchRequest(request);

  // Build validation context from the sanitized request items
  const itemsByNumber = {};
  (sanitized.items || []).forEach(item => {
    itemsByNumber[item.item_number] = {
      category: item.category,
      normalizedText: normalizeText(item.response_text),
    };
  });

  // Execute provider
  let rawResponse;
  try {
    rawResponse = await provider.executeBatch(sanitized);
  } catch (err) {
    return {
      provider_name: providerName,
      provider_run_id: null,
      model_name: null,
      prompt_version: request.prompt_version,
      schema_version: SCHEMA_VERSION,
      usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
      items: [],
      invalidItems: [],
      raw_response_stored: false,
      errors: [err.message || 'שגיאה לא ידועה בקריאת ספק AI'],
      schema_validation_error_count: 0,
    };
  }

  // Validate response against shared JSON schema
  const validation = validateProviderResponse(rawResponse, { itemsByNumber });

  return {
    provider_name: rawResponse.provider_name || providerName,
    provider_run_id: rawResponse.provider_run_id || null,
    model_name: rawResponse.model_name || null,
    prompt_version: rawResponse.prompt_version || request.prompt_version,
    schema_version: SCHEMA_VERSION,
    usage: rawResponse.usage || {
      input_tokens: null, output_tokens: null, total_tokens: null,
      estimated_cost: null, currency: null,
    },
    items: validation.items,
    invalidItems: validation.invalidItems,
    raw_response_stored: rawResponse.raw_response_stored || false,
    errors: [...(rawResponse.errors || []), ...validation.errors],
    schema_validation_error_count: validation.schema_validation_error_count,
  };
}

// Re-exports for convenience
export { PROVIDERS } from './providers/providerConfig';
export { SCHEMA_VERSION } from './providers/providerSchema';