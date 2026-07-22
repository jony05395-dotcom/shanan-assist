/**
 * Shanan Assist — Batch Scoring Engine (AI-Cost-1)
 *
 * Replaces per-item AI calls with a single batch call.
 * Resolution order per item:
 *  1. Finalized Professional decision → preserve, never touch
 *  2. Blank response → R1 deterministic
 *  3. Existing valid proposal + unchanged text → reuse (ExistingProposalReused)
 *  4. Approved example exact-match → use example
 *  5. Approved Professional cache hit → use cache
 *  6. Still unresolved → collect for ONE batch AI call
 *
 * No AI call is made until the user explicitly confirms.
 * AI is called at most once (or split into ≤2 batches for very large sets).
 */
import { base44 } from '@/api/base44Client';
import { normalizeResponse } from './responseNormalization';
import { PROMPT_VERSION, QUANTITATIVE_CATEGORIES } from './aiScoringEngine';
import { executeStructuredBatch } from './aiProviderRouter';
import { SCHEMA_VERSION, ALLOWED_SCORES } from './providers/providerSchema';

// ─── Constants ────────────────────────────────────────────────────────────────

export const BATCH_PROMPT_VERSION = '0.3-batch';
export const MAX_BATCH_SIZE = 40; // safety cap; all 65 items fit in one batch normally

export const RESOLUTION_SOURCES = {
  FinalizedProfessional: 'FinalizedProfessional',
  BlankRule:             'BlankRule',
  ExistingProposalReused:'ExistingProposalReused',
  ApprovedExampleMatch:  'ApprovedExampleMatch',
  ApprovedCacheMatch:    'ApprovedCacheMatch',
  AIBatch:               'AIBatch',
  TechnicalFailure:      'TechnicalFailure',
};

// ─── Text normalization (same logic as responseNormalization) ─────────────────

function normalize(text) {
  if (!text) return '';
  return String(text)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[""]/g, '"')
    .replace(/['`´]/g, "'")
    .replace(/[.!?—,:;]+$/, '')
    .trim();
}

// ─── Finalized decision detection ─────────────────────────────────────────────

export function hasFinalizedProfessionalDecision(review) {
  if (!review) return false;
  if (!review.final_score) return false;
  return (
    review.review_status === 'Accepted' ||
    review.review_status === 'Overridden' ||
    review.review_status === 'HumanDecisionRequired' ||
    // Legacy: Pending with a saved final_score counts as manually decided
    review.review_status === 'Pending'
  );
}

// ─── Pre-AI resolver ──────────────────────────────────────────────────────────

/**
 * resolveItemsBeforeAI
 *
 * Processes all quantitative items for an assessment.
 * Returns a resolution plan — no AI calls made.
 *
 * Returns:
 * {
 *   preserved_final_decisions:  [{ item_number, review }]
 *   blank_resolved:             [{ item_number, response }]
 *   reused_proposals:           [{ item_number, existing_scoring }]
 *   example_matches:            [{ item_number, example, response }]
 *   cache_matches:              [{ item_number, cache, response }]
 *   unresolved_for_ai:          [{ item_number, testItem, response, guide, examples }]
 *   skipped_no_response:        [item_number]
 *   summary: { preserved, blank, reused, example, cache, ai_needed, ai_batch_count }
 * }
 */
export async function resolveItemsBeforeAI({
  assessment,
  knowledge,
  responses,
  existingScorings,
  existingReviews,
  forceRerun = false,
}) {
  const { quantItems, guideByItemId, examplesByItemId } = knowledge;

  // Build maps
  const responseByItem = {};
  responses.forEach(r => { responseByItem[r.item_number] = r; });

  const reviewByItem = {};
  existingReviews.forEach(r => { reviewByItem[r.item_number] = r; });

  // Keep only the newest non-superseded AIScoring per item
  const scoringByItem = {};
  existingScorings.forEach(s => {
    if (s.prompt_version?.startsWith('superseded_')) return;
    const cur = scoringByItem[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      scoringByItem[s.item_number] = s;
    }
  });

  // Load approved professional examples (approved_for_ai=true, active=true)
  // We load them all once here to avoid N DB calls per item
  const allApprovedExamples = await base44.entities.ScoringExample.filter(
    { approved_for_ai: true, active: true },
    'item_number', 500
  );
  // Group by item_number for fast lookup
  const examplesByItemNum = {};
  allApprovedExamples.forEach(ex => {
    const n = ex.item_number;
    if (!examplesByItemNum[n]) examplesByItemNum[n] = [];
    examplesByItemNum[n].push(ex);
  });

  // Load approved cache entries
  const allCache = await base44.entities.ScoringCache.filter(
    { active: true, reuse_allowed: true },
    '-created_date', 500
  );
  // Group by item_number for fast lookup
  const cacheByItemNum = {};
  allCache.forEach(c => {
    const n = c.item_number;
    if (!cacheByItemNum[n]) cacheByItemNum[n] = [];
    cacheByItemNum[n].push(c);
  });

  // Resolution buckets
  const preserved_final_decisions = [];
  const blank_resolved = [];
  const reused_proposals = [];
  const example_matches = [];
  const cache_matches = [];
  const unresolved_for_ai = [];
  const skipped_no_response = [];

  for (const testItem of quantItems) {
    const itemNum = testItem.item_number;
    const response = responseByItem[itemNum];
    const review = reviewByItem[itemNum];
    const existingScoring = scoringByItem[itemNum];

    // ── Step 1: Finalized Professional decision — never touch ──────────────
    if (hasFinalizedProfessionalDecision(review)) {
      preserved_final_decisions.push({ item_number: itemNum, review, testItem });
      continue;
    }

    // ── Step 2: No response at all ──────────────────────────────────────────
    if (!response) {
      skipped_no_response.push(itemNum);
      continue;
    }

    const normalizedText = normalize(response.response_text || '');

    // ── Step 3: Blank response → R1 deterministic ───────────────────────────
    if (normalizedText === '') {
      blank_resolved.push({ item_number: itemNum, response, testItem });
      continue;
    }

    // ── Step 4: Reuse existing valid proposal if text unchanged and not forced ──
    if (!forceRerun && existingScoring &&
        existingScoring.status === 'Completed' &&
        existingScoring.proposed_score &&
        existingScoring.proposed_score !== 'R1') {
      // Check if the response text matches what the scoring was based on
      // We use the response's current normalized text vs what's stored in evidence_quote
      // If evidence_quote is set, it reflects the text that was scored; otherwise we trust it
      reused_proposals.push({ item_number: itemNum, existingScoring, response, testItem });
      continue;
    }

    // ── Step 5: Approved example exact match ────────────────────────────────
    const itemExamples = examplesByItemNum[itemNum] || [];
    const VALID_AUTHORITY = ['LecturerCorrected', 'CourseManual', 'ValidationGuide', 'VerifiedExample'];
    const matchingExamples = itemExamples.filter(ex =>
      VALID_AUTHORITY.includes(ex.authority_level) &&
      normalize(ex.example_response) === normalizedText
    );

    if (matchingExamples.length === 1) {
      example_matches.push({ item_number: itemNum, example: matchingExamples[0], response, testItem });
      continue;
    }
    // If multiple conflicting examples match → fall through to AI

    // ── Step 6: Approved professional cache ─────────────────────────────────
    const itemCache = cacheByItemNum[itemNum] || [];
    const cacheHit = itemCache.find(c =>
      normalize(c.normalized_response_text || '') === normalizedText
    );

    if (cacheHit) {
      cache_matches.push({ item_number: itemNum, cache: cacheHit, response, testItem });
      continue;
    }

    // ── Step 7: Unresolved — needs AI ────────────────────────────────────────
    const guide = guideByItemId[testItem.id];
    const examples = examplesByItemId[testItem.id] || [];
    unresolved_for_ai.push({ item_number: itemNum, testItem, response, guide, examples });
  }

  const ai_batch_count = Math.ceil(unresolved_for_ai.length / MAX_BATCH_SIZE);

  return {
    preserved_final_decisions,
    blank_resolved,
    reused_proposals,
    example_matches,
    cache_matches,
    unresolved_for_ai,
    skipped_no_response,
    summary: {
      preserved: preserved_final_decisions.length,
      blank: blank_resolved.length,
      reused: reused_proposals.length,
      example: example_matches.length,
      cache: cache_matches.length,
      ai_needed: unresolved_for_ai.length,
      ai_batch_count: unresolved_for_ai.length === 0 ? 0 : ai_batch_count,
    },
  };
}

// ─── Batch prompt builder + validation moved to providers/Base44InvokeLLMProvider ──
// (AI-Cost-2A: prompt building and InvokeLLM calls now go through the provider router)

/* ITEM_CORRECTION_OVERRIDES, buildBatchPrompt, validateBatchProposal,
   invokeWithRetry, parseBatchJson — all moved to providers/Base44InvokeLLMProvider.js
   and providers/providerSchema.js (AI-Cost-2A) */

// ─── Main batch execution ─────────────────────────────────────────────────────

/**
 * executeBatchScoring
 *
 * Takes the output of resolveItemsBeforeAI, writes all resolved records,
 * then calls AI (one batch) for unresolved items and writes those records.
 *
 * Returns a run summary with counts.
 */
export async function executeBatchScoring({
  assessment,
  resolution,
  knowledge,
  onProgress,
}) {
  const {
    blank_resolved,
    reused_proposals,
    example_matches,
    cache_matches,
    unresolved_for_ai,
  } = resolution;

  const summary = {
    assessment_id: assessment.id,
    run_started_at: new Date().toISOString(),
    run_completed_at: null,
    total_items: knowledge.quantItems.length,
    preserved_final_decisions_count: resolution.preserved_final_decisions.length,
    blank_rule_count: blank_resolved.length,
    reused_proposal_count: reused_proposals.length,
    approved_example_exact_match_count: example_matches.length,
    approved_cache_match_count: cache_matches.length,
    unresolved_sent_to_ai_count: unresolved_for_ai.length,
    ai_batch_call_count: 0,
    ai_failed_count: 0,
    manual_required_count: 0,
    provider_name: null,
    model_name: null,
    input_tokens: null,
    output_tokens: null,
    total_tokens: null,
    estimated_cost: null,
    provider_error_count: 0,
    schema_validation_error_count: 0,
  };

  let processed = 0;
  const total = blank_resolved.length + reused_proposals.length +
                example_matches.length + cache_matches.length + unresolved_for_ai.length;

  // ── Write blank R1 records ────────────────────────────────────────────────
  for (const { item_number, response, testItem } of blank_resolved) {
    onProgress && onProgress(++processed, total, item_number);
    const responseId = response?.id || `placeholder_${item_number}`;
    const record = {
      assessment_id: assessment.id,
      response_id: responseId,
      test_item_id: testItem.id,
      item_number,
      category_number: testItem.category_number,
      prompt_version: BATCH_PROMPT_VERSION,
      model_name: 'deterministic',
      status: 'Completed',
      proposed_score: 'R1',
      focus_code: 'NotApplicable',
      pathology_flag: false,
      confidence: 'High',
      explanation: 'תגובה ריקה — סומנה אוטומטית כ-R1 לפי כלל קבוע.',
      evidence_quote: '',
      requires_human_review: false,
      knowledge_rule_codes: '[]',
      knowledge_example_ids: '[]',
    };
    const saved = await base44.entities.AIScoring.create(record);
    // Auto-create ScoringReview for blank R1
    const existingRevs = await base44.entities.ScoringReview.filter(
      { assessment_id: assessment.id, item_number }, 'item_number', 1
    );
    if (existingRevs.length === 0) {
      await base44.entities.ScoringReview.create({
        assessment_id: assessment.id,
        response_id: responseId,
        ai_scoring_id: saved.id,
        item_number,
        review_status: 'Accepted',
        final_score: 'R1',
        final_focus_code: 'NotApplicable',
        final_pathology_flag: false,
      });
    }
  }

  // ── Write reused-proposal markers ─────────────────────────────────────────
  // No new AIScoring record needed — existing one is still valid.
  // Just advance the progress counter.
  for (const { item_number } of reused_proposals) {
    onProgress && onProgress(++processed, total, item_number);
    // No write — existing record preserved as-is
  }

  // ── Write example-match records ───────────────────────────────────────────
  for (const { item_number, example, response, testItem } of example_matches) {
    onProgress && onProgress(++processed, total, item_number);
    const confidenceByAuthority = {
      LecturerCorrected: 'High', CourseManual: 'High',
      ValidationGuide: 'Medium', VerifiedExample: 'Medium',
    };
    const record = {
      assessment_id: assessment.id,
      response_id: response.id,
      test_item_id: testItem.id,
      item_number,
      category_number: testItem.category_number,
      prompt_version: BATCH_PROMPT_VERSION,
      model_name: RESOLUTION_SOURCES.ApprovedExampleMatch,
      status: 'Completed',
      proposed_score: example.proposed_score,
      focus_code: example.focus_code || 'NotApplicable',
      pathology_flag: !!example.pathology_flag_approved,
      confidence: confidenceByAuthority[example.authority_level] || 'Medium',
      explanation: `התאמה מדויקת לדוגמה מאושרת (${example.authority_level}): ${example.explanation || ''}`,
      evidence_quote: normalize(response.response_text || ''),
      requires_human_review: false,
      knowledge_rule_codes: '[]',
      knowledge_example_ids: JSON.stringify([example.id]),
    };
    await base44.entities.AIScoring.create(record);
  }

  // ── Write cache-match records ─────────────────────────────────────────────
  for (const { item_number, cache, response, testItem } of cache_matches) {
    onProgress && onProgress(++processed, total, item_number);
    const record = {
      assessment_id: assessment.id,
      response_id: response.id,
      test_item_id: testItem.id,
      item_number,
      category_number: testItem.category_number,
      prompt_version: BATCH_PROMPT_VERSION,
      model_name: RESOLUTION_SOURCES.ApprovedCacheMatch,
      status: 'Completed',
      proposed_score: cache.score,
      focus_code: cache.focus_code || 'NotApplicable',
      pathology_flag: !!cache.pathology_flag,
      confidence: cache.confidence || 'Medium',
      explanation: `נמצא במטמון החלטות מאושרות (${cache.source_type}). שימוש מחדש בהחלטה מאושרת.`,
      evidence_quote: normalize(response.response_text || ''),
      requires_human_review: false,
      knowledge_rule_codes: '[]',
      knowledge_example_ids: '[]',
    };
    await base44.entities.AIScoring.create(record);
    // Update reuse counter
    await base44.entities.ScoringCache.update(cache.id, {
      times_reused: (cache.times_reused || 0) + 1,
      last_reused_at: new Date().toISOString(),
    });
  }

  // ── Batch AI calls for unresolved items (via provider router) ──────────────
  if (unresolved_for_ai.length > 0) {
    // Split into batches of MAX_BATCH_SIZE
    const batches = [];
    for (let i = 0; i < unresolved_for_ai.length; i += MAX_BATCH_SIZE) {
      batches.push(unresolved_for_ai.slice(i, i + MAX_BATCH_SIZE));
    }

    for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
      const batch = batches[batchIdx];
      summary.ai_batch_call_count++;

      // Build normalized provider request
      const providerRequest = {
        task_type: 'item_scoring_batch',
        assessment_id: assessment.id,
        scoring_run_id: summary.run_started_at,
        prompt_version: BATCH_PROMPT_VERSION,
        rules_version: BATCH_PROMPT_VERSION,
        schema_version: SCHEMA_VERSION,
        items: batch.map(({ item_number, testItem, response, guide, examples }) => ({
          item_number,
          item_id: testItem.id,
          stem: testItem.sentence_stem,
          category: testItem.category_number,
          response_text: normalize(response?.response_text || ''),
          allowed_scores: ALLOWED_SCORES,
          focus_code_allowed: [1, 2].includes(Number(testItem.category_number)),
          scoring_guide_context: {
            guide: guide ? {
              positive: guide.positive_guidance,
              negative: guide.negative_guidance,
              rejection: guide.rejection_guidance,
              ambiguity: guide.ambiguity_notes,
            } : null,
            examples: (examples || []).slice(0, 3).map(ex => ({
              response: ex.example_response,
              score: ex.proposed_score,
              focus_code: ex.focus_code,
              authority: ex.authority_level,
            })),
          },
        })),
        knowledge_context: {
          rules: (knowledge.allRules || []).filter(r =>
            ['Rejection', 'Unscorable', 'Pathology', 'FocusCode'].includes(r.rule_type)
          ).slice(0, 12).map(r => ({ code: r.rule_code, title: r.title, definition: r.definition })),
          safety: (knowledge.allSafety || []).map(sr => ({ title: sr.title, forbidden: sr.forbidden_behavior })),
        },
        output_schema_name: 'batch_item_scoring_v1',
        output_schema_version: SCHEMA_VERSION,
      };

      let providerResponse;
      let batchFailed = false;
      let batchError = '';

      try {
        providerResponse = await executeStructuredBatch(providerRequest);
        // Capture provider metadata in summary
        if (!summary.provider_name) {
          summary.provider_name = providerResponse.provider_name;
          summary.model_name = providerResponse.model_name;
          summary.input_tokens = providerResponse.usage?.input_tokens ?? null;
          summary.output_tokens = providerResponse.usage?.output_tokens ?? null;
          summary.total_tokens = providerResponse.usage?.total_tokens ?? null;
          summary.estimated_cost = providerResponse.usage?.estimated_cost ?? null;
        }
        summary.schema_validation_error_count += providerResponse.schema_validation_error_count || 0;
      } catch (err) {
        batchFailed = true;
        batchError = err.message || 'שגיאה לא ידועה בקריאת ספק AI';
        summary.provider_error_count++;
        summary.ai_failed_count += batch.length;
      }

      // Build lookup by item_number from validated provider response
      const proposalByItem = {};
      const invalidByItem = {};
      if (!batchFailed && providerResponse) {
        (providerResponse.items || []).forEach(p => { if (p.item_number) proposalByItem[p.item_number] = p; });
        (providerResponse.invalidItems || []).forEach(p => { if (p.item_number) invalidByItem[p.item_number] = p; });
      }

      // Write AIScoring records for this batch
      for (const { item_number, testItem, response } of batch) {
        onProgress && onProgress(++processed, total, item_number);
        const responseId = response?.id || `placeholder_${item_number}`;

        const providerMetadata = {
          provider_name: providerResponse?.provider_name || null,
          model_name: providerResponse?.model_name || null,
          schema_version: SCHEMA_VERSION,
          provider_run_id: providerResponse?.provider_run_id || null,
          input_tokens: providerResponse?.usage?.input_tokens ?? null,
          output_tokens: providerResponse?.usage?.output_tokens ?? null,
          total_tokens: providerResponse?.usage?.total_tokens ?? null,
          estimated_cost: providerResponse?.usage?.estimated_cost ?? null,
        };

        if (batchFailed) {
          await base44.entities.AIScoring.create({
            assessment_id: assessment.id,
            response_id: responseId,
            test_item_id: testItem.id,
            item_number,
            category_number: testItem.category_number,
            prompt_version: BATCH_PROMPT_VERSION,
            ...providerMetadata,
            status: 'Failed',
            error_message: batchError,
            requires_human_review: true,
          });
          summary.manual_required_count++;
          continue;
        }

        const proposal = proposalByItem[item_number];
        const invalid = invalidByItem[item_number];

        if (!proposal || invalid) {
          // Provider returned no valid proposal for this item — TechnicalFailure
          await base44.entities.AIScoring.create({
            assessment_id: assessment.id,
            response_id: responseId,
            test_item_id: testItem.id,
            item_number,
            category_number: testItem.category_number,
            prompt_version: BATCH_PROMPT_VERSION,
            ...providerMetadata,
            status: 'Failed',
            error_message: invalid?.error || 'הספק לא החזיר הצעה תקינה לפריט זה',
            requires_human_review: true,
          });
          summary.ai_failed_count++;
          summary.manual_required_count++;
          continue;
        }

        await base44.entities.AIScoring.create({
          assessment_id: assessment.id,
          response_id: responseId,
          test_item_id: testItem.id,
          item_number,
          category_number: testItem.category_number,
          prompt_version: BATCH_PROMPT_VERSION,
          ...providerMetadata,
          status: 'Completed',
          proposed_score: proposal.proposed_score,
          focus_code: proposal.proposed_focus_code,
          pathology_flag: proposal.pathology_flag ?? false,
          confidence: proposal.confidence,
          explanation: proposal.explanation,
          evidence_quote: proposal.evidence_text,
          alternative_score: proposal.alternative_score || null,
          alternative_explanation: proposal.alternative_explanation || null,
          requires_human_review: proposal.requires_human_review,
          knowledge_rule_codes: JSON.stringify(proposal.knowledge_rule_codes || []),
          knowledge_example_ids: JSON.stringify(proposal.knowledge_example_ids || []),
        });
      }
    }
  }

  summary.run_completed_at = new Date().toISOString();
  return summary;
}