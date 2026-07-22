/**
 * Pre-flight modal for hybrid scoring analysis
 * Shows routing summary and low-confidence mode selection
 */
import { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export default function HybridAnalysisPreFlight({
  assessment,
  summary,
  onStart,
  onCancel,
}) {
  const [lowConfidenceMode, setLowConfidenceMode] = useState('AISuggestion');
  const [starting, setStarting] = useState(false);

  const handleStart = async () => {
    setStarting(true);
    await onStart(lowConfidenceMode);
    setStarting(false);
  };

  if (!summary) {
    return (
      <div className="text-center py-12">
        <div className="animate-spin h-8 w-8 border-4 border-muted border-t-primary rounded-full mx-auto mb-4" />
        <p className="text-muted-foreground">טוען ניתוח הנתונים...</p>
      </div>
    );
  }

  const totalItems = summary.total_items || 40;
  const aiCallsAvoided = summary.ai_calls_avoided || 0;
  const aiCallsRequired = summary.ai_required || 0;
  const percentageAvoided = totalItems > 0 ? Math.round((aiCallsAvoided / totalItems) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-bold text-foreground mb-2">
          הערכה היברידית - סיכום הנתונים
        </h2>
        <p className="text-sm text-muted-foreground">
          {assessment?.subject_code || 'הערכה'}
        </p>
      </div>

      {/* Routing Summary Card */}
      <div className="bg-card border border-border rounded-lg p-4 space-y-3">
        <h3 className="font-semibold text-foreground text-sm mb-4">התפלגות הניתוב</h3>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-muted/40 rounded px-3 py-2">
            <p className="text-muted-foreground mb-0.5">סך הכל פריטים</p>
            <p className="text-lg font-bold text-foreground">{totalItems}</p>
          </div>

          <div className="bg-green-50 border border-green-200 rounded px-3 py-2">
            <p className="text-green-700 mb-0.5">ללא AI</p>
            <p className="text-lg font-bold text-green-700">{aiCallsAvoided}</p>
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded px-3 py-2">
            <p className="text-orange-700 mb-0.5">דורשים AI</p>
            <p className="text-lg font-bold text-orange-700">{aiCallsRequired}</p>
          </div>

          {summary.blank_items > 0 && (
            <div className="bg-blue-50 rounded px-3 py-2">
              <p className="text-blue-700 text-[11px] mb-0.5">תשובות ריקות</p>
              <p className="text-lg font-bold text-blue-700">{summary.blank_items}</p>
            </div>
          )}

          {summary.approved_example_matches > 0 && (
            <div className="bg-blue-50 rounded px-3 py-2">
              <p className="text-blue-700 text-[11px] mb-0.5">התאמות דוגמה</p>
              <p className="text-lg font-bold text-blue-700">{summary.approved_example_matches}</p>
            </div>
          )}

          {summary.cache_hits > 0 && (
            <div className="bg-blue-50 rounded px-3 py-2">
              <p className="text-blue-700 text-[11px] mb-0.5">התאמות מטמון</p>
              <p className="text-lg font-bold text-blue-700">{summary.cache_hits}</p>
            </div>
          )}
        </div>

        {/* Efficiency metric */}
        <div className="bg-green-50 border border-green-200 rounded px-3 py-2 text-center mt-3">
          <p className="text-sm font-semibold text-green-700 mb-0.5">יעילות הנתוב</p>
          <p className="text-2xl font-bold text-green-700">{percentageAvoided}%</p>
          <p className="text-xs text-green-600 mt-1">
            {aiCallsAvoided} קריאות ל-AI לא נדרשות
          </p>
        </div>
      </div>

      {/* Low Confidence Mode Selection */}
      <div className="bg-card border border-border rounded-lg p-4 space-y-3">
        <h3 className="font-semibold text-foreground text-sm mb-4">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            טיפול בתוצאות בביטחון נמוך
          </span>
        </h3>

        <RadioGroup value={lowConfidenceMode} onValueChange={setLowConfidenceMode}>
          {/* Option 1: AI Suggestion */}
          <div className="border border-border rounded-lg p-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-start gap-3">
              <RadioGroupItem value="AISuggestion" id="ai-suggestion" className="mt-1" />
              <div className="flex-1">
                <label
                  htmlFor="ai-suggestion"
                  className="text-sm font-medium text-foreground cursor-pointer"
                >
                  המערכת תציע ציון
                </label>
                <p className="text-xs text-muted-foreground mt-1">
                  בביטחון נמוך: המערכת תציע ציון שתזקוק לאישורך. תוצאות נמוכות-ביטחון יסומנו כדורשות בדיקה.
                </p>
              </div>
            </div>
          </div>

          {/* Option 2: Human Decision */}
          <div className="border border-border rounded-lg p-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-start gap-3">
              <RadioGroupItem value="HumanDecision" id="human-decision" className="mt-1" />
              <div className="flex-1">
                <label
                  htmlFor="human-decision"
                  className="text-sm font-medium text-foreground cursor-pointer"
                >
                  המעריך יכריע
                </label>
                <p className="text-xs text-muted-foreground mt-1">
                  בביטחון נמוך: המערכת לא תקבע ציון ותעביר את ההכרעה אליך. תוכל לבחור את הציון והפוקוס ידנית.
                </p>
              </div>
            </div>
          </div>
        </RadioGroup>

        {/* Mode explanation */}
        <div className="bg-blue-50 border border-blue-200 rounded px-3 py-2 text-xs text-blue-700">
          {lowConfidenceMode === 'AISuggestion' ? (
            <p>
              <CheckCircle2 className="inline w-3 h-3 mr-1" />
              במקרים של ביטחון נמוך המערכת תציג הצעת ציון שתדרוש את אישורך.
            </p>
          ) : (
            <p>
              <CheckCircle2 className="inline w-3 h-3 mr-1" />
              במקרים של ביטחון נמוך המערכת לא תקבע ציון ותעביר את ההכרעה אליך.
            </p>
          )}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3">
        <Button
          onClick={handleStart}
          className="flex-1"
          disabled={starting}
        >
          {starting ? 'מתחיל...' : 'התחל ניתוח היברידי'}
        </Button>
        <Button
          onClick={onCancel}
          variant="outline"
          disabled={starting}
        >
          ביטול
        </Button>
      </div>
    </div>
  );
}