/**
 * AI Provider Abstraction Layer
 * 
 * Supports:
 * - Base44Integration (current)
 * - OpenAIAPI (prepared for future)
 * - Disabled (deterministic/cache only)
 * 
 * No API keys stored in client code or DB.
 * Server-side secrets only.
 */

export const PROVIDER_TYPES = {
  Base44Integration: 'Base44Integration',
  OpenAIAPI: 'OpenAIAPI',
  Disabled: 'Disabled',
};

/**
 * Score an item using the configured provider.
 * 
 * Input: {
 *   testVersion,
 *   itemNumber,
 *   sentenceStem,
 *   responseText,
 *   category,
 *   provider, // One of PROVIDER_TYPES
 *   promptVersion,
 *   lowConfidenceMode, // 'AISuggestion' or 'HumanDecision'
 * }
 * 
 * Returns: {
 *   proposed_score,
 *   focus_code,
 *   confidence,
 *   explanation,
 *   pathology_flag,
 *   provider_used,
 *   error_message (if failed),
 * }
 */
export async function scoreItemWithProvider(input) {
  const {
    testVersion,
    itemNumber,
    sentenceStem,
    responseText,
    category,
    provider,
    promptVersion,
    lowConfidenceMode,
  } = input;

  if (provider === PROVIDER_TYPES.Disabled) {
    // When disabled, no AI call is made
    return {
      provider_used: 'Disabled',
      error_message: 'AI provider is disabled. Manual scoring required.',
    };
  }

  if (provider === PROVIDER_TYPES.Base44Integration) {
    // Call Base44 InvokeLLM via integration
    return scoreItemBase44(
      testVersion,
      itemNumber,
      sentenceStem,
      responseText,
      category,
      promptVersion,
      lowConfidenceMode
    );
  }

  if (provider === PROVIDER_TYPES.OpenAIAPI) {
    // Prepared for future OpenAI support
    // Server-side configuration only (no keys in client code)
    return scoreItemOpenAI(
      testVersion,
      itemNumber,
      sentenceStem,
      responseText,
      category,
      promptVersion,
      lowConfidenceMode
    );
  }

  throw new Error(`Unknown AI provider: ${provider}`);
}

/**
 * Score via Base44 InvokeLLM integration
 * (Implementation placeholder — actual call would be in backend function)
 */
async function scoreItemBase44(
  testVersion,
  itemNumber,
  sentenceStem,
  responseText,
  category,
  promptVersion,
  lowConfidenceMode
) {
  // This would be called via a backend function or integration
  // For now, placeholder
  return {
    provider_used: 'Base44Integration',
    error_message: 'Base44Integration not yet implemented in v0.2F',
  };
}

/**
 * Score via OpenAI API
 * Prepared for future support — no keys in client code
 * Server-side configuration and authentication only
 */
async function scoreItemOpenAI(
  testVersion,
  itemNumber,
  sentenceStem,
  responseText,
  category,
  promptVersion,
  lowConfidenceMode
) {
  // Future implementation
  // Server-side only:
  // - API key from secrets
  // - Model identifier from config
  // - Prompt version from config
  // - Max tokens from config
  // - Timeout from config
  return {
    provider_used: 'OpenAIAPI',
    error_message: 'OpenAI provider not yet implemented in v0.2F',
  };
}

/**
 * Get provider configuration (server-side only)
 * Returns allowed fields for display/selection
 */
export function getProviderConfig() {
  return {
    current: 'Base44Integration', // or 'Disabled' for testing
    available: [
      {
        id: PROVIDER_TYPES.Base44Integration,
        label: 'Base44 Integration',
        enabled: true,
      },
      {
        id: PROVIDER_TYPES.OpenAIAPI,
        label: 'OpenAI API (future)',
        enabled: false,
      },
      {
        id: PROVIDER_TYPES.Disabled,
        label: 'Disabled (deterministic/cache only)',
        enabled: true,
      },
    ],
  };
}