/**
 * Integration & quota failure normalization.
 *
 * Maps raw integration/AI errors into clear internal failure types and
 * user-safe Hebrew messages. NEVER exposes stack traces, tokens, API keys,
 * provider credentials, or raw technical details to the interface.
 *
 * This module performs NO AI or external calls. It only classifies errors
 * that were already thrown elsewhere.
 */

export const FAILURE_TYPES = {
  None: 'None',
  QuotaExceeded: 'QuotaExceeded',
  IntegrationUnavailable: 'IntegrationUnavailable',
  Timeout: 'Timeout',
  InvalidModelOutput: 'InvalidModelOutput',
  AuthenticationFailure: 'AuthenticationFailure',
  UnknownTechnicalFailure: 'UnknownTechnicalFailure',
};

const GENERIC_MESSAGE =
  'ניתוח המערכת אינו זמין כעת. כל העבודה שבוצעה נשמרה, וניתן להמשיך באופן ידני או לנסות שוב מאוחר יותר.';
const QUOTA_MESSAGE =
  'מכסת האינטגרציות אינה זמינה כעת. ניתן להמשיך את העבודה באופן ידני ללא שימוש ב־AI.';

/**
 * Classify a raw error/response into an internal FAILURE_TYPE.
 * Accepts an Error, a string, or an object with status/message fields.
 */
export function classifyIntegrationFailure(error) {
  if (!error) return FAILURE_TYPES.UnknownTechnicalFailure;

  const status = Number(error?.status ?? error?.statusCode ?? error?.response?.status);
  const raw = (
    error?.message ||
    error?.error ||
    error?.response?.data?.message ||
    (typeof error === 'string' ? error : '') ||
    ''
  ).toString().toLowerCase();

  // Quota / rate-limit
  if (status === 429 || /quota|rate.?limit|too many requests|monthly limit|exceeded/.test(raw)) {
    return FAILURE_TYPES.QuotaExceeded;
  }
  // Auth
  if (status === 401 || status === 403 || /unauthor|forbidden|invalid api key|expired token|authentication/.test(raw)) {
    return FAILURE_TYPES.AuthenticationFailure;
  }
  // Timeout
  if (status === 408 || status === 504 || /timeout|timed out|etimedout|deadline/.test(raw)) {
    return FAILURE_TYPES.Timeout;
  }
  // Invalid structured output
  if (/invalid (model )?output|could not parse|unexpected token|json|schema|malformed/.test(raw)) {
    return FAILURE_TYPES.InvalidModelOutput;
  }
  // Integration disabled / provider unavailable
  if (
    status === 502 || status === 503 ||
    /disabled|unavailable|not available|service unavailable|connection refused|enotfound|network/.test(raw)
  ) {
    return FAILURE_TYPES.IntegrationUnavailable;
  }
  // Generic 5xx
  if (status >= 500) return FAILURE_TYPES.IntegrationUnavailable;

  return FAILURE_TYPES.UnknownTechnicalFailure;
}

/**
 * Get the user-facing Hebrew message for a failure type.
 * Quota gets its own message; everything else uses the generic preserved-work message.
 */
export function getFailureMessage(failureType) {
  if (failureType === FAILURE_TYPES.QuotaExceeded) return QUOTA_MESSAGE;
  return GENERIC_MESSAGE;
}

/**
 * Build a short, sanitized failure summary safe to store and display.
 */
export function buildFailureSummary(failureType) {
  const labels = {
    [FAILURE_TYPES.QuotaExceeded]: 'מכסת אינטגרציות מוצתה',
    [FAILURE_TYPES.IntegrationUnavailable]: 'שירות האינטגרציה אינו זמין',
    [FAILURE_TYPES.Timeout]: 'תם הזמן הקצוב לבקשה',
    [FAILURE_TYPES.InvalidModelOutput]: 'המודל החזיר פלט שאינו תקין',
    [FAILURE_TYPES.AuthenticationFailure]: 'נכשלה ההזדהות מול האינטגרציה',
    [FAILURE_TYPES.UnknownTechnicalFailure]: 'כשל טכני כללי באינטגרציה',
  };
  return labels[failureType] || labels[FAILURE_TYPES.UnknownTechnicalFailure];
}

/**
 * Convenience: classify + message + summary in one call.
 */
export function normalizeIntegrationFailure(error) {
  const failure_type = classifyIntegrationFailure(error);
  return {
    failure_type,
    message: getFailureMessage(failure_type),
    failure_summary: buildFailureSummary(failure_type),
    is_quota: failure_type === FAILURE_TYPES.QuotaExceeded,
  };
}