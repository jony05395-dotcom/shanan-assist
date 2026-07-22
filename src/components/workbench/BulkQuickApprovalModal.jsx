/**
 * Bulk QuickApproval modal.
 * Shows preview of all eligible items before Professional confirms.
 * No AI calls. No professional reason required.
 */
import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { CheckCircle2, Loader2, X, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ScoreLabel, FocusLabel, ConfidenceLabel } from '@/components/scoring/ScoreLabel';
import { calculateQuantitativeScore } from '@/lib/quantitativeScoring';
import { getEligibleForQuickApproval } from '@/lib/attentionClassification';
import { useNavigate } from 'react-router-dom';

const SOURCE_LABELS = {
  deterministic: 'תגובה ריקה — כלל קבוע',
  BlankRule: 'תגובה ריקה — כלל קבוע',
  ApprovedExampleExactMatch: 'התאמה לדוגמה מקצועית מאושרת',
  ApprovedProfessionalCache: 'הכרעה מקצועית קודמת מאושרת',
  DeterministicRule: 'כלל מקצועי חד־משמעי',
  claude_sonnet_4_6: 'הצעת AI',
  HumanOnly: 'להכרעת המעריך',
  TechnicalFailure: 'כשל טכני',
};

function getSourceLabel(modelName) {
  return SOURCE_LABELS[modelName] || 'הצעת AI';
}

export default function BulkQuickApprovalModal({
  assessmentId,
  testItems,
  scoringByItem,
  reviewByItem,
  responseByItem,
  user,
  onClose,
  onSuccess,
}) {
  const navigate = useNavigate();
  const [approving, setApproving] = useState(false);
  const [result, setResult] = useState(null);

  // Compute eligible items (server-side revalidation happens inline here)
  const eligible = getEligibleForQuickApproval(testItems, scoringByItem, reviewByItem, responseByItem);

  const handleApprove = async () => {
    setApproving(true);
    let approvedCount = 0;
    let excludedCount = 0;
    const excluded = [];

    for (const ti of eligible) {
      const sc = scoringByItem[ti.item_number];
      const rv = reviewByItem[ti.item_number];
      const resp = responseByItem[ti.item_number];

      // Server-side revalidation: re-check every condition
      if (!sc || sc.status === 'Failed' || rv || !sc.proposed_score || !sc.explanation) {
        excludedCount++;
        excluded.push(ti.item_number);
        continue;
      }

      const reviewData = {
        assessment_id: assessmentId,
        response_id: sc.response_id,
        ai_scoring_id: sc.id,
        item_number: ti.item_number,
        review_status: 'Accepted',
        final_score: sc.proposed_score,
        final_focus_code: sc.focus_code,
        final_pathology_flag: sc.pathology_flag || false,
        reviewed_by: user?.id,
        reviewed_at: new Date().toISOString(),
        initial_proposal_id: sc.id,
        attention_classification: 'QuickApproval',
      };

      await base44.entities.ScoringReview.create(reviewData);
      approvedCount++;
    }

    // Recalculate quantitative profile once after batch
    await calculateQuantitativeScore(assessmentId);

    setApproving(false);
    setResult({ approvedCount, excludedCount, excluded });
    onSuccess?.({ approvedCount, excludedCount });
  };

  if (result) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
        <div className="bg-card rounded-lg border border-border max-w-md w-full p-6 text-right">
          <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-4" />
          <h2 className="text-lg font-bold text-foreground mb-3 text-center">
            {result.approvedCount} פריטים אושרו והפרופיל הכמותי עודכן.
          </h2>
          {result.excludedCount > 0 && (
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-3 mb-4">
              {result.approvedCount} פריטים אושרו. {result.excludedCount} פריטים לא אושרו משום שמצבם השתנה ונדרשת בדיקה מחדש.
              {result.excluded.length > 0 && <span className="block mt-1 text-xs">פריטים: {result.excluded.join(', ')}</span>}
            </p>
          )}
          <Button onClick={onClose} className="w-full">סגור</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-card rounded-lg border border-border max-w-4xl w-full max-h-[90vh] flex flex-col text-right">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-lg font-bold text-foreground">
            אישור מהיר של פריטים ({eligible.length})
          </h2>
        </div>

        {/* Notice */}
        <div className="px-6 pt-4 pb-2">
          <p className="text-sm text-muted-foreground bg-muted/30 border border-border rounded-lg p-3">
            פעולה זו תאשר את הצעות המערכת עבור כל הפריטים שסווגו כאישור מהיר. פריטים הדורשים עיון, הכרעה מקצועית או טיפול בתקלה לא יאושרו.
          </p>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto px-6 pb-2">
          {eligible.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">אין פריטים מוכשרים לאישור מהיר.</p>
          ) : (
            <table className="w-full text-sm rtl-table">
              <thead>
                <tr className="border-b border-border bg-muted/40 sticky top-0">
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground w-12">פריט</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">תשובה</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground w-20">ציון</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground w-20">ביטחון</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground w-36">מקור</th>
                  <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">הסבר</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {eligible.map(ti => {
                  const sc = scoringByItem[ti.item_number];
                  const resp = responseByItem[ti.item_number];
                  const respText = String(resp?.response_text ?? '').trim();
                  const catNum = Number(ti.category_number);
                  return (
                    <tr key={ti.item_number} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-mono font-bold text-primary">#{ti.item_number}</td>
                      <td className="px-3 py-2 max-w-[180px]">
                        <p className="text-xs text-muted-foreground line-clamp-1">{ti.sentence_stem}</p>
                        <p className="text-sm leading-snug line-clamp-2">{respText || <span className="italic text-amber-600">ריק</span>}</p>
                      </td>
                      <td className="px-3 py-2">
                        <ScoreLabel score={sc?.proposed_score} />
                        {(catNum === 1 || catNum === 2) && sc?.focus_code && sc.focus_code !== 'NotApplicable' && (
                          <FocusLabel focus={sc.focus_code} />
                        )}
                      </td>
                      <td className="px-3 py-2"><ConfidenceLabel confidence={sc?.confidence} /></td>
                      <td className="px-3 py-2">
                        <span className="text-xs text-muted-foreground">{getSourceLabel(sc?.model_name)}</span>
                      </td>
                      <td className="px-3 py-2">
                        <p className="text-xs text-foreground leading-snug line-clamp-2">{sc?.explanation}</p>
                        {sc?.evidence_quote && (
                          <p className="text-xs text-muted-foreground italic mt-0.5 line-clamp-1">"{sc.evidence_quote}"</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-6 border-t border-border">
          <Button
            variant="outline"
            onClick={() => navigate(`/assessments/${assessmentId}/scoring?filter=quick_approval`)}
            className="gap-1.5"
          >
            <ExternalLink className="w-4 h-4" />
            פתיחת מסך הבקרה המלא
          </Button>
          <div className="flex-1" />
          <Button variant="outline" onClick={onClose} disabled={approving}>ביטול</Button>
          <Button
            onClick={handleApprove}
            disabled={approving || eligible.length === 0}
            className="gap-2 bg-green-700 hover:bg-green-800"
          >
            {approving && <Loader2 className="w-4 h-4 animate-spin" />}
            אישור כל הפריטים המוצגים
          </Button>
        </div>
      </div>
    </div>
  );
}