/**
 * Professional report workflow — manual-first.
 *
 * Responsibilities:
 *  - Define the canonical editable report sections.
 *  - Load the APPROVED source material (quantitative snapshot + approved thematic
 *    findings + protocol observations) for the source-traceability panel.
 *  - Versioning: finalized reports are immutable; editing a finalized report
 *    creates a NEW draft and preserves all previous drafts/proposals.
 *  - Completion: valid manual work finalizes the report and lets the assessment
 *    progress WITHOUT a successful AI run.
 *  - Explicit, opt-in AI generation (never called automatically on page open),
 *    wrapped so integration/quota failures degrade gracefully to manual mode.
 *
 * No AI or external call happens unless generateReportDraftWithAI() is invoked
 * explicitly by an authorized professional from the UI.
 */
import { base44 } from '@/api/base44Client';
import { normalizeIntegrationFailure } from './integrationFailure';

export const REPORT_PROMPT_VERSION = 'report_v1.0';
export const REPORT_KB_VERSION = 'kb_v1.0';

export const REPORT_DISCLAIMER =
  'הדוח הוא טיוטה מקצועית המבוססת על מבחן אחד בלבד. אין לראות בו אבחון, החלטת מיון או תחליף לאינטגרציה עם ריאיון, תצפיות וכלי הערכה נוספים.';

/** Canonical editable sections, in display & export order. */
export const REPORT_SECTIONS = [
  { key: 'quantitative_summary', label: 'פרופיל כמותי', help: 'סיכום מבוסס על הפרופיל הכמותי המאושר' },
  { key: 'thematic_summary',     label: 'ממצאים תמטיים', help: 'סיכום התמות שאושרו בניתוח התמטי' },
  { key: 'strengths_text',       label: 'כוחות ומשאבים', help: 'ממצאים חיוביים ויכולות מזוהות' },
  { key: 'difficulty_areas_text',label: 'תחומים הדורשים בדיקה נוספת', help: 'אזורים בהם תגובות מעורפלות, מסויגות או נחתכות' },
  { key: 'limitations_text',     label: 'מגבלות מתודולוגיות', help: 'הגבלות בכלי, במדגם, בזמן הבדיקה או בתרגום' },
  { key: 'final_summary',        label: 'סיכום מקצועי משולב', help: 'סיכום כולל המשלב כמותי, תמטי והקשר מקצועי' },
];

/** A finalized report is read-only. 'Approved' kept for backward compatibility. */
export function isReadOnlyReport(report) {
  return ['Finalized', 'Approved', 'Superseded'].includes(report?.status);
}

export function emptyDraft(assessmentId, versionNumber = 1) {
  const base = {
    assessment_id: assessmentId,
    version_number: versionNumber,
    status: 'Draft',
    generation_mode: 'Manual',
    report_title: 'דוח הערכה מקצועי — מבחן שנן',
  };
  REPORT_SECTIONS.forEach(s => { base[s.key] = ''; });
  return base;
}

/**
 * Load the approved source material that the report draws from.
 * Read-only — used for the source-traceability panel.
 */
export async function loadApprovedSource(assessmentId) {
  const [snapshots, findings, observations] = await Promise.all([
    base44.entities.QuantitativeScoreSnapshot.filter({ assessment_id: assessmentId }, '-created_date', 1),
    base44.entities.ThematicFinding.filter({ assessment_id: assessmentId }, '-created_date', 200),
    base44.entities.ProtocolObservation.filter({ assessment_id: assessmentId }, '-created_date', 100),
  ]);
  const approvedFindings = findings.filter(f =>
    f.review_status === 'Approved' || f.review_status === 'Edited' || f.review_status === 'ManuallyAdded'
  );
  return {
    quantSnapshot: snapshots[0] || null,
    approvedFindings,
    observations,
  };
}

/**
 * Persist the current editable content of a report draft.
 * Only allowed on non-finalized drafts.
 */
export async function saveDraft(report) {
  const payload = pickContent(report);
  if (report.id) {
    await base44.entities.ReportDraft.update(report.id, payload);
    return { ...report, ...payload };
  }
  const created = await base44.entities.ReportDraft.create(payload);
  return created;
}

function pickContent(report) {
  const payload = {
    assessment_id: report.assessment_id,
    version_number: report.version_number,
    status: 'Draft',
    report_title: report.report_title || 'דוח הערכה מקצועי — מבחן שנן',
    generation_mode: report.generation_mode || 'Manual',
  };
  REPORT_SECTIONS.forEach(s => { payload[s.key] = report[s.key] || ''; });
  if (report.source_snapshot_reference) payload.source_snapshot_reference = report.source_snapshot_reference;
  if (report.initial_report_proposal_id) payload.initial_report_proposal_id = report.initial_report_proposal_id;
  return payload;
}

/**
 * Finalize a report draft into an immutable finalized version, then let the
 * assessment progress/complete. Works with purely manual content — no AI run required.
 */
export async function finalizeReport(report, assessmentId, userId, sourceRef) {
  let finalId = report.id;
  const content = pickContent(report);
  const finalPayload = {
    ...content,
    status: 'Finalized',
    generation_mode: report.generation_mode || 'Manual',
    approved_by: userId,
    approved_at: new Date().toISOString(),
    finalized_by_user_id: userId,
    finalized_at: new Date().toISOString(),
    source_snapshot_reference: sourceRef || report.source_snapshot_reference || null,
    active_version_number: report.version_number,
  };

  if (report.id) {
    await base44.entities.ReportDraft.update(report.id, finalPayload);
  } else {
    const created = await base44.entities.ReportDraft.create(finalPayload);
    finalId = created.id;
  }

  await base44.entities.Assessment.update(assessmentId, {
    professional_report_status: 'Finalized',
    active_report_version_number: report.version_number,
  });

  return { ...report, ...finalPayload, id: finalId };
}

/**
 * Editing a finalized report: mark the finalized one as Superseded and create a
 * fresh editable Draft at the next version number, copying its content.
 * Previous versions (and any AI proposals) are preserved.
 */
export async function createNewDraftFromFinalized(finalized, assessmentId) {
  const existing = await base44.entities.ReportDraft.filter({ assessment_id: assessmentId }, '-version_number', 1);
  const nextVersion = (existing[0]?.version_number || finalized.version_number || 1) + 1;

  const draft = emptyDraft(assessmentId, nextVersion);
  REPORT_SECTIONS.forEach(s => { draft[s.key] = finalized[s.key] || ''; });
  draft.report_title = finalized.report_title || draft.report_title;
  draft.generation_mode = finalized.generation_mode || 'Manual';
  draft.source_snapshot_reference = finalized.source_snapshot_reference || null;
  if (finalized.initial_report_proposal_id) draft.initial_report_proposal_id = finalized.initial_report_proposal_id;

  const created = await base44.entities.ReportDraft.create(draft);

  await base44.entities.Assessment.update(assessmentId, {
    professional_report_status: 'InProgress',
  });

  return created;
}

/**
 * EXPLICIT AI draft generation. Invoked only on user action.
 * On any integration/quota failure, returns { success:false, failure } so the
 * caller can stay in manual mode. Never throws to the UI.
 * Creates a ReportGenerationRun + immutable InitialReportProposal on success.
 */
export async function generateReportDraftWithAI({ assessment, approvedSource, userId }) {
  const run = await base44.entities.ReportGenerationRun.create({
    assessment_id: assessment.id,
    started_by_user_id: userId,
    execution_mode: 'AIAssisted',
    status: 'Running',
    started_at: new Date().toISOString(),
    source_snapshot_reference: approvedSource?.quantSnapshot?.id || null,
    prompt_version: REPORT_PROMPT_VERSION,
    model_name: 'claude_sonnet_4_6',
    knowledge_base_version: REPORT_KB_VERSION,
  });

  try {
    const prompt = buildReportPrompt(approvedSource, assessment);
    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      model: 'claude_sonnet_4_6',
      response_json_schema: REPORT_OUTPUT_SCHEMA,
    });

    const sections = {};
    REPORT_SECTIONS.forEach(s => { sections[s.key] = (result?.[s.key] || '').toString(); });

    const proposal = await base44.entities.InitialReportProposal.create({
      assessment_id: assessment.id,
      report_generation_run_id: run.id,
      source_snapshot_reference: approvedSource?.quantSnapshot?.id || null,
      report_title: result?.report_title || 'דוח הערכה מקצועי — מבחן שנן',
      report_plain_text: REPORT_SECTIONS.map(s => `${s.label}\n${sections[s.key]}`).join('\n\n'),
      section_structure_json: JSON.stringify(sections),
      prompt_version: REPORT_PROMPT_VERSION,
      model_name: 'claude_sonnet_4_6',
      knowledge_base_version: REPORT_KB_VERSION,
      immutable: true,
    });

    await base44.entities.ReportGenerationRun.update(run.id, {
      status: 'Completed',
      completed_at: new Date().toISOString(),
    });
    await base44.entities.Assessment.update(assessment.id, {
      latest_report_generation_run_id: run.id,
      report_generation_failure_type: 'None',
    });

    return { success: true, sections, title: proposal.report_title, proposalId: proposal.id };
  } catch (err) {
    const failure = normalizeIntegrationFailure(err);
    await base44.entities.ReportGenerationRun.update(run.id, {
      status: failure.is_quota ? 'IntegrationUnavailable' : 'Failed',
      completed_at: new Date().toISOString(),
      failure_type: failure.failure_type,
      failure_summary: failure.failure_summary,
    });
    await base44.entities.Assessment.update(assessment.id, {
      latest_report_generation_run_id: run.id,
      professional_report_status: 'AIFailed',
      report_generation_failure_type: failure.failure_type,
    });
    return { success: false, failure };
  }
}

function buildReportPrompt(approvedSource, assessment) {
  const q = approvedSource?.quantSnapshot;
  const findings = (approvedSource?.approvedFindings || []).map(f => ({
    theme: f.final_theme_text || f.theme_text || f.theme_name,
    observation: f.final_observation_text || f.observation_text,
    hypothesis: f.final_integrative_hypothesis || f.integrative_hypothesis,
  }));
  return `
אתה מסייע בכתיבת טיוטת דוח מקצועי למבחן שנן, בעברית.
הדוח אינו אבחנה. נסח בזהירות מקצועית, בלשון מסויגת.
התבסס אך ורק על המקור המאושר שלהלן.

פרופיל כמותי מאושר:
${q ? JSON.stringify({ final_score: q.final_score, total_positive: q.total_positive, total_negative: q.total_negative }, null, 2) : 'לא זמין'}

ממצאים תמטיים מאושרים:
${JSON.stringify(findings, null, 2)}

החזר JSON עם שדות הטקסט לכל סעיף.
`.trim();
}

const REPORT_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    report_title: { type: 'string' },
    quantitative_summary: { type: 'string' },
    thematic_summary: { type: 'string' },
    strengths_text: { type: 'string' },
    difficulty_areas_text: { type: 'string' },
    limitations_text: { type: 'string' },
    final_summary: { type: 'string' },
  },
};