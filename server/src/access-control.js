export const ALLOWED_ENTITIES = new Set([
  'AIProviderSettings', 'AIScoring', 'Assessment', 'HybridScoringRun',
  'InitialReportProposal', 'InitialThematicEvidence', 'InitialThematicProposal',
  'ItemScoringGuide', 'LearningAIComparison', 'LearningAttempt',
  'LearningItemComparison', 'LearningItemDecision', 'LearningSession',
  'LearningTheme', 'LearningThemeEvidence', 'LexicalScoringRule',
  'PilotEvaluation', 'PilotItemComparison', 'ProtocolObservation',
  'QuantitativeScoreSnapshot', 'ReportDraft', 'ReportGenerationRun',
  'Response', 'SafetyRule', 'ScoringCache', 'ScoringExample', 'ScoringReview',
  'ScoringRouteLog', 'ScoringRule', 'TestItem', 'ThematicAnalysisRun',
  'ThematicFinding', 'WorkflowStageExecution',
]);

export const REFERENCE_ENTITIES = new Set([
  'TestItem', 'ScoringRule', 'ScoringExample', 'ItemScoringGuide',
  'SafetyRule', 'LexicalScoringRule',
]);

const REFERENCE_EDITOR_ROLES = new Set(['professional', 'instructor', 'admin']);
const PROFESSIONAL_ENTITIES = new Set([
  'AIScoring', 'HybridScoringRun', 'InitialReportProposal',
  'InitialThematicEvidence', 'InitialThematicProposal', 'PilotEvaluation',
  'PilotItemComparison', 'ProtocolObservation', 'QuantitativeScoreSnapshot',
  'ReportDraft', 'ReportGenerationRun', 'ScoringCache', 'ScoringReview',
  'ScoringRouteLog', 'ThematicAnalysisRun', 'ThematicFinding',
  'WorkflowStageExecution',
]);
const USER_ID_FIELDS = new Set([
  'user_id', 'evaluator_id', 'learning_owner_user_id', 'started_by_user_id',
  'frozen_by_user_id', 'created_by_user_id', 'approved_by_user_id',
  'reviewed_by_user_id', 'manual_mode_started_by_user_id',
]);

const PARENT_LINKS = [
  ['assessment_id', 'Assessment'],
  ['session_id', 'LearningSession'],
  ['learning_theme_id', 'LearningTheme'],
  ['pilot_evaluation_id', 'PilotEvaluation'],
  ['initial_thematic_proposal_id', 'InitialThematicProposal'],
  ['response_id', 'Response'],
];

export function effectiveRole(auth) {
  if (auth?.role === 'admin' || auth?.app_role === 'admin') return 'admin';
  return auth?.app_role || 'learner';
}

export function isAdmin(auth) {
  return effectiveRole(auth) === 'admin';
}

export function assertKnownEntity(entity) {
  if (!ALLOWED_ENTITIES.has(entity)) {
    const error = new Error('Unknown entity');
    error.status = 404;
    throw error;
  }
}

export function canReadEntity(auth, entity) {
  if (entity === 'AIProviderSettings') return isAdmin(auth);
  return Boolean(auth?.sub);
}

export function canWriteEntity(auth, entity) {
  if (isAdmin(auth)) return true;
  if (entity === 'AIProviderSettings') return false;
  if (REFERENCE_ENTITIES.has(entity)) return REFERENCE_EDITOR_ROLES.has(effectiveRole(auth));
  if (PROFESSIONAL_ENTITIES.has(entity)) return REFERENCE_EDITOR_ROLES.has(effectiveRole(auth));
  return Boolean(auth?.sub);
}

export function canCreatePayload(auth, entity, data) {
  if (!canWriteEntity(auth, entity)) return false;
  if (entity === 'Assessment' && data.workspace_mode !== 'Learning') {
    return REFERENCE_EDITOR_ROLES.has(effectiveRole(auth));
  }
  return true;
}

export function normalizeOwnedPayload(auth, entity, input) {
  const data = { ...input };
  if (entity === 'Assessment') {
    if (data.workspace_mode === 'Learning') data.learning_owner_user_id = auth.sub;
    else data.evaluator_id = auth.sub;
  }
  for (const field of USER_ID_FIELDS) {
    if (field in data) data[field] = auth.sub;
  }
  return data;
}

export function relationsAreAccessible(auth, data, lookup) {
  for (const [field, parentEntity] of PARENT_LINKS) {
    if (!data[field]) continue;
    const parent = lookup(parentEntity, data[field]);
    if (!parent || !canAccessRecord(auth, parent, lookup, 'write')) return false;
  }
  return true;
}

export function canAccessRecord(auth, record, lookup, operation = 'read', seen = new Set()) {
  if (isAdmin(auth)) return true;
  if (!record || !auth?.sub) return false;
  if (record.entity === 'AIProviderSettings') return false;
  if (REFERENCE_ENTITIES.has(record.entity)) {
    return operation === 'read' || canWriteEntity(auth, record.entity);
  }
  if (record.created_by === auth.sub) return true;

  const key = `${record.entity}:${record.id}`;
  if (seen.has(key)) return false;
  seen.add(key);

  const data = record.data || {};
  for (const field of USER_ID_FIELDS) {
    if (data[field] === auth.sub) return true;
  }
  for (const [field, parentEntity] of PARENT_LINKS) {
    if (!data[field]) continue;
    const parent = lookup(parentEntity, data[field]);
    if (canAccessRecord(auth, parent, lookup, operation, seen)) return true;
  }
  return false;
}

export function validatePayload(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    const error = new Error('Request body must be an object');
    error.status = 400;
    throw error;
  }
  const serialized = JSON.stringify(value);
  if (serialized.length > 512_000) {
    const error = new Error('Record is too large');
    error.status = 413;
    throw error;
  }
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      const error = new Error('Invalid field name');
      error.status = 400;
      throw error;
    }
  }
  return value;
}
