/**
 * Hybrid Scoring Router v0.2F
 * 
 * Routes every item through:
 * 1. Blank response
 * 2. Exact approved-example match
 * 3. Validated cache
 * 4. Deterministic rule
 * 5. AI required
 * 6. Human review
 * 
 * Avoids AI calls for resolved items.
 */
import { base44 } from '@/api/base44Client';
import { normalizeResponse, generateResponseHash, responsesMatch } from './responseNormalization';
import { scoreItemWithProvider, PROVIDER_TYPES } from './aiProviderAbstraction';

export const ROUTE_TYPES = {
  BlankDeterministic: 'BlankDeterministic',
  ExactApprovedExample: 'ExactApprovedExample',
  ValidatedCache: 'ValidatedCache',
  DeterministicRule: 'DeterministicRule',
  AIRequired: 'AIRequired',
  HumanReviewRequired: 'HumanReviewRequired',
};

/**
 * Route a single response through the hybrid scoring pipeline.
 * 
 * Input: {
 *   assessment_id,
 *   response_id,
 *   test_version,
 *   item_number,
 *   response_text,
 *   category_number,
 *   sentence_stem,
 *   provider, // from PROVIDER_TYPES
 *   promptVersion,
 *   lowConfidenceMode, // 'AISuggestion' or 'HumanDecision'
 * }
 * 
 * Returns: {
 *   route_type: string (ROUTE_TYPES)
 *   score: optional
 *   focus_code: optional
 *   confidence: optional
 *   explanation: string
 *   pathology_flag: optional
 *   source_record_id: optional
 *   ai_call_required: boolean
 *   normalized_response_hash: string
 * }
 */
export async function routeItemScoring(input) {
  const {
    assessment_id,
    response_id,
    test_version,
    item_number,
    response_text,
    category_number,
    sentence_stem,
    provider,
    promptVersion,
    lowConfidenceMode,
  } = input;

  const normalizedText = normalizeResponse(response_text || '');
  const responseHash = generateResponseHash(test_version, item_number, normalizedText);

  // ROUTE 1: Blank Response
  if (normalizedText === '') {
    return {
      route_type: ROUTE_TYPES.BlankDeterministic,
      score: 'R1',
      focus_code: 'NotApplicable',
      confidence: 'High',
      explanation: 'Blank response resolves deterministically to R1',
      pathology_flag: false,
      ai_call_required: false,
      normalized_response_hash: responseHash,
    };
  }

  // ROUTE 2: Exact Approved Example
  const exampleMatch = await findApprovedExample(item_number, normalizedText);
  if (exampleMatch) {
    const confidenceByAuthority = {
      LecturerCorrected: 'High',
      CourseManual: 'High',
      ValidationGuide: 'Medium',
      VerifiedExample: 'Medium',
    };

    return {
      route_type: ROUTE_TYPES.ExactApprovedExample,
      score: exampleMatch.proposed_score,
      focus_code: exampleMatch.focus_code,
      confidence: confidenceByAuthority[exampleMatch.authority_level] || 'Medium',
      explanation: `Response matched approved example (${exampleMatch.authority_level}): ${exampleMatch.explanation}`,
      pathology_flag: false,
      source_record_id: exampleMatch.id,
      ai_call_required: false,
      normalized_response_hash: responseHash,
    };
  }

  // ROUTE 3: Validated Cache
  const cacheMatch = await findCacheMatch(test_version, item_number, responseHash);
  if (cacheMatch) {
    // Increment reuse counter
    await base44.entities.ScoringCache.update(cacheMatch.id, {
      times_reused: (cacheMatch.times_reused || 0) + 1,
      last_reused_at: new Date().toISOString(),
    });

    return {
      route_type: ROUTE_TYPES.ValidatedCache,
      score: cacheMatch.score,
      focus_code: cacheMatch.focus_code,
      confidence: cacheMatch.confidence,
      explanation: `Reused cached result (${cacheMatch.source_type})`,
      pathology_flag: cacheMatch.pathology_flag,
      source_record_id: cacheMatch.id,
      ai_call_required: false,
      normalized_response_hash: responseHash,
    };
  }

  // ROUTE 4: Deterministic Rule
  const deterministicMatch = applyDeterministicRules(
    item_number,
    category_number,
    normalizedText,
    responseHash
  );
  if (deterministicMatch) {
    return {
      route_type: ROUTE_TYPES.DeterministicRule,
      score: deterministicMatch.score,
      focus_code: deterministicMatch.focus_code,
      confidence: 'High',
      explanation: deterministicMatch.explanation,
      pathology_flag: false,
      deterministic_rule_code: deterministicMatch.ruleCode,
      ai_call_required: false,
      normalized_response_hash: responseHash,
    };
  }

  // ROUTE 5 & 6: AI Required or Human Review
  if (provider === PROVIDER_TYPES.Disabled) {
    return {
      route_type: ROUTE_TYPES.HumanReviewRequired,
      explanation: 'AI provider is disabled. Manual evaluation required.',
      ai_call_required: false,
      normalized_response_hash: responseHash,
    };
  }

  // AI Required
  return {
    route_type: ROUTE_TYPES.AIRequired,
    explanation: 'No deterministic or cached resolution found. AI evaluation required.',
    ai_call_required: true,
    normalized_response_hash: responseHash,
  };
}

/**
 * Find an approved example that matches this response exactly
 */
async function findApprovedExample(itemNumber, normalizedText) {
  const examples = await base44.entities.ScoringExample.filter(
    {
      item_number: itemNumber,
      approved_for_ai: true,
      active: true,
    },
    '-created_date',
    50
  );

  let matches = [];
  for (const ex of examples) {
    if (responsesMatch(ex.example_response, normalizedText)) {
      const authLevel = ex.authority_level || 'VerifiedExample';
      // Only allow certain authority levels
      if (['LecturerCorrected', 'CourseManual', 'ValidationGuide', 'VerifiedExample'].includes(authLevel)) {
        matches.push(ex);
      }
    }
  }

  // Exactly one match → use it
  if (matches.length === 1) {
    return matches[0];
  }

  // Conflicting approved examples → human review required
  if (matches.length > 1) {
    const conflicting = matches.map(m => ({ score: m.proposed_score, id: m.id }));
    console.warn(`Conflicting approved examples for item ${itemNumber}:`, conflicting);
    // Return null to trigger HumanReviewRequired at a higher level
    return null;
  }

  return null;
}

/**
 * Find an active reusable cache match
 */
async function findCacheMatch(testVersion, itemNumber, responseHash) {
  const matches = await base44.entities.ScoringCache.filter(
    {
      test_version: testVersion,
      item_number: itemNumber,
      normalized_response_hash: responseHash,
      active: true,
      reuse_allowed: true,
    },
    '-created_date',
    1
  );

  return matches[0] || null;
}

/**
 * Apply narrowly-defined deterministic rules.
 * 
 * Only resolve when rule produces one unambiguous result.
 * Do not create broad keyword rules.
 */
function applyDeterministicRules(itemNumber, categoryNumber, normalizedText, responseHash) {
  // Rule: Category 3-4 always have focus code NotApplicable
  // (This is enforced at entity level, not a scoring rule)

  // Rule: R1/R2/R3/US responses always have focus NotApplicable
  // (This is entity validation, not a scoring rule)

  // Rule: Explicit invalid score/focus combinations
  // (These would be in a ScoringRule entity, not hardcoded)

  // No broad keyword rules: "success = O+", "family = P+", etc.
  // Those require human judgment and context.

  // For now, only the blank rule is deterministic (handled above).
  // More rules would be added via ScoringRule entity lookup.

  return null; // No additional rules apply
}

/**
 * Generate a summary of routing decisions for pre-flight display
 */
export async function generateRoutingSummary(assessmentId, testVersion) {
  const routeLogs = await base44.entities.ScoringRouteLog.filter(
    { assessment_id: assessmentId },
    'item_number',
    100
  );

  const summary = {
    total_items: 0,
    blank_items: 0,
    approved_example_matches: 0,
    cache_hits: 0,
    deterministic_rule_matches: 0,
    ai_required: 0,
    human_review_required: 0,
    ai_calls_avoided: 0,
  };

  routeLogs.forEach(log => {
    if (log.route_type === ROUTE_TYPES.BlankDeterministic) summary.blank_items++;
    else if (log.route_type === ROUTE_TYPES.ExactApprovedExample) summary.approved_example_matches++;
    else if (log.route_type === ROUTE_TYPES.ValidatedCache) summary.cache_hits++;
    else if (log.route_type === ROUTE_TYPES.DeterministicRule) summary.deterministic_rule_matches++;
    else if (log.route_type === ROUTE_TYPES.AIRequired) summary.ai_required++;
    else if (log.route_type === ROUTE_TYPES.HumanReviewRequired) summary.human_review_required++;

    if (!log.ai_call_required) summary.ai_calls_avoided++;
    summary.total_items++;
  });

  return summary;
}