/**
 * Focused step-through workflow for completing items without a final Professional decision.
 * Opens as an overlay on top of the scoring page.
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { X, ChevronRight, ChevronLeft, Loader2, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScoreLabel, FocusLabel, ConfidenceLabel } from './ScoreLabel';
import { hasValidProposal, getUnresolvedReason } from '@/lib/unresolvedScoring';
import { calculateQuantitativeScore } from '@/lib/quantitativeScoring';

const SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
const FOCUS_OPTIONS = ['P', 'O', 'S', 'NotApplicable'];

export default function UnresolvedItemWorkflow({ items, scoringByItem, reviewByItem, responseByItem, testItemsMap, user, assessmentId, onClose, onSuccess }) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState('');
  const [focus, setFocus] = useState('NotApplicable');
  const [pathology, setPathology] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const total = items.length;
  const ti = items[index];

  if (!ti) return null;

  const sc = scoringByItem[ti.item_number];
  const rv = reviewByItem[ti.item_number];
  const resp = responseByItem[ti.item_number];
  const normalizedText = String(resp?.response_text ?? '').trim();
  const isBlank = normalizedText.length === 0;
  const hasProposal = hasValidProposal(sc, isBlank);
  const unresolvedReason = getUnresolvedReason(sc, isBlank);
  const catNum = Number(ti?.category_number);
  const showFocus = catNum === 1 || catNum === 2;

  // Determine if a reason is required
  const proposalScore = hasProposal ? sc.proposed_score : null;
  const proposalFocus = hasProposal ? (sc.focus_code || 'NotApplicable') : 'NotApplicable';
  const proposalPathology = hasProposal ? (sc.pathology_flag || false) : false;

  const scoreChanged = score && score !== proposalScore;
  const focusChanged = showFocus && focus !== 'NotApplicable' && focus !== proposalFocus;
  const pathologyChanged = pathology !== proposalPathology;

  const moveTo = (nextIndex) => {
    setScore('');
    setFocus('NotApplicable');
    setPathology(false);
    setReason('');
    setError('');
    setIndex(nextIndex);
  };

  const handleSave = async (andClose = false) => {
    const finalScore = score || proposalScore;
    if (!finalScore) { setError('יש לבחור ציון.'); return; }
    // Reason is optional — never blocks saving

    setSaving(true);
    setError('');

    // Determine save mode
    const isHumanOnly = !hasProposal;
    const isOverride = hasProposal && (scoreChanged || focusChanged || pathologyChanged);
    const isAccept = hasProposal && !scoreChanged && !focusChanged && !pathologyChanged;

    const reviewStatus = isAccept ? 'Accepted' : isHumanOnly ? 'HumanDecisionRequired' : 'Overridden';

    const data = {
      assessment_id: assessmentId,
      response_id: resp?.id || sc?.response_id || '',
      ai_scoring_id: sc?.id || '',
      item_number: ti.item_number,
      review_status: reviewStatus,
      final_score: finalScore,
      final_focus_code: showFocus ? focus : 'NotApplicable',
      final_pathology_flag: pathology,
      reviewer_reason: reason.trim() || null,
      reviewed_by: user?.id,
      reviewed_at: new Date().toISOString(),
      attention_classification: 'RequiresDecision',
    };

    if (rv?.id) {
      await base44.entities.ScoringReview.update(rv.id, data);
    } else {
      await base44.entities.ScoringReview.create(data);
    }

    // Recalculate quantitative profile
    try { await calculateQuantitativeScore(assessmentId); } catch { /* non-critical */ }

    setSaving(false);

    if (andClose) {
      onSuccess();
    } else if (index < total - 1) {
      moveTo(index + 1);
    } else {
      onSuccess();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-card rounded-xl shadow-2xl border border-border w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground">השלמת פריטים ללא ציון</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              פריט {index + 1} מתוך {total} פריטים להשלמה
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>

        {/* Progress bar */}
        <div className="h-1 bg-muted">
          <div className="h-1 bg-primary transition-all" style={{ width: `${((index) / total) * 100}%` }} />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Unresolved reason badge */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              {unresolvedReason}
            </span>
            <span className="text-xs text-muted-foreground font-mono">פריט #{ti.item_number} · קטגוריה {catNum}</span>
          </div>

          {/* Sentence stem */}
          <div>
            <p className="text-xs text-muted-foreground mb-1">תחילית המשפט</p>
            <p className="text-sm text-foreground font-medium leading-snug">{ti.sentence_stem || '—'}</p>
          </div>

          {/* Response */}
          <div>
            <p className="text-xs text-muted-foreground mb-1">תשובת הנבדק</p>
            {isBlank ? (
              <span className="text-sm text-amber-600 italic">ריק (אין תגובה)</span>
            ) : (
              <p className="text-sm text-foreground bg-muted/30 rounded p-2 leading-relaxed">{normalizedText}</p>
            )}
          </div>

          {/* System proposal (if exists) */}
          {hasProposal && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-xs font-semibold text-blue-800 mb-2">הצעת המערכת</p>
              <div className="flex flex-wrap gap-3 items-center">
                <ScoreLabel score={sc.proposed_score} />
                {showFocus && <FocusLabel focus={sc.focus_code} />}
                <ConfidenceLabel confidence={sc.confidence} />
                {sc.requires_human_review && (
                  <span className="flex items-center gap-1 text-xs text-amber-700">
                    <AlertTriangle className="w-3 h-3" /> נדרשת בדיקה
                  </span>
                )}
              </div>
              {sc.explanation && (
                <p className="text-xs text-blue-700 mt-2 leading-snug">{sc.explanation}</p>
              )}
              {sc.evidence_quote && (
                <p className="text-xs text-blue-600 font-mono mt-1 italic">"{sc.evidence_quote}"</p>
              )}
            </div>
          )}

          {/* Decision fields */}
          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold text-foreground mb-3">
              {hasProposal ? 'בדיקה ועריכת ציון' : 'הזנת ציון ידני'}
            </p>
            <div className="flex flex-wrap gap-3 items-end">
              <div>
                <p className="text-xs text-muted-foreground mb-1">ציון סופי</p>
                <Select value={score || proposalScore || ''} onValueChange={setScore}>
                  <SelectTrigger className="w-28 h-9 text-sm">
                    <SelectValue placeholder="בחר ציון" />
                  </SelectTrigger>
                  <SelectContent>
                    {SCORES.map(s => (
                      <SelectItem key={s} value={s}>
                        {s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {showFocus && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">פוקוס P/O/S</p>
                  <Select value={focus !== 'NotApplicable' ? focus : (proposalFocus || 'NotApplicable')} onValueChange={setFocus}>
                    <SelectTrigger className="w-32 h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FOCUS_OPTIONS.map(f => (
                        <SelectItem key={f} value={f}>{f === 'NotApplicable' ? 'לא רלוונטי' : f}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground mb-1">דגל פתולוגיה</p>
                <button
                  onClick={() => setPathology(!pathology)}
                  className={`h-9 px-3 rounded border text-xs font-medium transition-colors ${pathology ? 'bg-red-100 text-red-700 border-red-300' : 'bg-card text-muted-foreground border-border'}`}
                >
                  {pathology ? 'כן' : 'לא'}
                </button>
              </div>
            </div>

            {/* Reason field — shown when required */}
            <div className="mt-3">
              <p className="text-xs text-muted-foreground mb-1">נימוק להכרעת המעריך (אופציונלי)</p>
              <textarea
                rows={2}
                className="w-full px-2 py-1.5 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="הערת המעריך (אופציונלי)..."
              />
            </div>

            {error && (
              <p className="text-xs text-destructive mt-1">{error}</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3 flex items-center justify-between gap-2 bg-muted/20">
          <div className="flex items-center gap-2">
            <button
              disabled={index === 0}
              onClick={() => moveTo(index - 1)}
              className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-30 flex items-center gap-1"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              הקודם
            </button>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="text-xs h-8"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              שמירה וחזרה למסך הציינון
            </Button>
            <Button
              size="sm"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="text-xs h-8 gap-1"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              {index < total - 1 ? 'שמירה ומעבר לפריט הבא' : 'שמירה וסיום'}
              {index < total - 1 && <ChevronLeft className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}