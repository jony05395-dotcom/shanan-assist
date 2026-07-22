/**
 * Shanan Assist — External OpenAI Proxy Provider (AI-Cost-2A)
 *
 * DISABLED by default. This provider is prepared as a contract/interface only.
 *
 * When enabled (admin configures OPENAI_PROXY_URL), it would POST to a
 * future secure backend endpoint such as:
 *   POST /api/shanan/openai/batch-score
 *
 * The frontend NEVER contains an OpenAI API key. The API key must live only
 * inside the future backend/proxy service.
 *
 * If the external provider is selected but no endpoint is configured,
 * returns a clear Hebrew error message and does NOT attempt a network call.
 *
 * Diagnostic content may be sensitive. Do not send personally identifying
 * information to AI providers.
 */
import {
  SCHEMA_VERSION,
  ALLOWED_SCORES,
  emptyProviderResponse,
} from './providerSchema';
import {
  isExternalProxyConfigured,
  getProviderConfig,
  EXTERNAL_PROXY_NOT_CONFIGURED_MESSAGE,
} from './providerConfig';

export const PROVIDER_NAME = 'external_openai_proxy';

export default {
  name: PROVIDER_NAME,

  isAvailable() {
    const configured = isExternalProxyConfigured();
    return {
      available: configured,
      reason: configured ? null : EXTERNAL_PROXY_NOT_CONFIGURED_MESSAGE,
    };
  },

  /**
   * Execute a batch scoring request via the external OpenAI proxy.
   *
   * If no endpoint is configured, returns an error response without
   * attempting any network call.
   */
  async executeBatch(request) {
    const response = emptyProviderResponse(PROVIDER_NAME);

    const config = getProviderConfig();
    const proxyUrl = config.openai_proxy_url;

    if (!proxyUrl || !proxyUrl.startsWith('http')) {
      response.errors.push(EXTERNAL_PROXY_NOT_CONFIGURED_MESSAGE);
      return response;
    }

    response.provider_run_id = `external_${Date.now()}`;
    response.prompt_version = request.prompt_version;

    // ── AI-Cost-2B: actual fetch to the external proxy ─────────────────────────
    //
    // The external proxy (Vercel / Cloud Run / Render) holds OPENAI_API_KEY
    // as a server-side env var. The frontend NEVER contains or sends the key.
    // The proxy builds the OpenAI prompt, calls OpenAI, validates the response,
    // and returns the normalized provider response shape.
    //
    // Diagnostic content may be sensitive. Do not send personally identifying
    // information to AI providers. The request is sanitized by the router before
    // reaching this provider.

    const controller = new AbortController();
    const timeoutMs = 90000; // 90s frontend timeout for batch scoring
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task_type: request.task_type,
          assessment_id: request.assessment_id,
          scoring_run_id: request.scoring_run_id,
          prompt_version: request.prompt_version,
          rules_version: request.rules_version,
          schema_version: request.schema_version,
          items: request.items,
          knowledge_context: request.knowledge_context,
          output_schema_name: request.output_schema_name,
          output_schema_version: request.output_schema_version,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errBody = await res.json();
          if (Array.isArray(errBody.errors) && errBody.errors.length) {
            detail = errBody.errors.join('; ');
          } else if (errBody.error) {
            detail = errBody.error;
          }
        } catch { /* non-JSON error body */ }
        response.errors.push(`שגיאת פרוקסי OpenAI: ${detail}`);
        return response;
      }

      const data = await res.json();

      // Map proxy response to normalized provider response shape.
      // The router will validate every item again before writing AIScoring.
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

      return response;
    } catch (err) {
      clearTimeout(timeout);
      if (err.name === 'AbortError') {
        response.errors.push('פסק זמן (timeout) בקריאה לפרוקסי OpenAI');
      } else {
        response.errors.push(`שגיאת רשת בקריאה לפרוקסי OpenAI: ${err.message || 'שגיאה לא ידועה'}`);
      }
      return response;
    }
  },
};

// ─── Connection test (AI-Cost-2B) ─────────────────────────────────────────────

/**
 * testOpenAIProxyConnection
 *
 * Sends a tiny SYNTHETIC test request to the proxy — never real assessment data.
 * Returns diagnostics for the admin UI.
 */
export async function testOpenAIProxyConnection(proxyUrl) {
  if (!proxyUrl || !proxyUrl.startsWith('http')) {
    return { success: false, error: EXTERNAL_PROXY_NOT_CONFIGURED_MESSAGE };
  }

  const testRequest = {
    task_type: 'connection_test',
    prompt_version: 'connection-test',
    schema_version: SCHEMA_VERSION,
    items: [{
      item_number: 0,
      item_id: 'connection_test',
      stem: '__connection_test__',
      category: 1,
      response_text: '__connection_test__',
      allowed_scores: ALLOWED_SCORES,
      focus_code_allowed: true,
      scoring_guide_context: null,
    }],
    knowledge_context: { rules: [], safety: [] },
    output_schema_name: 'batch_item_scoring_v1',
    output_schema_version: SCHEMA_VERSION,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testRequest),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return { success: false, error: `שגיאת HTTP ${res.status} מהפרוקסי` };
    }

    const data = await res.json();

    const hasItems = Array.isArray(data.items) && data.items.length > 0;
    const hasModel = !!data.model_name;
    const usageReturned = !!(
      data.usage &&
      data.usage.input_tokens !== null &&
      data.usage.input_tokens !== undefined
    );
    const schemaValid = hasItems && !!data.items[0].proposed_score;

    return {
      success: schemaValid,
      provider_name: data.provider_name || 'external_openai_proxy',
      model_name: hasModel ? data.model_name : null,
      usage_returned: usageReturned,
      schema_valid: schemaValid,
      error: schemaValid ? null : 'תגובת הפרוקסי לא עברה אימות סכמה',
    };
  } catch (err) {
    clearTimeout(timeout);
    return {
      success: false,
      error: err.name === 'AbortError'
        ? 'פסק זמן (timeout) בבדיקת החיבור'
        : `שגיאת רשת: ${err.message || 'שגיאה לא ידועה'}`,
    };
  }
}