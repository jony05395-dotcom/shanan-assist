/**
 * Single row in the scoring review table.
 * Every item can be opened for review/edit. 
 * Items with no final score show "הזנת ציון ידני" (primary).
 * Items with a valid final score show "בדיקה ועריכת ציון" (secondary).
 * Reason is required only when changing a proposal or entering a new manual score.
 * HumanOnly decisions are stored as HumanDecisionRequired, not Overridden.
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { ChevronDown, ChevronUp, CheckCircle2, Edit3, AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScoreLabel, FocusLabel, ConfidenceLabel, ReviewStatusLabel } from './ScoreLabel';
import { hasValidFinalDecision, hasValidProposal, getUnresolvedReason } from '@/lib/unresolvedScoring';
import { calculateQuantitativeScore } from '@/lib/quantitativeScoring';

const SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
const FOCUS_OPTIONS = ['P', 'O', 'S', 'NotApplicable'];

function detectErrorType(msg) {
  if (!msg) return 'unknown';
  if (/rate.?limit|429/i.test(msg)) return 'rate_limit';
  if (/timeout|timed.?out/i.test(msg)) return 'timeout';
  if (/5\d\d|server.?error/i.test(msg)) return 'server_error';
  if (/JSON|פרסר/i.test(msg)) return 'json_parse';
  if (/NONBLANK_GOT_R1|BLANK_GOT_NONR1|CAT.*FOCUS|INVARIANT/i.test(msg)) return 'invariant_violation';
  if (/integrations.?limit|upgrade/i.test(msg)) return 'credit_limit';
  return 'unknown';
}

const ERROR_TYPE_LABELS = {
  rate_limit: 'הגבלת קצב (429)',
  timeout: 'תפוגת זמן',
  server_error: 'שגיאת שרת (5xx)',
  json_parse: 'JSON לא תקני',
  schema_validation: 'אימות סכמה',
  invariant_violation: 'הפרת חוק ציינון',
  credit_limit: 'מגבלת אינטגרציות חודשית',
  unknown: 'שגיאה לא ידועה',
};

export default function ReviewRow({ scoring, review, testItem, response, user, onItemUpdated, onRerun }) {
  const [expanded, setExpanded] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [finalScore, setFinalScore] = useState('');
  const [finalFocus, setFinalFocus] = useState('NotApplicable');
  const [finalPathology, setFinalPathology] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const catNum = Number(testItem?.category_number);
  const showFocus = catNum === 1 || catNum === 2;

  const normalizedResponseText = String(response?.response_text ?? '').trim();
  const isBlankByText = normalizedResponseText.length === 0;

  const isFailed = scoring?.status === 'Failed';
  const hasConflict = scoring?.status !== 'Failed' && (
    (!isBlankByText && scoring?.proposed_score === 'R1') ||
    (isBlankByText && scoring?.proposed_score && scoring.proposed_score !== 'R1')
  );
  const conflictType = !isBlankByText && scoring?.proposed_score === 'R1'
    ? 'NONBLANK_GOT_R1'
    : isBlankByText && scoring?.proposed_score !== 'R1'
    ? 'BLANK_GOT_NONR1'
    : null;

  const hasDecision = hasValidFinalDecision(review);
  const hasProposal = hasValidProposal(scoring, isBlankByText);
  const isDeterministic = scoring?.model_name === 'deterministic';
  const isAutoAcceptedBlank = isDeterministic && review?.review_status === 'Accepted' && isBlankByText;
  const unresolvedReason = !hasDecision ? getUnresolvedReason(scoring, isBlankByText) : null;

  // Proposal values for "accept as-is" comparison
  const proposalScore = hasProposal ? scoring.proposed_score : null;
  const proposalFocus = hasProposal ? (scoring.focus_code || 'NotApplicable') : 'NotApplicable';
  const proposalPathology = hasProposal ? (scoring.pathology_flag || false) : false;

  const effectiveScore = finalScore || proposalScore || '';
  const effectiveFocus = finalFocus !== 'NotApplicable' ? finalFocus : proposalFocus;
  const scoreChanged = finalScore && finalScore !== proposalScore;
  const focusChanged = showFocus && finalFocus !== 'NotApplicable' && finalFocus !== proposalFocus;
  const pathologyChanged = finalPathology !== proposalPathology;

  const openEdit = () => {
    setFinalScore(review?.final_score || proposalScore || '');
    setFinalFocus(review?.final_focus_code || proposalFocus || 'NotApplicable');
    setFinalPathology(review?.final_pathology_flag || proposalPathology || false);
    setReason('');
    setFormError('');
    setEditMode(true);
  };

  const handleAccept = async () => {
    if (!hasProposal) return;
    setSaving(true);
    const data = {
      assessment_id: scoring.assessment_id,
      response_id: scoring.response_id,
      ai_scoring_id: scoring.id,
      item_number: scoring.item_number,
      review_status: 'Accepted',
      final_score: scoring.proposed_score,
      final_focus_code: scoring.focus_code || 'NotApplicable',
      final_pathology_flag: scoring.pathology_flag || false,
      reviewed_by: user?.id,
      reviewed_at: new Date().toISOString(),
    };
    let savedReview;
    if (review?.id) {
      savedReview = await base44.entities.ScoringReview.update(review.id, data);
    } else {
      savedReview = await base44.entities.ScoringReview.create(data);
    }
    try { await calculateQuantitativeScore(scoring.assessment_id); } catch { /* non-critical */ }
    setSaving(false);
    onItemUpdated(savedReview);
  };

  const handleSaveEdit = async () => {
    if (!effectiveScore) { setFormError('יש לבחור ציון.'); return; }
    // Reason is optional — never blocks saving
    setSaving(true);
    setFormError('');

    const scoreActuallyChanged = effectiveScore !== proposalScore;
    const isHumanOnly = !hasProposal;
    const isAccept = hasProposal && !scoreActuallyChanged && !focusChanged && !pathologyChanged;
    const reviewStatus = isAccept ? 'Accepted' : isHumanOnly ? 'HumanDecisionRequired' : 'Overridden';

    const data = {
      assessment_id: scoring?.assessment_id || review?.assessment_id,
      response_id: scoring?.response_id || response?.id || '',
      ai_scoring_id: scoring?.id || '',
      item_number: testItem.item_number,
      review_status: reviewStatus,
      final_score: effectiveScore,
      final_focus_code: showFocus ? effectiveFocus : 'NotApplicable',
      final_pathology_flag: finalPathology,
      reviewer_reason: reason.trim() || null,
      reviewed_by: user?.id,
      reviewed_at: new Date().toISOString(),
    };
    let savedReview;
    if (review?.id) {
      savedReview = await base44.entities.ScoringReview.update(review.id, data);
    } else {
      savedReview = await base44.entities.ScoringReview.create(data);
    }
    try { await calculateQuantitativeScore(data.assessment_id); } catch { /* non-critical */ }
    setSaving(false);
    setEditMode(false);
    onItemUpdated(savedReview);
  };

  return (
    <>
      <tr className={`border-b border-border hover:bg-muted/20 transition-colors ${scoring?.pathology_flag ? 'bg-red-50/30' : ''}`}>
        {/* Item # */}
        <td className="px-3 py-2.5 font-mono text-sm font-bold text-primary">
          #{testItem?.item_number}
          {isDeterministic && <span className="block text-[10px] text-amber-600 font-normal">ריק</span>}
        </td>

        {/* Stem */}
        <td className="px-3 py-2.5 text-xs text-muted-foreground max-w-[160px] leading-snug">
          {testItem?.sentence_stem || '—'}
        </td>

        {/* Response */}
        <td className="px-3 py-2.5 text-sm text-foreground max-w-[180px]">
          {isBlankByText ? (
            <span className="text-xs text-amber-600 italic">ריק</span>
          ) : (
            <span className="line-clamp-2">{normalizedResponseText}</span>
          )}
        </td>

        {/* Category */}
        <td className="px-3 py-2.5 text-xs text-center text-muted-foreground">{catNum}</td>

        {/* AI Score */}
        <td className="px-3 py-2.5">
          {hasConflict ? (
            <div className="flex flex-col gap-1">
              <ScoreLabel score={scoring?.proposed_score} />
              <span className="text-[10px] text-destructive font-semibold">⚠ {getUnresolvedReason(scoring, isBlankByText)}</span>
            </div>
          ) : isFailed ? (
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-destructive font-medium">כשל טכני</span>
              <span className="text-[10px] text-muted-foreground">{ERROR_TYPE_LABELS[detectErrorType(scoring?.error_message)]}</span>
            </div>
          ) : !hasProposal ? (
            <span className="text-[11px] text-muted-foreground italic">אין הצעה</span>
          ) : (
            <div className="flex flex-col gap-1">
              <ScoreLabel score={scoring?.proposed_score} />
              {showFocus && <FocusLabel focus={scoring?.focus_code} />}
            </div>
          )}
        </td>

        {/* Confidence */}
        <td className="px-3 py-2.5">
          <ConfidenceLabel confidence={scoring?.confidence} />
          {scoring?.requires_human_review && (
            <span title="נדרשת בדיקה אנושית">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-1" />
            </span>
          )}
        </td>

        {/* Review status */}
        <td className="px-3 py-2.5">
          {hasDecision ? (
            <div className="flex flex-col gap-1">
              <ReviewStatusLabel status={review.review_status === 'HumanDecisionRequired' ? 'Overridden' : review.review_status} />
              {isAutoAcceptedBlank && (
                <span className="text-[10px] text-muted-foreground leading-tight">אושר אוטומטית – ריק</span>
              )}
              {(review.review_status === 'Overridden' || review.review_status === 'HumanDecisionRequired') && (
                <ScoreLabel score={review.final_score} />
              )}
            </div>
          ) : unresolvedReason ? (
            <span className="text-[11px] text-amber-400/80">{unresolvedReason}</span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>

        {/* Actions */}
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            {!editMode && !hasDecision && (
              /* No final decision → primary action: manual entry */
              <Button
                size="sm"
                variant="default"
                className="h-7 text-xs gap-1"
                onClick={openEdit}
              >
                <Edit3 className="w-3 h-3" />
                הזנת ציון ידני
              </Button>
            )}
            {!editMode && hasDecision && !hasProposal && (
              /* Has decision but no proposal (human-only) → secondary edit */
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={openEdit}>
                <Edit3 className="w-3 h-3" />
                בדיקה ועריכת ציון
              </Button>
            )}
            {!editMode && hasProposal && !hasDecision && (
              /* Has proposal but no decision → accept or edit */
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1 text-green-700 border-green-300"
                  onClick={handleAccept}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                  אשר
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={openEdit}>
                  <Edit3 className="w-3 h-3" />
                  עדכן
                </Button>
              </>
            )}
            {!editMode && hasDecision && hasProposal && (
              /* Already decided with a proposal → secondary edit */
              <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-muted-foreground" onClick={openEdit}>
                <Edit3 className="w-3 h-3" />
                בדיקה ועריכת ציון
              </Button>
            )}
            {/* Retry — available for failures, never the only path */}
            {(isFailed || hasConflict) && onRerun && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-amber-600"
                onClick={() => onRerun(scoring)}
                title="הרץ מחדש"
              >
                <RotateCcw className="w-3 h-3" />
              </Button>
            )}
            <button onClick={() => setExpanded(!expanded)} className="text-muted-foreground hover:text-foreground p-1">
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </td>
      </tr>

      {/* Edit row */}
      {editMode && (
        <tr className="bg-orange-50/50 border-b border-border">
          <td colSpan={8} className="px-4 py-3">
            <p className="text-xs font-semibold text-foreground mb-2">
              {!hasProposal ? 'הזנת ציון ידני — פריט #' + testItem.item_number : 'בדיקה ועריכת ציון — פריט #' + testItem.item_number}
            </p>
            <div className="flex flex-wrap gap-3 items-end">
              <div>
                <p className="text-xs text-muted-foreground mb-1">ציון סופי</p>
                <Select value={effectiveScore} onValueChange={setFinalScore}>
                  <SelectTrigger className="w-24 h-8 text-xs"><SelectValue placeholder="בחר" /></SelectTrigger>
                  <SelectContent>
                    {SCORES.map(s => <SelectItem key={s} value={s}>{s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {showFocus && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">פוקוס</p>
                  <Select value={effectiveFocus} onValueChange={setFinalFocus}>
                    <SelectTrigger className="w-28 h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FOCUS_OPTIONS.map(f => <SelectItem key={f} value={f}>{f === 'NotApplicable' ? 'לא רלוונטי' : f}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <p className="text-xs text-muted-foreground mb-1">דגל פתולוגיה</p>
                <button
                  onClick={() => setFinalPathology(!finalPathology)}
                  className={`h-8 px-3 rounded border text-xs font-medium transition-colors ${finalPathology ? 'bg-red-100 text-red-700 border-red-300' : 'bg-card text-muted-foreground border-border'}`}
                >
                  {finalPathology ? 'כן' : 'לא'}
                </button>
              </div>
              <div className="flex-1 min-w-[200px]">
                <p className="text-xs text-muted-foreground mb-1">נימוק להכרעת המעריך (אופציונלי)</p>
                <input
                  className="w-full h-8 px-2 rounded border border-input bg-transparent text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="הערת המעריך (אופציונלי)..."
                />
              </div>
              <div className="flex gap-2 flex-col">
                {formError && <p className="text-[11px] text-destructive">{formError}</p>}
                <div className="flex gap-2">
                  <Button size="sm" className="h-8 text-xs" onClick={handleSaveEdit} disabled={saving}>
                    {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'שמור'}
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => { setEditMode(false); setFormError(''); }}>ביטול</Button>
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}

      {/* Expanded details */}
      {expanded && (
        <tr className="bg-muted/10 border-b border-border">
          <td colSpan={8} className="px-4 py-3 text-sm">
            <details className="mb-3">
              <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground font-mono">🔍 אבחון מנהל</summary>
              <div className="mt-2 bg-slate-950 text-green-400 rounded p-3 text-[10px] font-mono grid grid-cols-2 gap-x-6 gap-y-1">
                <span>item_number:</span><span>{testItem?.item_number}</span>
                <span>response_text:</span><span className="truncate">{JSON.stringify(response?.response_text)}</span>
                <span>isBlank:</span><span className={isBlankByText ? 'text-amber-400' : 'text-green-400'}>{String(isBlankByText)}</span>
                <span>AI proposed_score:</span><span>{scoring?.proposed_score}</span>
                <span>AI confidence:</span><span>{scoring?.confidence}</span>
                <span>AI status:</span><span>{scoring?.status}</span>
                <span>conflict:</span><span className={hasConflict ? 'text-red-400 font-bold' : ''}>{hasConflict ? `⚠ ${conflictType}` : 'none'}</span>
                <span>proposal_source:</span><span>{scoring?.proposal_source}</span>
              </div>
            </details>

            {/* Historical label: prior AI failure, now manually completed */}
            {hasDecision && isFailed && (
              <div className="mb-2 text-xs text-muted-foreground bg-muted/30 border border-border rounded px-2 py-1">
                ניסיון AI קודם נכשל — הושלם ידנית
              </div>
            )}

            {hasConflict ? (
              <div className="bg-red-50 border border-red-200 rounded px-3 py-2 text-xs text-red-700">
                <p className="font-semibold mb-1 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />קונפליקט: {conflictType}</p>
                {conflictType === 'NONBLANK_GOT_R1' && <p>תשובה לא ריקה קיבלה R1. יש לבצע ציינון ידני.</p>}
                {conflictType === 'BLANK_GOT_NONR1' && <p>תשובה ריקה קיבלה {scoring?.proposed_score}. צפוי R1.</p>}
              </div>
            ) : isFailed ? (
              <div className="text-xs">
                <p className="font-semibold mb-1.5 text-foreground flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  לא ניתן היה לציינן פריט זה באופן אוטומטי. ניתן להשלים אותו ידנית.
                </p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                    פרטי שגיאה
                  </summary>
                  <div className="mt-2 space-y-2">
                    <p className="text-destructive font-medium">
                      {ERROR_TYPE_LABELS[detectErrorType(scoring.error_message)] || 'שגיאה לא ידועה'}
                    </p>
                    <p className="bg-red-50 border border-red-200 rounded px-2 py-1.5 font-mono text-[11px] leading-relaxed break-all text-destructive">{scoring.error_message || 'אין פרטי שגיאה'}</p>
                    {scoring.raw_model_output && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-muted-foreground">פלט גולמי</summary>
                        <pre className="mt-1 text-[10px] bg-muted rounded p-2 overflow-auto max-h-40">{scoring.raw_model_output}</pre>
                      </details>
                    )}
                  </div>
                </details>
              </div>
            ) : scoring ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="הסבר" value={scoring?.explanation} />
                <Field label="ציטוט ראיה" value={scoring?.evidence_quote} mono />
                {scoring?.alternative_score && (
                  <Field label={`ציון חלופי: ${scoring.alternative_score}`} value={scoring.alternative_explanation} />
                )}
                {scoring?.pathology_flag && (
                  <div className="sm:col-span-2 flex items-center gap-2 bg-red-50 border border-red-200 rounded px-3 py-2 text-xs text-red-700">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    זוהה תוכן המחייב בדיקה מקצועית. אין להסיק אבחנה או מסוכנות מתגובה יחידה.
                  </div>
                )}
                {hasDecision && review?.reviewer_reason && (
                  <Field label="נימוק המעריך" value={review.reviewer_reason} />
                )}
              </div>
            ) : null}
          </td>
        </tr>
      )}
    </>
  );
}

function Field({ label, value, mono }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
      <p className={`text-sm text-foreground leading-snug ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  );
}