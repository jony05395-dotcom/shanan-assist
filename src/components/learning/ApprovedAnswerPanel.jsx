/**
 * Approved answer comparison panel
 * Displays professional answer alongside user's answer
 */
import { AlertCircle } from 'lucide-react';
import { getComparisonStatusLabel } from '@/lib/learningComparisonLogic';

export default function ApprovedAnswerPanel({
  referenceResponse,
  comparisonStatus,
  userScore,
  userFocusCode,
  userPathologyFlag,
  userReasoning,
  approvedScore,
  approvedFocusCode,
  approvedPathologyFlag,
  approvedExplanation,
  ruleText,
  evidenceText,
  ambiguityNote,
  categoryNumber,
}) {
  const statusLabel = getComparisonStatusLabel(comparisonStatus);

  const statusColors = {
    full_match: 'border-green-200 bg-green-50',
    partial_match: 'border-blue-200 bg-blue-50',
    different: 'border-orange-200 bg-orange-50',
    professionally_ambiguous: 'border-purple-200 bg-purple-50',
  };

  const statusColor = statusColors[comparisonStatus] || 'border-border bg-muted/20';

  return (
    <div className="space-y-6">
      {/* Comparison Status Header */}
      <div className={`border rounded-lg p-4 ${statusColor}`}>
        <h3 className="font-bold text-lg">{statusLabel}</h3>
      </div>

      {/* Reference Response */}
      {referenceResponse && (
        <div className="border border-border rounded-lg p-4 bg-card">
          <h4 className="font-bold text-foreground mb-2">תשובת ייחוס</h4>
          <p className="text-sm leading-relaxed bg-muted/30 rounded p-3 border border-border">
            {referenceResponse}
          </p>
        </div>
      )}

      {/* Two-Column Comparison */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* User's Answer */}
        <div className="border border-border rounded-lg p-4 bg-card">
          <h4 className="font-bold text-foreground mb-4">ההכרעה שלך</h4>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">ציון</p>
              <p className="font-mono font-bold text-lg">{userScore}</p>
            </div>

            {categoryNumber <= 2 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  מוקד התייחסות
                </p>
                <p className="font-mono font-bold">{userFocusCode}</p>
              </div>
            )}

            {userPathologyFlag && (
              <div className="bg-amber-50 border border-amber-200 rounded p-2 text-amber-900 text-xs">
                סימנת בדיקה מקצועית
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">נימוק</p>
              <p className="leading-relaxed">{userReasoning}</p>
            </div>
          </div>
        </div>

        {/* Approved Answer */}
        <div className="border border-border rounded-lg p-4 bg-card">
          <h4 className="font-bold text-foreground mb-4">
            ההכרעה המקצועית המאומתת
          </h4>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-1">ציון</p>
              <p className="font-mono font-bold text-lg">{approvedScore}</p>
            </div>

            {categoryNumber <= 2 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  מוקד התייחסות
                </p>
                <p className="font-mono font-bold">{approvedFocusCode}</p>
              </div>
            )}

            {approvedPathologyFlag && (
              <div className="bg-blue-50 border border-blue-200 rounded p-2 text-blue-900 text-xs">
                דוגמה דורשת בדיקה מקצועית
              </div>
            )}

            {approvedExplanation ? (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  הסבר ההכרעה
                </p>
                <p className="leading-relaxed">{approvedExplanation}</p>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded p-2 text-amber-900 text-xs">
                לא קיים עדיין הסבר מקצועי מאומת לדוגמה זו.
              </div>
            )}

            {ruleText && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  נקודת למידה
                </p>
                <p className="leading-relaxed">{ruleText}</p>
              </div>
            )}

            {evidenceText && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1">
                  הראיה מתוך התשובה
                </p>
                <p className="leading-relaxed italic">"{evidenceText}"</p>
              </div>
            )}

            {!ruleText && !evidenceText && (
              <div className="bg-amber-50 border border-amber-200 rounded p-2 text-amber-900 text-xs">
                לא קיים כלל ייחוס מפורט עבור דוגמה זו.
              </div>
            )}

            {ambiguityNote && (
              <div className="bg-purple-50 border border-purple-200 rounded p-2 text-purple-900 text-xs">
                <p className="font-semibold mb-1">נקודות עמימות וזהירות</p>
                <p>{ambiguityNote}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Learning Disclaimer */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex gap-3">
        <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-blue-900">
          הציינון מתייחס לתגובה המסוימת ולכללי הפריט. אין להסיק מתגובה בודדת מסקנה אבחונית על האדם.
        </p>
      </div>
    </div>
  );
}