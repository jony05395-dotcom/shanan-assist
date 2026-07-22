/**
 * Shanan Assist — Base44 OpenAI Backend Provider (AI-Cost-2B-Builder)
 *
 * Calls the Base44 backend function `openaiBatchScore` which holds the
 * OPENAI_API_KEY server-side in Base44 Secrets. The frontend NEVER contains
 * or sends the API key.
 *
 * When this provider is active:
 *   - calls the Base44 backend function (not InvokeLLM, not OpenAI directly)
 *   - the backend function calls OpenAI server-side
 *   - the backend function validates the response before returning
 *   - the router validates again before writing AIScoring records
 *
 * Diagnostic content may be sensitive. Send only the minimum necessary scoring
 * context. The request is sanitized by the router before reaching this provider.
 */
import { base44 } from '@/api/base44Client';
import {
  SCHEMA_VERSION,
  ALLOWED_SCORES,
  emptyProviderResponse,
} from './providerSchema';

export const PROVIDER_NAME = 'base44_openai_backend';

export default {
  name: PROVIDER_NAME,

  isAvailable() {
    // The backend function exists and the secret is configured server-side.
    // If the secret is missing, the function returns a clear error.
    return { available: true, reason: null };
  },

  /**
   * Execute a batch scoring request via the Base44 backend function.
   * The function calls OpenAI server-side and returns the normalized response.
   */
  async executeBatch(request) {
    const response = emptyProviderResponse(PROVIDER_NAME);
    response.provider_run_id = `backend_${Date.now()}`;
    response.prompt_version = request.prompt_version;

    try {
      const result = await base44.functions.invoke('openaiBatchScore', request);
      const data = result.data;

      response.provider_run_id = data.provider_run_id || response.provider_run_id;
      response.model_name = data.model_name || null;
      response.prompt_version = data.prompt_version || request.prompt_version;
      response.schema_version = data.schema_version || SCHEMA_VERSION;
      response.usage = data.usage || {
        input_tokens: null,
        output_tokens: null,
        total_tokens: null,
        estimated_cost: null,
        currency: null,
      };
      response.items = Array.isArray(data.items) ? data.items : [];
      response.raw_response_stored = data.raw_response_stored || false;
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        response.errors.push(...data.errors);
      }
    } catch (err) {
      response.errors.push(
        'החיבור ל-OpenAI דרך פונקציית השרת נכשל. הפריטים שלא נפתרו סומנו ככשל טכני וניתן להשלים אותם ידנית או להריץ שוב לאחר תיקון ההגדרה.'
      );
      if (err.message) response.errors.push(err.message);
    }

    return response;
  },
};

// ─── Connection test (AI-Cost-2B-Builder) ─────────────────────────────────────

/**
 * testBase44BackendConnection
 *
 * Sends a tiny SYNTHETIC test request to the backend function — never real
 * assessment data. Returns diagnostics for the admin UI.
 */
export async function testBase44BackendConnection() {
  const testRequest = {
    task_type: 'connection_test',
    prompt_version: 'connection-test',
    schema_version: SCHEMA_VERSION,
    items: [{
      item_number: 0,
      item_id: 'connection_test',
      stem: '__connection_test__',
      category: 1,
      response_text: '**connection_test**',
      allowed_scores: ALLOWED_SCORES,
      focus_code_allowed: true,
      scoring_guide_context: null,
    }],
    knowledge_context: { rules: [], safety: [] },
    output_schema_name: 'batch_item_scoring_v1',
    output_schema_version: SCHEMA_VERSION,
  };

  try {
    const result = await base44.functions.invoke('openaiBatchScore', testRequest);
    const data = result.data;

    const hasItems = Array.isArray(data.items) && data.items.length > 0;
    const hasModel = !!data.model_name;
    const usageReturned = !!(
      data.usage &&
      data.usage.input_tokens !== null &&
      data.usage.input_tokens !== undefined
    );
    const schemaValid = hasItems && !!data.items[0].proposed_score;
    const hasErrors = Array.isArray(data.errors) && data.errors.length > 0;

    return {
      success: schemaValid && !hasErrors,
      provider_name: data.provider_name || PROVIDER_NAME,
      model_name: hasModel ? data.model_name : null,
      usage_returned: usageReturned,
      schema_valid: schemaValid,
      error: schemaValid && !hasErrors
        ? null
        : (data.errors?.[0] || 'תגובת השרת לא עברה אימות סכמה'),
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'שגיאה לא ידועה בקריאת פונקציית השרת',
    };
  }
}