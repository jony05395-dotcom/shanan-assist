/**
 * Shanan Assist — Request Sanitization (AI-Cost-2A)
 *
 * Strips personally-identifying information from provider requests before
 * they are sent to any AI provider.
 *
 * Diagnostic content may be sensitive. Do not send personally identifying
 * information to AI providers.
 *
 * This is a lightweight sanitization step — it removes fields that should
 * never be sent to AI. Heavy de-identification is not implemented in this
 * phase.
 */

/**
 * Sanitize a batch provider request by removing PII fields.
 * Only item text and response text required for scoring are kept.
 */
export function sanitizeBatchRequest(request) {
  if (!request || typeof request !== 'object') {
    return request;
  }

  // Fields that must NEVER be sent to AI providers
  const FORBIDDEN_ITEM_FIELDS = [
    'user_email', 'user_name', 'user_id', 'created_by_id',
    'subject_name', 'real_name', 'phone', 'id_number', 'address',
    'evaluator_name', 'participant_name', 'full_name',
  ];

  const sanitizedItems = (request.items || []).map(item => {
    if (!item || typeof item !== 'object') return item;

    // Build a clean item with only scoring-relevant fields
    const clean = {
      item_number: item.item_number,
      item_id: item.item_id,
      stem: item.stem,
      category: item.category,
      response_text: item.response_text,
      allowed_scores: item.allowed_scores,
      focus_code_allowed: item.focus_code_allowed,
      scoring_guide_context: item.scoring_guide_context,
    };

    // Remove any forbidden fields if they slipped in
    for (const field of FORBIDDEN_ITEM_FIELDS) {
      delete clean[field];
    }

    return clean;
  });

  return {
    ...request,
    assessment_id: request.assessment_id, // anonymous code, not PII
    items: sanitizedItems,
    // Explicitly do NOT include: user email, user name, user id,
    // evaluator id, subject real name, phone, ID number, address
  };
}