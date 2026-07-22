/**
 * Shanan Assist — Mock Scoring Engine (AI-Cost-1B)
 *
 * Provides deterministic mock AI proposals for end-to-end flow testing
 * WITHOUT making any real AI or integration calls.
 *
 * ⚠️  SAFETY CONSTRAINTS:
 *   - MockAI output is tagged with model_name='MockAI' and prompt_version='mock-test'
 *   - Only allowed when: assessment.workspace_mode === 'Learning'
 *                    OR  assessment.is_test_mode === true
 *                    OR  current user role === 'admin'
 *   - By default runs as NON-PERSISTENT preview only (writeToDB=false)
 *   - Persistent writes require explicit writeToDB=true AND one of the above conditions
 *   - Pilot comparison engine must exclude or label 'mock' data (model_name='MockAI')
 */

// Re-exported from mockGenerator to avoid circular dependency
export { MOCK_PROMPT_VERSION, MOCK_MODEL_NAME, MOCK_LABEL_HE, MOCK_WARNING_HE } from './providers/mockGenerator';
import { MOCK_PROMPT_VERSION, MOCK_MODEL_NAME, MOCK_LABEL_HE, MOCK_WARNING_HE } from './providers/mockGenerator';

// ─── Access guard ─────────────────────────────────────────────────────────────

/**
 * Returns true if mock scoring is permitted for this context.
 * Does NOT throw — let caller decide what to show.
 */
export function isMockScoringAllowed({ assessment, userRole }) {
  if (!assessment) return false;
  if (assessment.workspace_mode === 'Learning') return true;
  if (assessment.is_test_mode === true) return true;
  if (userRole === 'admin') return true;
  return false;
}

// ─── Deterministic mock proposals moved to providers/mockGenerator.js ────────
// Re-export for backwards compatibility
export { generateMockProposal } from './providers/mockGenerator';

// ─── Full mock batch run ──────────────────────────────────────────────────────

import { base44 } from '@/api/base44Client';
import { BATCH_PROMPT_VERSION, resolveItemsBeforeAI } from './batchScoringEngine';
import MockAIProvider from './providers/MockAIProvider';

/**
 * runMockBatchScoring
 *
 * Simulates a full batch run for unresolved items WITHOUT any AI or integration call.
 * Resolved items (blank, reused, example, cache, preserved) are handled normally.
 * Only unresolved items get mock proposals instead of real AI.
 *
 * writeToDB: if true, writes AIScoring records tagged MockAI.
 *            if false (default), returns preview only — nothing written.
 *
 * Returns: { preview: [...], summary, mockCount, wasWritten }
 */
export async function runMockBatchScoring({
  assessment,
  resolution,
  knowledge,
  writeToDB = false,
  onProgress,
}) {
  const {
    blank_resolved,
    reused_proposals,
    example_matches,
    cache_matches,
    unresolved_for_ai,
    preserved_final_decisions,
  } = resolution;

  const total = blank_resolved.length + reused_proposals.length +
                example_matches.length + cache_matches.length + unresolved_for_ai.length;
  let processed = 0;

  const preview = []; // always populated regardless of writeToDB

  const summary = {
    assessment_id: assessment.id,
    run_mode: 'MockAI',
    mock_label: MOCK_LABEL_HE,
    total_items: knowledge.quantItems.length,
    preserved_final_decisions_count: preserved_final_decisions.length,
    blank_rule_count: blank_resolved.length,
    reused_proposal_count: reused_proposals.length,
    approved_example_exact_match_count: example_matches.length,
    approved_cache_match_count: cache_matches.length,
    mock_ai_count: unresolved_for_ai.length,
    ai_batch_call_count: 0, // no real AI calls
    write_to_db: writeToDB,
    is_persistent: writeToDB,
  };

  // ── Blank R1 ──────────────────────────────────────────────────────────────
  for (const { item_number, response, testItem } of blank_resolved) {
    onProgress && onProgress(++processed, total, item_number);
    const entry = {
      item_number,
      resolution: 'BlankRule',
      proposed_score: 'R1',
      focus_code: 'NotApplicable',
      confidence: 'High',
      isMock: false,
    };
    preview.push(entry);

    if (writeToDB) {
      const responseId = response?.id || `placeholder_${item_number}`;
      const record = {
        assessment_id: assessment.id,
        response_id: responseId,
        test_item_id: testItem.id,
        item_number,
        category_number: testItem.category_number,
        prompt_version: MOCK_PROMPT_VERSION,
        model_name: 'deterministic',
        status: 'Completed',
        proposed_score: 'R1',
        focus_code: 'NotApplicable',
        pathology_flag: false,
        confidence: 'High',
        explanation: 'תגובה ריקה — R1 דטרמיניסטי.',
        evidence_quote: '',
        requires_human_review: false,
        knowledge_rule_codes: '[]',
        knowledge_example_ids: '[]',
      };
      const saved = await base44.entities.AIScoring.create(record);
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
  }

  // ── Reused proposals (no write needed) ───────────────────────────────────
  for (const { item_number, existingScoring } of reused_proposals) {
    onProgress && onProgress(++processed, total, item_number);
    preview.push({
      item_number,
      resolution: 'ExistingProposalReused',
      proposed_score: existingScoring?.proposed_score,
      focus_code: existingScoring?.focus_code,
      confidence: existingScoring?.confidence,
      isMock: false,
    });
  }

  // ── Example matches ───────────────────────────────────────────────────────
  for (const { item_number, example, response, testItem } of example_matches) {
    onProgress && onProgress(++processed, total, item_number);
    preview.push({
      item_number,
      resolution: 'ApprovedExampleMatch',
      proposed_score: example.proposed_score,
      focus_code: example.focus_code,
      confidence: 'High',
      isMock: false,
    });
    if (writeToDB) {
      await base44.entities.AIScoring.create({
        assessment_id: assessment.id,
        response_id: response.id,
        test_item_id: testItem.id,
        item_number,
        category_number: testItem.category_number,
        prompt_version: MOCK_PROMPT_VERSION,
        model_name: 'ApprovedExampleMatch',
        status: 'Completed',
        proposed_score: example.proposed_score,
        focus_code: example.focus_code || 'NotApplicable',
        pathology_flag: false,
        confidence: 'High',
        explanation: `[MockRun] התאמה לדוגמה מאושרת: ${example.explanation || ''}`,
        evidence_quote: String(response.response_text || '').trim(),
        requires_human_review: false,
        knowledge_rule_codes: '[]',
        knowledge_example_ids: JSON.stringify([example.id]),
      });
    }
  }

  // ── Cache matches ─────────────────────────────────────────────────────────
  for (const { item_number, cache, response, testItem } of cache_matches) {
    onProgress && onProgress(++processed, total, item_number);
    preview.push({
      item_number,
      resolution: 'ApprovedCacheMatch',
      proposed_score: cache.score,
      focus_code: cache.focus_code,
      confidence: cache.confidence,
      isMock: false,
    });
    if (writeToDB) {
      await base44.entities.AIScoring.create({
        assessment_id: assessment.id,
        response_id: response.id,
        test_item_id: testItem.id,
        item_number,
        category_number: testItem.category_number,
        prompt_version: MOCK_PROMPT_VERSION,
        model_name: 'ApprovedCacheMatch',
        status: 'Completed',
        proposed_score: cache.score,
        focus_code: cache.focus_code || 'NotApplicable',
        pathology_flag: !!cache.pathology_flag,
        confidence: cache.confidence || 'Medium',
        explanation: `[MockRun] מטמון מאושר: ${cache.source_type}`,
        evidence_quote: String(response.response_text || '').trim(),
        requires_human_review: false,
        knowledge_rule_codes: '[]',
        knowledge_example_ids: '[]',
      });
    }
  }

  // ── MockAI for unresolved items (via provider abstraction) ────────────────
  // Routes through MockAIProvider — no real AI or integration call is made.
  if (unresolved_for_ai.length > 0) {
    const mockRequest = {
      task_type: 'item_scoring_batch',
      assessment_id: assessment.id,
      prompt_version: MOCK_PROMPT_VERSION,
      schema_version: 'mock',
      items: unresolved_for_ai.map(({ item_number, testItem, response }) => ({
        item_number,
        item_id: testItem.id,
        stem: testItem.sentence_stem,
        category: testItem.category_number,
        response_text: String(response?.response_text || ''),
      })),
      output_schema_name: 'batch_item_scoring_v1',
      output_schema_version: 'mock',
    };

    const mockResponse = await MockAIProvider.executeBatch(mockRequest);
    const mockByItem = {};
    (mockResponse.items || []).forEach(p => { if (p.item_number) mockByItem[p.item_number] = p; });

    for (const { item_number, testItem, response } of unresolved_for_ai) {
      onProgress && onProgress(++processed, total, item_number);
      const mock = mockByItem[item_number];
      if (!mock) continue;

      preview.push({
        item_number,
        resolution: 'MockAI',
        proposed_score: mock.proposed_score,
        focus_code: mock.proposed_focus_code,
        confidence: mock.confidence,
        explanation: mock.explanation,
        isMock: true,
      });

      if (writeToDB) {
        await base44.entities.AIScoring.create({
          assessment_id: assessment.id,
          response_id: response?.id || `placeholder_${item_number}`,
          test_item_id: testItem.id,
          item_number,
          category_number: testItem.category_number,
          prompt_version: MOCK_PROMPT_VERSION,
          model_name: MOCK_MODEL_NAME,
          status: 'Completed',
          proposed_score: mock.proposed_score,
          focus_code: mock.proposed_focus_code,
          pathology_flag: mock.pathology_flag ?? false,
          confidence: mock.confidence,
          explanation: mock.explanation,
          evidence_quote: mock.evidence_text,
          alternative_score: mock.alternative_score || null,
          alternative_explanation: mock.alternative_explanation || null,
          requires_human_review: mock.requires_human_review,
          knowledge_rule_codes: '[]',
          knowledge_example_ids: '[]',
          raw_model_output: JSON.stringify({ mock: true, item_number }),
          provider_name: 'mock',
          schema_version: 'mock',
          provider_run_id: mockResponse.provider_run_id,
          input_tokens: 0,
          output_tokens: 0,
          total_tokens: 0,
          estimated_cost: 0,
        });
      }
    }
  }

  summary.run_completed_at = new Date().toISOString();

  return { preview, summary, mockCount: unresolved_for_ai.length, wasWritten: writeToDB };
}