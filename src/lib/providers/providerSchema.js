/**
 * Shanan Assist — Provider Response Schema (AI-Cost-2A)
 *
 * Shared JSON schema definition and validation for batch item-scoring
 * provider responses. All providers (Base44, Mock, External OpenAI Proxy)
 * must return the same normalized response shape, validated here before
 * any AIScoring records are written.
 *
 * Diagnostic content may be sensitive. Do not send personally identifying
 * information to AI providers.
 */

export const SCHEMA_VERSION = '0.1-provider';
export const OUTPUT_SCHEMA_NAME = 'batch_item_scoring_v1';

export const ALLOWED_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
export const ALLOWED_FOCUS_CODES = ['P', 'O', 'S', 'NotApplicable'];
export const ALLOWED_CONFIDENCE = ['High', 'Medium', 'Low'];

// ─── Text normalization (shared) ────────────────────────────────────────────

export function normalizeText(text) {
  if (!text) return '';
  return String(text)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[""]/g, '"')
    .replace(/['`´]/g, "'")
    .replace(/[.!?—,:;]+$/, '')
    .trim();
}

// ─── Normalized response shape ───────────────────────────────────────────────
//
// {
//   provider_name:       string,
//   provider_run_id:     string | null,
//   model_name:           string | null,
//   prompt_version:      string | null,
//   schema_version:      string,
//   usage: {
//     input_tokens:    number | null,
//     output_tokens:   number | null,
//     total_tokens:    number | null,
//     estimated_cost:  number | null,
//     currency:        string | null,
//   },
//   items: [
//     {
//       item_number:         number,
//       proposed_score:      string (one of ALLOWED_SCORES),
//       proposed_focus_code: string (one of ALLOWED_FOCUS_CODES),
//       confidence:           string (one of ALLOWED_CONFIDENCE),
//       requires_human_review: boolean,
//       explanation:         string,
//       evidence_text:        string | null,
//       safety_flags:         array,
//       uncertainty_reason:  string | null,
//       // Provider-specific extras (optional, pass-through):
//       pathology_flag:        boolean,
//       alternative_score:     string | null,
//       alternative_explanation: string | null,
//       knowledge_rule_codes:  array,
//       knowledge_example_ids: array,
//     }
//   ],
//   raw_response_stored: boolean,
//   errors: array,
// }

// ─── Item validation ─────────────────────────────────────────────────────────

/**
 * Validate a single provider response item against the schema and
 * business-logic invariants.
 *
 * context: { category, normalizedText }
 *
 * Returns the validated/normalized item, or throws with a clear error.
 */
export function validateResponseItem(item, context) {
  if (!item || typeof item !== 'object') {
    throw new Error('פריט תגובה חסר או לא תקין');
  }

  const itemNum = item.item_number;
  const cat = Number(context?.category);
  const normalizedText = context?.normalizedText ?? '';
  const isBlank = normalizedText === '';

  // Required: item_number
  if (itemNum === undefined || itemNum === null) {
    throw new Error('חסר item_number');
  }

  // Required: proposed_score
  if (!ALLOWED_SCORES.includes(item.proposed_score)) {
    throw new Error(`proposed_score לא תקין: ${item.proposed_score} (פריט ${itemNum})`);
  }

  // Required: proposed_focus_code
  const focusCode = item.proposed_focus_code || item.focus_code;
  if (!ALLOWED_FOCUS_CODES.includes(focusCode)) {
    throw new Error(`focus_code לא תקין: ${focusCode} (פריט ${itemNum})`);
  }

  // Required: confidence
  if (!ALLOWED_CONFIDENCE.includes(item.confidence)) {
    throw new Error(`confidence לא תקין: ${item.confidence} (פריט ${itemNum})`);
  }

  // Required: requires_human_review
  let requiresHumanReview = item.requires_human_review;
  if (typeof requiresHumanReview !== 'boolean') {
    requiresHumanReview = !!requiresHumanReview;
  }

  // Required: explanation
  if (typeof item.explanation !== 'string') {
    throw new Error(`explanation חסר או לא מחרוזת (פריט ${itemNum})`);
  }

  // evidence_text: string or null
  let evidenceText = item.evidence_text ?? item.evidence_quote ?? null;
  if (evidenceText !== null && typeof evidenceText !== 'string') {
    evidenceText = String(evidenceText);
  }

  // safety_flags: array
  let safetyFlags = item.safety_flags;
  if (!Array.isArray(safetyFlags)) safetyFlags = [];

  // uncertainty_reason: string or null
  let uncertaintyReason = item.uncertainty_reason ?? null;
  if (uncertaintyReason !== null && typeof uncertaintyReason !== 'string') {
    uncertaintyReason = String(uncertaintyReason);
  }

  // ── Business-logic invariants ─────────────────────────────────────────────

  // blank must be R1 (but blank won't reach AI — defensive check)
  if (isBlank && item.proposed_score !== 'R1') {
    throw new Error(`BLANK_GOT_NONR1: פריט ${itemNum}`);
  }
  if (!isBlank && item.proposed_score === 'R1') {
    throw new Error(`NONBLANK_GOT_R1: פריט ${itemNum}`);
  }

  // R1/R2/R3/US must have NotApplicable focus
  if (['R1', 'R2', 'R3', 'US'].includes(item.proposed_score) && focusCode !== 'NotApplicable') {
    throw new Error(`REJECTION_WITH_FOCUS: ${item.proposed_score} focus=${focusCode} פריט ${itemNum}`);
  }

  // Cat 3-4 → NotApplicable (auto-correct)
  let resolvedFocus = focusCode;
  if ((cat === 3 || cat === 4) && resolvedFocus !== 'NotApplicable') {
    resolvedFocus = 'NotApplicable';
  }

  // Cat 1-2 Plus/Minus must have P/O/S
  if ((cat === 1 || cat === 2) && ['Plus', 'Minus'].includes(item.proposed_score) && resolvedFocus === 'NotApplicable') {
    throw new Error(`CAT${cat}_PLUS_MINUS_NEEDS_FOCUS: פריט ${itemNum}`);
  }

  // US must be Low + review
  let resolvedConfidence = item.confidence;
  if (item.proposed_score === 'US') {
    requiresHumanReview = true;
    if (resolvedConfidence === 'High') resolvedConfidence = 'Low';
  }

  // pathology_flag
  let pathologyFlag = item.pathology_flag;
  if (typeof pathologyFlag !== 'boolean') pathologyFlag = !!pathologyFlag;

  return {
    item_number: itemNum,
    proposed_score: item.proposed_score,
    proposed_focus_code: resolvedFocus,
    confidence: resolvedConfidence,
    requires_human_review: requiresHumanReview,
    explanation: item.explanation,
    evidence_text: evidenceText,
    safety_flags: safetyFlags,
    uncertainty_reason: uncertaintyReason,
    pathology_flag: pathologyFlag,
    alternative_score: item.alternative_score || null,
    alternative_explanation: item.alternative_explanation || null,
    knowledge_rule_codes: Array.isArray(item.knowledge_rule_codes) ? item.knowledge_rule_codes : [],
    knowledge_example_ids: Array.isArray(item.knowledge_example_ids) ? item.knowledge_example_ids : [],
    _invalid: false,
  };
}

// ─── Full response validation ────────────────────────────────────────────────

/**
 * Validate a complete provider response against the schema.
 *
 * requestContext: { itemsByNumber: { [item_number]: { category, normalizedText } } }
 *
 * Returns:
 * {
 *   valid: boolean,
 *   items: [validatedItems],     // valid items only
 *   invalidItems: [{ item_number, error }],  // failed validation
 *   errors: [...],
 *   schema_validation_error_count: number,
 * }
 */
export function validateProviderResponse(response, requestContext) {
  const errors = [];
  const validItems = [];
  const invalidItems = [];

  const rawItems = response?.items || [];
  const itemsByNumber = requestContext?.itemsByNumber || {};

  for (const rawItem of rawItems) {
    const itemNum = rawItem?.item_number;
    const ctx = itemsByNumber[itemNum] || {};

    try {
      const validated = validateResponseItem(rawItem, ctx);
      validItems.push(validated);
    } catch (err) {
      invalidItems.push({ item_number: itemNum, error: err.message });
      errors.push(err.message);
    }
  }

  // Check for items in the request that have no response from provider
  const responseItemNums = new Set(rawItems.map(i => i.item_number));
  for (const reqItemNum of Object.keys(itemsByNumber)) {
    const num = Number(reqItemNum);
    if (!responseItemNums.has(num)) {
      invalidItems.push({ item_number: num, error: 'הספק לא החזיר הצעה לפריט זה' });
      errors.push(`פריט ${num}: הספק לא החזיר הצעה`);
    }
  }

  return {
    valid: invalidItems.length === 0 && errors.length === 0,
    items: validItems,
    invalidItems,
    errors,
    schema_validation_error_count: invalidItems.length,
  };
}

// ─── Empty response helper ───────────────────────────────────────────────────

export function emptyProviderResponse(providerName) {
  return {
    provider_name: providerName,
    provider_run_id: null,
    model_name: null,
    prompt_version: null,
    schema_version: SCHEMA_VERSION,
    usage: {
      input_tokens: null,
      output_tokens: null,
      total_tokens: null,
      estimated_cost: null,
      currency: null,
    },
    items: [],
    raw_response_stored: false,
    errors: [],
  };
}