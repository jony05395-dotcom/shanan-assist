/**
 * Area C: Detail panel for a thematic proposal / final finding.
 * Shows full three-layer structure, all evidence, alerts, review history.
 * C1: Inline editing of approved findings (Approved / Edited / ManuallyAdded).
 */
import { useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Edit3, XCircle, ExternalLink, Save, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALERT_LABELS, CONFIDENCE_LABELS, parseAlerts } from '@/lib/thematicAttentionClassification';
import { base44 } from '@/api/base44Client';

export default function ThematicFindingPanel({
  proposal,
  evidence,
  finding,
  responses,
  testItems,
  user,
  onClose,
  onApprove,
  onReject,
  onEdit,
  onNavigateToResponse,
  onRefresh,
}) {
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editNote, setEditNote] = useState('');
  const [editFields, setEditFields] = useState({});
  const [editSaving, setEditSaving] = useState(false);

  if (!proposal && !finding) return null;

  const alerts = parseAlerts(proposal?.specific_alerts);
  const supportingEvidence = evidence?.filter(e => e.evidence_type === 'Supporting') || [];
  const contradictingEvidence = evidence?.filter(e => e.evidence_type === 'Contradicting') || [];
  const qualifyingEvidence = evidence?.filter(e => e.evidence_type === 'Qualifying') || [];
  const isReviewed = finding && finding.review_status !== 'Draft';
  const isApprovedFinding = finding && ['Approved', 'Edited', 'ManuallyAdded'].includes(finding.review_status);
  const confLabel = CONFIDENCE_LABELS[proposal?.confidence_label] || '';

  const openEdit = () => {
    setEditFields({
      final_observation_text: finding?.final_observation_text || finding?.observation_text || proposal?.observation_text || '',
      final_theme_text: finding?.final_theme_text || finding?.theme_text || proposal?.theme_text || '',
      final_integrative_hypothesis: finding?.final_integrative_hypothesis || finding?.integrative_hypothesis || proposal?.integrative_hypothesis || '',
      final_confidence: finding?.final_confidence || finding?.confidence || proposal?.confidence_label || 'Medium',
    });
    setEditNote('');
    setEditMode(true);
  };

  const handleSaveEdit = async () => {
    if (!finding?.id) return;
    setEditSaving(true);
    await base44.entities.ThematicFinding.update(finding.id, {
      ...editFields,
      review_status: 'Edited',
      professional_reason: editNote.trim() || finding.professional_reason || null,
      reviewed_by_user_id: user?.id || finding.reviewed_by_user_id,
      reviewed_at: new Date().toISOString(),
      audit_notes: `נערך ב-${new Date().toLocaleString('he-IL')}${editNote ? `: ${editNote}` : ''}`,
    });
    setEditSaving(false);
    setEditMode(false);
    onRefresh?.();
  };

  const buildResponse = (ev) => {
    const item = testItems?.find(ti => ti.item_number === ev.item_number);
    const resp = responses?.find(r => r.item_number === ev.item_number);
    return { item, resp };
  };

  const handleReject = () => {
    if (!rejectReason.trim()) return;
    onReject?.(rejectReason);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-end bg-black/30" onClick={onClose}>
      <div
        className="w-full max-w-2xl h-full bg-background shadow-2xl overflow-y-auto flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-background border-b border-border px-5 py-4 flex items-start justify-between z-10">
          <div className="flex-1 min-w-0 ml-3">
            <p className="text-xs text-muted-foreground mb-0.5">פרטי תמה</p>
            <h2 className="text-base font-bold text-foreground leading-snug">
              {finding?.theme_name || proposal?.title || '—'}
            </h2>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground mt-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 px-5 py-4 space-y-5">
          {/* Status + confidence */}
          <div className="flex flex-wrap gap-2">
            {proposal?.attention_classification && !isReviewed && (
              <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground">
                {proposal.attention_classification === 'QuickApproval' ? 'אישור מהיר' :
                  proposal.attention_classification === 'NeedsReview' ? 'דורש עיון' : 'דורש הכרעה'}
              </span>
            )}
            {isReviewed && (
              <span className="text-xs px-2 py-1 rounded-full bg-primary/10 text-primary">
                {finding.review_status}
              </span>
            )}
            {confLabel && (
              <span className="text-xs px-2 py-1 rounded-full border border-border text-muted-foreground">
                ביטחון: {confLabel}
              </span>
            )}
          </div>

          {/* Three layers — editable when in editMode */}
          {editMode ? (
            <div className="space-y-3">
              <EditableLayer
                label="תצפית"
                color="blue"
                value={editFields.final_observation_text}
                onChange={v => setEditFields(f => ({ ...f, final_observation_text: v }))}
              />
              <EditableLayer
                label="תמה"
                color="indigo"
                value={editFields.final_theme_text}
                onChange={v => setEditFields(f => ({ ...f, final_theme_text: v }))}
              />
              <EditableLayer
                label="השערה אינטגרטיבית"
                color="violet"
                value={editFields.final_integrative_hypothesis}
                onChange={v => setEditFields(f => ({ ...f, final_integrative_hypothesis: v }))}
              />
              <div>
                <p className="text-xs text-muted-foreground mb-1">רמת ביטחון</p>
                <Select value={editFields.final_confidence} onValueChange={v => setEditFields(f => ({ ...f, final_confidence: v }))}>
                  <SelectTrigger className="w-40 h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="High">גבוהה</SelectItem>
                    <SelectItem value="Medium">בינונית</SelectItem>
                    <SelectItem value="Low">נמוכה</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">הערת עריכה מקצועית (אופציונלי)</p>
                <textarea
                  className="w-full h-12 px-3 py-2 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={editNote}
                  onChange={e => setEditNote(e.target.value)}
                  placeholder="הוסף הערה אופציונלית לגבי השינוי..."
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="gap-1.5" onClick={handleSaveEdit} disabled={editSaving}>
                  {editSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  שמור עריכה
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditMode(false)} disabled={editSaving}>ביטול</Button>
              </div>
            </div>
          ) : (
            <>
              <LayerSection
                label="תצפית"
                helper="מה מופיע בפועל בתשובות, ללא פרשנות רחבה."
                text={finding?.final_observation_text || finding?.observation_text || proposal?.observation_text}
                color="blue"
              />
              <LayerSection
                label="תמה"
                helper="דפוס המחבר מספר תצפיות או תשובות."
                text={finding?.final_theme_text || finding?.theme_text || proposal?.theme_text}
                color="indigo"
              />
              <LayerSection
                label="השערה אינטגרטיבית"
                helper="פרשנות מקצועית זהירה של משמעות הדפוס."
                text={finding?.final_integrative_hypothesis || finding?.integrative_hypothesis || proposal?.integrative_hypothesis}
                color="violet"
              />
            </>
          )}

          {/* System explanation */}
          {proposal?.system_explanation && (
            <div className="bg-muted/30 rounded-lg p-3">
              <p className="text-xs font-semibold text-muted-foreground mb-1">הסבר המערכת</p>
              <p className="text-sm text-foreground leading-relaxed">{proposal.system_explanation}</p>
            </div>
          )}

          {/* Evidence sections */}
          {supportingEvidence.length > 0 && (
            <EvidenceGroup
              label="ראיות תומכות"
              color="green"
              items={supportingEvidence}
              buildResponse={buildResponse}
              onNavigate={onNavigateToResponse}
            />
          )}
          {contradictingEvidence.length > 0 && (
            <EvidenceGroup
              label="ראיות סותרות"
              color="red"
              items={contradictingEvidence}
              buildResponse={buildResponse}
              onNavigate={onNavigateToResponse}
            />
          )}
          {qualifyingEvidence.length > 0 && (
            <EvidenceGroup
              label="ראיות מסייגות"
              color="amber"
              items={qualifyingEvidence}
              buildResponse={buildResponse}
              onNavigate={onNavigateToResponse}
            />
          )}

          {/* Evidence checked indicators */}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className={`px-2 py-0.5 rounded-full border ${
              proposal?.contradicting_evidence_checked !== 'NotChecked'
                ? 'border-green-300 text-green-700 bg-green-50'
                : 'border-amber-300 text-amber-700 bg-amber-50'
            }`}>
              ראיות סותרות: {
                proposal?.contradicting_evidence_checked === 'Checked_None_Found' ? 'נבדק — לא נמצאו' :
                proposal?.contradicting_evidence_checked === 'Checked_Found' ? 'נמצאו' : 'לא נבדק'
              }
            </span>
            <span className={`px-2 py-0.5 rounded-full border ${
              proposal?.qualifying_evidence_checked !== 'NotChecked'
                ? 'border-green-300 text-green-700 bg-green-50'
                : 'border-amber-300 text-amber-700 bg-amber-50'
            }`}>
              ראיות מסייגות: {
                proposal?.qualifying_evidence_checked === 'Checked_None_Found' ? 'נבדק — לא נמצאו' :
                proposal?.qualifying_evidence_checked === 'Checked_Found' ? 'נמצאו' : 'לא נבדק'
              }
            </span>
          </div>

          {/* Specific alerts — only when concrete issues exist */}
          {alerts.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">התראות ספציפיות</p>
              {alerts.map(code => (
                <div key={code} className="flex gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{ALERT_LABELS[code] || code}</span>
                </div>
              ))}
            </div>
          )}

          {/* Professional review record */}
          {isReviewed && (
            <div className="bg-muted/30 rounded-lg p-3 text-sm">
              <p className="text-xs font-semibold text-muted-foreground mb-1">היסטוריית בקרה</p>
              <p className="text-foreground">
                סטטוס: <strong>{finding.review_status}</strong>
                {finding.reviewed_at && ` • ${new Date(finding.reviewed_at).toLocaleDateString('he-IL')}`}
              </p>
              {finding.professional_reason && (
                <p className="text-muted-foreground mt-1">נימוק: {finding.professional_reason}</p>
              )}
              {finding.initial_thematic_proposal_id && (
                <p className="text-xs text-muted-foreground mt-1">
                  הצעה מקורית שמורה: {finding.initial_thematic_proposal_id.slice(0, 8)}...
                </p>
              )}
            </div>
          )}
        </div>

        {/* Action footer */}
        {isApprovedFinding && !editMode && (
          <div className="sticky bottom-0 bg-background border-t border-border px-5 py-4">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={openEdit}>
              <Edit3 className="w-3.5 h-3.5" />
              עריכת הממצא
            </Button>
          </div>
        )}

        {!isReviewed && (
          <div className="sticky bottom-0 bg-background border-t border-border px-5 py-4 space-y-3">
            {showRejectForm ? (
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">נימוק לדחיית התמה *</label>
                <textarea
                  className="w-full h-16 px-3 py-2 rounded border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  placeholder="הזן נימוק מקצועי לדחייה..."
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="bg-destructive hover:bg-destructive/90 gap-1.5"
                    onClick={handleReject}
                    disabled={!rejectReason.trim()}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    אשר דחייה
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setShowRejectForm(false)}>ביטול</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {proposal?.attention_classification === 'QuickApproval' && (
                  <Button size="sm" className="gap-1.5 bg-green-700 hover:bg-green-800" onClick={onApprove}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    אישור ההצעה
                  </Button>
                )}
                <Button size="sm" variant="outline" className="gap-1.5" onClick={onEdit}>
                  <Edit3 className="w-3.5 h-3.5" />
                  עריכת ההצעה
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-destructive border-destructive/40"
                  onClick={() => setShowRejectForm(true)}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  דחיית ההצעה
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function LayerSection({ label, helper, text, color }) {
  if (!text) return null;
  const colorMap = {
    blue:   'bg-blue-50 border-blue-200 text-blue-800',
    indigo: 'bg-indigo-50 border-indigo-200 text-indigo-800',
    violet: 'bg-violet-50 border-violet-200 text-violet-800',
  };
  return (
    <div className={`rounded-lg border p-3 ${colorMap[color] || ''}`}>
      <div className="flex items-baseline gap-2 mb-1">
        <p className="text-xs font-bold">{label}</p>
        <p className="text-[10px] opacity-70">{helper}</p>
      </div>
      <p className="text-sm leading-relaxed text-foreground">{text}</p>
    </div>
  );
}

function EditableLayer({ label, value, onChange, color }) {
  const colorMap = {
    blue:   'border-blue-200 bg-blue-50/50',
    indigo: 'border-indigo-200 bg-indigo-50/50',
    violet: 'border-violet-200 bg-violet-50/50',
  };
  return (
    <div className={`rounded-lg border p-3 ${colorMap[color] || ''}`}>
      <p className="text-xs font-bold mb-1">{label}</p>
      <textarea
        className="w-full h-20 px-2 py-1.5 rounded border border-input bg-white text-sm focus:outline-none focus:ring-1 focus:ring-ring"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}

function EvidenceGroup({ label, color, items, buildResponse, onNavigate }) {
  const colorMap = {
    green: 'text-green-700',
    red:   'text-red-700',
    amber: 'text-amber-700',
  };
  return (
    <div>
      <p className={`text-xs font-semibold mb-2 ${colorMap[color]}`}>{label} ({items.length})</p>
      <div className="space-y-2">
        {items.map((ev, i) => {
          const { item, resp } = buildResponse(ev);
          return (
            <div key={i} className="bg-card border border-border rounded-lg p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-xs font-bold text-primary">#{ev.item_number}</span>
                    {item && <span className="text-xs text-muted-foreground">{item.sentence_stem}</span>}
                  </div>
                  <p className="text-foreground leading-relaxed">{resp?.response_text || '—'}</p>
                  <p className="text-xs text-muted-foreground mt-1.5 bg-muted/30 px-2 py-1 rounded italic">
                    "{ev.quoted_text}"
                  </p>
                  {!ev.quote_validated && (
                    <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      ציטוט לא אומת מול התגובה
                    </p>
                  )}
                  {ev.evidence_explanation && (
                    <p className="text-xs text-muted-foreground mt-1">{ev.evidence_explanation}</p>
                  )}
                </div>
                {onNavigate && (
                  <button
                    className="text-muted-foreground hover:text-foreground flex-shrink-0"
                    onClick={() => onNavigate(ev.item_number)}
                    title="עבור לתשובה המקורית"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}