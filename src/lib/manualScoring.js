/**
 * Manual item-scoring fallback.
 *
 * When the AI scoring step is unavailable (quota / integration / failure), the
 * professional can score items manually. We create a lightweight "HumanOnly"
 * AIScoring stub per unscored quantitative item so the existing review row can
 * render and the professional records the decision via the standard override
 * flow. No AI or external call is made here.
 */
import { base44 } from '@/api/base44Client';
import { PROMPT_VERSION } from './aiScoringEngine';

/**
 * Create HumanOnly stubs for every quantitative item that has no active scoring yet.
 * @returns {number} how many stubs were created.
 */
export async function createManualScoringStubs({ assessment, testItems, responses, scoringByItem }) {
  const responseByItem = {};
  responses.forEach(r => { responseByItem[r.item_number] = r; });

  const toCreate = testItems.filter(ti => !scoringByItem[ti.item_number]);

  for (const ti of toCreate) {
    const resp = responseByItem[ti.item_number];
    await base44.entities.AIScoring.create({
      assessment_id: assessment.id,
      response_id: resp?.id || '',
      test_item_id: ti.id,
      item_number: ti.item_number,
      category_number: Number(ti.category_number),
      prompt_version: PROMPT_VERSION,
      model_name: 'manual',
      proposal_source: 'HumanOnly',
      requires_human_review: true,
      status: 'Completed',
      explanation: 'פריט להזנה ידנית — שירות ה-AI לא היה זמין.',
    });
  }
  return toCreate.length;
}