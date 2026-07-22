/**
 * Single thematic proposal card with three-layer display and professional review actions.
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, CheckCircle2, XCircle, Edit3, AlertTriangle, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ALERT_LABELS, CONFIDENCE_LABELS, parseAlerts } from '@/lib/thematicAttentionClassification';

const ATTENTION_STYLES = {
  QuickApproval:    { bg: 'bg-green-50 border-green-200',  badge: 'bg-green-100 text-green-800',  label: 'אישור מהיר' },
  NeedsReview:      { bg: 'bg-amber-50 border-amber-200',  badge: 'bg-amber-100 text-amber-800',  label: 'דורש עיון' },
  RequiresDecision: { bg: 'bg-red-50 border-red-200',      badge: 'bg-red-100 text-red-800',      label: 'דורש הכרעה' },
  Approved:         { bg: 'bg-blue-50 border-blue-200',    badge: 'bg-blue-100 text-blue-800',    label: 'אושר' },
  Edited:           { bg: 'bg-indigo-50 border-indigo-200',badge: 'bg-indigo-100 text-indigo-800',label: 'נערך' },
  Rejected:         { bg: 'bg-gray-50 border-gray-200',    badge: 'bg-gray-100 text-gray-700',    label: 'נדחה' },
  ManuallyAdded:    { bg: 'bg-purple-50 border-purple-200',badge: 'bg-purple-100 text-purple-800',label: 'נוסף על ידי המעריך' },
};

export default function ThematicProposalCard({
  proposal,
  evidence,
  finding,
  onApprove,
  onReject,
  onEdit,
  onOpenDetail,
  isApproving,
}) {
  const [expanded, setExpanded] = useState(false);

  const attentionClass = finding?.review_status
    ? (ATTENTION_STYLES[finding.review_status] || ATTENTION_STYLES.Approved)
    : (ATTENTION_STYLES[proposal?.attention_classification] || ATTENTION_STYLES.NeedsReview);

  const alerts = parseAlerts(proposal?.specific_alerts);
  const supportingEvidence = evidence?.filter(e => e.evidence_type === 'Supporting') || [];
  const contradictingEvidence = evidence?.filter(e => e.evidence_type === 'Contradicting') || [];
  const qualifyingEvidence = evidence?.filter(e => e.evidence_type === 'Qualifying') || [];
  const isReviewed = !!finding;
  const canApprove = !isReviewed && proposal?.attention_classification === 'QuickApproval';
  const confLabel = CONFIDENCE_LABELS[proposal?.confidence_label] || proposal?.confidence_label || '';

  return (
    <div className={`border rounded-lg overflow-hidden mb-3 ${attentionClass.bg}`}>
      {/* Header row */}
      <div className="flex items-start gap-2 px-4 py-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${attentionClass.badge}`}>
              {attentionClass.label}
            </span>
            {confLabel && (
              <span className="text-[11px] text-muted-foreground border border-border bg-card px-2 py-0.5 rounded-full">
                ביטחון: {confLabel}
              </span>
            )}
            {alerts.length > 0 && (
              <span className="text-[11px] text-amber-700 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {alerts.length} התראה{alerts.length > 1 ? 'ות' : ''}
              </span>
            )}
          </div>
          <p className="text-sm font-semibold text-foreground leading-snug">
            {finding?.theme_name || proposal?.title || '—'}
          </p>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          {!isReviewed && (
            <>
              {canApprove && (
                <Button
                  size="sm"
                  className="h-7 text-xs gap-1 bg-green-700 hover:bg-green-800"
                  onClick={onApprove}
                  disabled={isApproving}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  אשר
                </Button>
              )}
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onEdit}>
                <Edit3 className="w-3 h-3" />
                ערוך
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1 text-destructive border-destructive/30"
                onClick={onReject}
              >
                <XCircle className="w-3 h-3" />
                דחה
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={onOpenDetail}>
            <Eye className="w-3 h-3" />
          </Button>
          <button
            onClick={() => setExpanded(p => !p)}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground rounded"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Three-layer content */}
      {expanded && (
        <div className="border-t border-current/10 px-4 py-3 space-y-3 bg-white/60">
          {/* Layer 1: Observation */}
          <Layer
            label="תצפית"
            helper="מה מופיע בפועל בתשובות, ללא פרשנות רחבה."
            text={finding?.final_observation_text || proposal?.observation_text}
            layerColor="text-blue-800"
          />

          {/* Layer 2: Theme */}
          <Layer
            label="תמה"
            helper="דפוס המחבר מספר תצפיות או תשובות."
            text={finding?.final_theme_text || proposal?.theme_text}
            layerColor="text-indigo-800"
          />

          {/* Layer 3: Integrative hypothesis */}
          <Layer
            label="השערה אינטגרטיבית"
            helper="פרשנות מקצועית זהירה של משמעות הדפוס."
            text={finding?.final_integrative_hypothesis || proposal?.integrative_hypothesis}
            layerColor="text-violet-800"
          />

          {/* System explanation */}
          {proposal?.system_explanation && (
            <div className="text-xs">
              <p className="text-muted-foreground font-medium mb-0.5">הסבר המערכת:</p>
              <p className="text-foreground">{proposal.system_explanation}</p>
            </div>
          )}

          {/* Evidence summary */}
          <div className="text-xs space-y-1">
            {supportingEvidence.length > 0 && (
              <div>
                <span className="text-green-700 font-medium">ראיות תומכות ({supportingEvidence.length}):</span>
                {supportingEvidence.map((ev, i) => (
                  <div key={i} className="mr-2 mt-0.5 text-foreground">
                    <span className="text-muted-foreground">פריט {ev.item_number}: </span>
                    <span className="italic">"{ev.quoted_text}"</span>
                    {!ev.quote_validated && (
                      <span className="text-destructive mr-1">(לא אומת)</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {contradictingEvidence.length > 0 && (
              <div>
                <span className="text-red-700 font-medium">ראיות סותרות ({contradictingEvidence.length}):</span>
                {contradictingEvidence.map((ev, i) => (
                  <div key={i} className="mr-2 mt-0.5 text-foreground">
                    <span className="text-muted-foreground">פריט {ev.item_number}: </span>
                    <span className="italic">"{ev.quoted_text}"</span>
                  </div>
                ))}
              </div>
            )}
            {qualifyingEvidence.length > 0 && (
              <div>
                <span className="text-amber-700 font-medium">ראיות מסייגות ({qualifyingEvidence.length}):</span>
                {qualifyingEvidence.map((ev, i) => (
                  <div key={i} className="mr-2 mt-0.5 text-foreground">
                    <span className="text-muted-foreground">פריט {ev.item_number}: </span>
                    <span className="italic">"{ev.quoted_text}"</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Specific alerts — only when concrete issues exist */}
          {alerts.length > 0 && (
            <div className="space-y-1">
              {alerts.map(code => (
                <div key={code} className="flex gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                  <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                  {ALERT_LABELS[code] || code}
                </div>
              ))}
            </div>
          )}

          {/* Professional review record */}
          {finding && finding.review_status !== 'Draft' && (
            <div className="text-xs text-muted-foreground border-t border-border/50 pt-2 mt-1">
              בקרה: {finding.review_status} •{' '}
              {finding.reviewed_at ? new Date(finding.reviewed_at).toLocaleDateString('he-IL') : '—'}
              {finding.professional_reason && (
                <span className="block mt-0.5">נימוק: {finding.professional_reason}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Layer({ label, helper, text, layerColor }) {
  if (!text) return null;
  return (
    <div>
      <p className={`text-xs font-semibold mb-0.5 ${layerColor}`}>{label}</p>
      <p className="text-[10px] text-muted-foreground mb-1">{helper}</p>
      <p className="text-sm text-foreground leading-relaxed">{text}</p>
    </div>
  );
}