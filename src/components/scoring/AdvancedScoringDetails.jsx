/**
 * Advanced Scoring Details — Phase 2 UX Cleanup
 *
 * Collapsible section visible only to admin users.
 * Contains MockAI, technical preflight, repair, and test tools
 * that were removed from the main Professional workflow.
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Settings, FlaskConical, Bot, RefreshCw, Wrench } from 'lucide-react';

export default function AdvancedScoringDetails({
  isAdmin,
  allowMock,
  preflight,
  runSummary,
  mockSummary,
  mockRunning,
  repairRunning,
  repairResult,
  onOpenPreflight,
  onMockRun,
  onRepair,
  onRerunTestItems,
  onClearRepairResult,
}) {
  const [open, setOpen] = useState(false);

  if (!isAdmin) return null;

  return (
    <div className="mt-6 border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 bg-muted/30 hover:bg-muted/50 transition-colors"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Settings className="w-4 h-4" />
          אפשרויות מתקדמות
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="p-4 space-y-4">
          {/* Short explanation */}
          <p className="text-xs text-muted-foreground leading-relaxed">
            המערכת מפחיתה שימוש ב-AI על ידי טיפול אוטומטי בפריטים פשוטים לפני ההרצה.
          </p>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onOpenPreflight}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-border bg-card text-foreground hover:bg-accent transition-colors"
            >
              <Bot className="w-3.5 h-3.5" />
              פרטים טכניים מתקדמים
            </button>

            {allowMock && (
              <button
                onClick={() => onMockRun(false)}
                disabled={mockRunning}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-amber-500/40 text-amber-500 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                בדיקת AI מדומה — למנהלים/בדיקות בלבד
              </button>
            )}

            <button
              onClick={onRepair}
              disabled={repairRunning}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-border bg-card text-muted-foreground hover:bg-accent transition-colors disabled:opacity-50"
            >
              {repairRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
              תיקון החלטות ידניות קיימות
            </button>

            <button
              onClick={onRerunTestItems}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-amber-400/50 text-amber-600 hover:bg-amber-50 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              תיקון פריטים 11, 29, 37, 45
            </button>
          </div>

          {/* Repair result */}
          {repairResult && (
            <div className={`flex items-start gap-2 border rounded-lg px-3 py-2 text-xs ${repairResult.repaired > 0 ? 'bg-green-50 border-green-200 text-green-800' : 'bg-muted border-border text-muted-foreground'}`}>
              <span>
                סריקה הושלמה: {repairResult.scanned} פריטים נסרקו, {repairResult.alreadyCorrect} תקינים, {repairResult.repaired} תוקנו
                {repairResult.notRecoverable.length > 0 && `, ${repairResult.notRecoverable.length} לא ניתנים לשחזור`}.
              </span>
              <button onClick={onClearRepairResult} className="mr-auto text-xs underline">סגור</button>
            </div>
          )}

          {/* Run summary details */}
          {runSummary && (
            <div className="border border-border rounded-lg p-3 space-y-1.5 text-xs" style={{ background: 'hsl(var(--surface-1))' }}>
              <p className="font-semibold text-foreground mb-1.5">סיכום הרצה אחרונה</p>
              {runSummary.provider_name && <SummaryRow label="ספק AI" value={runSummary.provider_name} />}
              {runSummary.model_name && <SummaryRow label="מודל" value={runSummary.model_name} />}
              <SummaryRow label="פריטים שנשלחו ל-AI" value={runSummary.unresolved_sent_to_ai_count} />
              <SummaryRow label="קריאות AI שבוצעו" value={runSummary.ai_batch_call_count} />
              {runSummary.ai_failed_count > 0 && <SummaryRow label="שגיאות AI" value={runSummary.ai_failed_count} color="red" />}
              {runSummary.total_tokens != null && <SummaryRow label="סך טוקנים" value={runSummary.total_tokens} />}
            </div>
          )}

          {/* Preflight details */}
          {preflight && (
            <div className="border border-border rounded-lg p-3 space-y-1.5 text-xs" style={{ background: 'hsl(var(--surface-1))' }}>
              <p className="font-semibold text-foreground mb-1.5">פירוט טכני</p>
              <SummaryRow label="פריטים כמותיים" value={preflight.quantItems} />
              <SummaryRow label="הכרעות שמורות" value={preflight.preserved} color="green" />
              <SummaryRow label="תשובות ריקות (R1)" value={preflight.blank} />
              <SummaryRow label="הצעות קיימות (שימוש חוזר)" value={preflight.reused} />
              <SummaryRow label="התאמות דוגמאות" value={preflight.example} color="teal" />
              <SummaryRow label="התאמות מטמון" value={preflight.cache} color="teal" />
              <SummaryRow label="פריטים שנותרו — ידרשו AI" value={preflight.ai_needed} color="primary" bold />
              <SummaryRow label="מספר קריאות AI צפוי" value={preflight.ai_batch_count} color={preflight.ai_batch_count > 1 ? 'amber' : 'green'} bold />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, value, color, bold }) {
  const colorMap = {
    green: 'hsl(150 60% 54%)',
    teal: 'hsl(175 65% 48%)',
    primary: 'hsl(var(--primary))',
    amber: 'hsl(38 90% 58%)',
    red: 'hsl(0 65% 62%)',
  };
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={bold ? 'font-bold tabular-nums' : 'font-medium tabular-nums'} style={color ? { color: colorMap[color] } : {}}>
        {value}
      </span>
    </div>
  );
}