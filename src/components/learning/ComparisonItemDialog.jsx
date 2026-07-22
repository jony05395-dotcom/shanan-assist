/**
 * Comparison Item Dialog — detailed explanation for a single item comparison.
 */
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Flag, BookOpen } from 'lucide-react';
import {
  getStatusConfig,
  computeDisplayStatus,
  scoreLabel,
  focusLabel,
  generateDisagreementExplanation,
} from '@/lib/learningComparisonDisplay';

export default function ComparisonItemDialog({ item, testItem, response, open, onClose }) {
  if (!item) return null;
  const displayStatus = computeDisplayStatus(item);
  const config = getStatusConfig(displayStatus);
  const StatusIcon = config.icon;
  const explanation = item.disagreement_explanation || generateDisagreementExplanation({ ...item, status: displayStatus }) || '';

  // Use response/sentence_stem from item (file-loaded) or from props
  const sentenceStem = item.sentence_stem || testItem?.sentence_stem || '';
  const responseText = item.response_text || response?.response_text || '';

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            <span className="font-mono">פריט #{item.item_number}</span>
            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border ${config.bg} ${config.color}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              {config.label}
            </span>
            {item.needs_review && (
              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-purple-100 border border-purple-300 text-purple-700">
                <Flag className="w-3 h-3" />
                דורש עיון
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Disagreement explanation */}
          {explanation && (
            <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg p-3">
              <BookOpen className="w-4 h-4 mt-0.5 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-xs font-semibold text-blue-900 mb-1">הסבר הפער</p>
                <p className="text-sm text-blue-900 leading-relaxed">{explanation}</p>
              </div>
            </div>
          )}

          {/* Stem + response */}
          {sentenceStem && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">תחילית</p>
              <p className="text-sm text-foreground bg-muted/30 rounded p-2 border border-border">
                {sentenceStem}
              </p>
            </div>
          )}
          {responseText && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">תשובת הנבדק</p>
              <p className="text-sm text-foreground bg-muted/30 rounded p-2 border border-border">
                {responseText || 'ריק'}
              </p>
            </div>
          )}

          {/* Score comparison */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-card border border-border rounded-lg p-3">
              <p className="text-xs font-semibold text-muted-foreground mb-2">ציון הלומד</p>
              <p className="text-lg font-bold text-foreground">{scoreLabel(item.learner_score)}</p>
              {item.learner_focus_code && item.learner_focus_code !== 'NotApplicable' && (
                <p className="text-xs text-muted-foreground mt-1">פוקוס: {focusLabel(item.learner_focus_code)}</p>
              )}
              {item.learner_pathology_flag && (
                <p className="text-xs text-red-600 mt-1">⚠ דגל פתולוגיה</p>
              )}
            </div>
            <div className="bg-card border border-border rounded-lg p-3">
              <p className="text-xs font-semibold text-muted-foreground mb-2">ציון AI</p>
              <p className="text-lg font-bold text-foreground">{scoreLabel(item.ai_score)}</p>
              {item.ai_focus_code && item.ai_focus_code !== 'NotApplicable' && (
                <p className="text-xs text-muted-foreground mt-1">פוקוס: {focusLabel(item.ai_focus_code)}</p>
              )}
              {item.ai_pathology_flag && (
                <p className="text-xs text-red-600 mt-1">⚠ דגל פתולוגיה</p>
              )}
              {item.ai_confidence && (
                <p className="text-xs text-muted-foreground mt-1">ביטחון: {item.ai_confidence}</p>
              )}
            </div>
          </div>

          {/* Agreement indicators */}
          <div className="flex gap-2 flex-wrap">
            <AgreementBadge label="ציון" match={item.score_match} />
            <AgreementBadge label="פוקוס" match={item.focus_match} />
            <AgreementBadge label="דגל פתולוגיה" match={item.pathology_match} />
          </div>

          {/* Learner reasoning */}
          {item.learner_reasoning && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">נימוק הלומד</p>
              <p className="text-sm text-foreground leading-relaxed bg-muted/30 rounded p-2 border border-border">
                {item.learner_reasoning}
              </p>
            </div>
          )}

          {/* AI explanation */}
          {item.ai_explanation && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">הסבר ה-AI</p>
              <p className="text-sm text-foreground leading-relaxed bg-muted/30 rounded p-2 border border-border">
                {item.ai_explanation}
              </p>
            </div>
          )}

          {/* AI evidence */}
          {item.ai_evidence && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">ראיה מהתשובה (AI)</p>
              <p className="text-sm text-foreground italic bg-muted/30 rounded p-2 border border-border">
                "{item.ai_evidence}"
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AgreementBadge({ label, match }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded border ${
        match
          ? 'bg-green-100 text-green-800 border-green-300'
          : 'bg-red-100 text-red-800 border-red-300'
      }`}
    >
      {label}: {match ? 'תואם' : 'פער'}
    </span>
  );
}