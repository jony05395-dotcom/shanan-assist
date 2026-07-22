/**
 * Pre-flight check panel — AI-Cost-1B
 *
 * Modes:
 *  1. Dry-run only   — resolveItemsBeforeAI, no write, no AI (default on open)
 *  2. Confirm AI run — shows integration-quota warning before real executeBatchScoring
 *  3. Mock run       — admin/learning/test-mode only; simulates AI without integration calls
 *
 * No real AI or integration call is made until the user explicitly clicks "המשך להרצת AI".
 */
import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Bot, Zap, RefreshCw, FlaskConical, Info, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';

// ── Internal view states ──────────────────────────────────────────────────────
// 'loading'      — resolveItemsBeforeAI in progress
// 'dryrun'       — showing breakdown, no action taken yet
// 'confirm_ai'   — showing integration-quota warning before real run
// 'running'      — executeBatchScoring in progress
// 'summary'      — run finished, showing results
// 'mock_preview' — mock run results (non-persistent)
// 'mock_running' — mock run in progress

export default function PreFlightCheck({
  preflight,        // result of resolveItemsBeforeAI; null while loading
  onConfirm,        // () => void — triggers real executeBatchScoring
  onConfirmMock,    // (writeToDB) => void — triggers mock run; may be null if not allowed
  onCancel,         // () => void
  running,          // real run in progress
  mockRunning,      // mock run in progress
  progress,         // { current, total, itemNumber, phase }
  runSummary,       // result of executeBatchScoring (real)
  mockSummary,      // result of runMockBatchScoring
  allowMock,        // boolean — admin or learning mode
}) {
  // Derive view
  const isLoading   = !preflight && !running && !mockRunning && !runSummary && !mockSummary;
  const isRunning   = running && progress;
  const isMockRunning = mockRunning && progress;
  const hasRealSummary  = !running && !!runSummary;
  const hasMockSummary  = !mockRunning && !!mockSummary;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">

        {/* ── Loading ── */}
        {isLoading && <LoadingView />}

        {/* ── Dry-run breakdown ── */}
        {!isLoading && !isRunning && !isMockRunning && !hasRealSummary && !hasMockSummary && preflight && (
          <DryRunView
            preflight={preflight}
            onCancel={onCancel}
            onConfirmAI={onConfirm}
            onConfirmMock={onConfirmMock}
            allowMock={allowMock}
          />
        )}

        {/* ── Running (real AI) ── */}
        {isRunning && <RunningView progress={progress} label="מריץ ניתוח AI..." />}

        {/* ── Running (mock) ── */}
        {isMockRunning && <RunningView progress={progress} label="מריץ סימולציית AI (ללא קריאות אינטגרציה)..." isMock />}

        {/* ── Real run summary ── */}
        {hasRealSummary && <RealSummaryView summary={runSummary} onClose={onCancel} />}

        {/* ── Mock summary ── */}
        {hasMockSummary && <MockSummaryView summary={mockSummary} onClose={onCancel} />}

      </div>
    </div>
  );
}

// ── Loading ───────────────────────────────────────────────────────────────────

function LoadingView() {
  return (
    <div className="flex items-center gap-3 py-4">
      <Loader2 className="w-5 h-5 animate-spin text-primary flex-shrink-0" />
      <div>
        <p className="text-sm font-semibold text-foreground">בדיקה מוקדמת ללא שימוש ב-AI</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          בדיקה זו אינה צורכת אינטגרציות. היא רק מציגה כמה פריטים ייפתרו ללא AI וכמה פריטים היו נשלחים להרצת AI מרוכזת.
        </p>
      </div>
    </div>
  );
}

// ── Dry-run breakdown ─────────────────────────────────────────────────────────

function DryRunView({ preflight, onCancel, onConfirmAI, onConfirmMock, allowMock }) {
  const {
    quantItems = 0,
    preserved = 0,
    blank = 0,
    reused = 0,
    example = 0,
    cache = 0,
    ai_needed = 0,
    ai_batch_count = 0,
    missingGuides = [],
    approvedExamples = 0,
    batchBreakdown = [],
  } = preflight;

  const allResolved = ai_needed === 0;
  const canRun = missingGuides.length === 0;

  return (
    <>
      <h2 className="text-lg font-heading font-bold text-foreground mb-0.5">בדיקה מוקדמת ללא AI</h2>
      <p className="text-xs text-muted-foreground mb-4">
        בדיקה זו אינה צורכת אינטגרציות. היא רק מציגה כמה פריטים ייפתרו ללא AI וכמה פריטים היו נשלחים להרצת AI מרוכזת.
      </p>

      {/* Resolution breakdown */}
      <div className="space-y-1.5 mb-4 border border-border rounded-lg p-3" style={{ background: 'hsl(var(--surface-1))' }}>
        <Row icon={<CheckCircle2 className="w-3.5 h-3.5 text-green-500" />}
          label="הכרעות מקצועיות שמורות — לא יישכתבו" value={preserved} highlight={preserved > 0 ? 'green' : null} />
        <Row icon={<CheckCircle2 className="w-3.5 h-3.5 text-green-500" />}
          label="תשובות ריקות — R1 דטרמיניסטי" value={blank} />
        <Row icon={<RefreshCw className="w-3.5 h-3.5 text-primary" />}
          label="הצעות קיימות תקפות — שימוש חוזר" value={reused} />
        <Row icon={<CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />}
          label="התאמה לדוגמה מאושרת (ללא AI)" value={example} highlight={example > 0 ? 'teal' : null} />
        <Row icon={<CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />}
          label="נמצאו במטמון מאושר (ללא AI)" value={cache} highlight={cache > 0 ? 'teal' : null} />
        <div className="border-t border-border pt-2 mt-1">
          <Row
            icon={<Bot className="w-3.5 h-3.5 text-primary" />}
            label="פריטים שנותרו — ידרשו AI"
            value={ai_needed}
            highlight={ai_needed > 0 ? 'primary' : 'green'}
            bold
          />
          <Row
            icon={<Zap className="w-3.5 h-3.5 text-amber-400" />}
            label="מספר קריאות AI צפוי"
            value={ai_needed === 0 ? '0 — לא נדרש AI!' : `${ai_batch_count}`}
            highlight={ai_needed === 0 ? 'green' : (ai_batch_count > 1 ? 'amber' : 'primary')}
            bold
          />
        </div>
      </div>

      {/* Batch breakdown */}
      {ai_needed > 0 && batchBreakdown.length > 0 && (
        <div className="mb-4 text-xs rounded-lg border border-border p-2.5" style={{ background: 'hsl(var(--surface-1))' }}>
          <p className="font-semibold text-foreground mb-1.5">פירוט batch-ים:</p>
          {batchBreakdown.map((b, i) => (
            <div key={i} className="flex items-center justify-between text-muted-foreground py-0.5">
              <span>Batch {i + 1} ({b.size} פריטים)</span>
              <span className="font-mono text-xs">{b.items.join(', ')}</span>
            </div>
          ))}
          {ai_batch_count > 1 && (
            <div className="flex items-center gap-1 mt-1.5 text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>נדרשות {ai_batch_count} קריאות — שים לב למכסת האינטגרציות</span>
            </div>
          )}
        </div>
      )}

      {/* All resolved */}
      {allResolved && (
        <div className="rounded-lg px-3 py-2.5 text-sm mb-4 text-center font-semibold"
          style={{ color: 'hsl(150 60% 54%)', background: 'hsl(150 60% 42% / 0.12)', border: '1px solid hsl(150 60% 42% / 0.3)' }}>
          כל הפריטים הנדרשים טופלו ללא צורך בהרצת AI.
        </div>
      )}

      {/* Missing guides */}
      {missingGuides.length > 0 && (
        <div className="rounded-lg p-3 mb-4"
          style={{ background: 'hsl(0 65% 55% / 0.1)', border: '1px solid hsl(0 65% 55% / 0.3)' }}>
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-destructive" />
            <p className="text-sm font-semibold text-destructive">מדריכי ציינון חסרים</p>
          </div>
          <p className="text-xs text-destructive">פריטים ללא מדריך: {missingGuides.join(', ')}</p>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2 mt-2">
        <Button variant="outline" onClick={onCancel} size="sm">ביטול</Button>

        {allowMock && onConfirmMock && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onConfirmMock(false)}
            className="gap-1.5 border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
          >
            <FlaskConical className="w-4 h-4" />
            בדיקת זרימה עם AI מדומה
          </Button>
        )}

        {allResolved ? (
          <Button onClick={onConfirmAI} size="sm" disabled={!canRun}
            className="gap-1.5" style={{ background: 'hsl(150 60% 42%)', color: '#fff' }}>
            <CheckCircle2 className="w-4 h-4" />
            שמור תוצאות ללא AI
          </Button>
        ) : (
          <AIConfirmButton onConfirm={onConfirmAI} ai_needed={ai_needed} ai_batch_count={ai_batch_count} canRun={canRun} />
        )}
      </div>
    </>
  );
}

// ── AI confirmation button with inline quota warning ──────────────────────────

function AIConfirmButton({ onConfirm, ai_needed, ai_batch_count, canRun }) {
  const [showWarning, setShowWarning] = useState(false);

  if (!showWarning) {
    return (
      <Button
        size="sm"
        disabled={!canRun}
        onClick={() => setShowWarning(true)}
        className="gap-1.5"
      >
        <Bot className="w-4 h-4" />
        הרצת AI לפריטים שנותרו בלבד ({ai_needed})
      </Button>
    );
  }

  return (
    <div className="w-full mt-2 rounded-lg border p-3 text-sm"
      style={{ background: 'hsl(38 90% 54% / 0.08)', borderColor: 'hsl(38 90% 54% / 0.35)' }}>
      <div className="flex items-start gap-2 mb-3">
        <ShieldAlert className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
        <div>
          <p className="font-semibold text-amber-400 mb-1">אישור הרצת AI</p>
          <p className="text-xs text-muted-foreground">
            הרצה זו תצרוך קריאת אינטגרציה אחת או יותר.
            כרגע מומלץ להשתמש בבדיקה מוקדמת ללא AI אם אין מכסת אינטגרציות זמינה.
          </p>
          <p className="text-xs font-semibold mt-1.5" style={{ color: 'hsl(38 90% 60%)' }}>
            מספר קריאות AI צפוי: {ai_batch_count}
          </p>
        </div>
      </div>
      <div className="flex gap-2 justify-end">
        <Button variant="outline" size="sm" onClick={() => setShowWarning(false)}>ביטול</Button>
        <Button variant="outline" size="sm" onClick={() => setShowWarning(false)}
          className="text-muted-foreground">
          <Info className="w-3.5 h-3.5 mr-1" />
          בדיקה מוקדמת ללא AI
        </Button>
        <Button size="sm" onClick={onConfirm} className="gap-1.5">
          <Bot className="w-4 h-4" />
          המשך להרצת AI
        </Button>
      </div>
    </div>
  );
}

// ── Progress view ─────────────────────────────────────────────────────────────

function RunningView({ progress, label, isMock }) {
  return (
    <div className="space-y-3 py-2">
      <div className="flex items-center gap-2 text-sm text-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>{label}</span>
      </div>
      {isMock && (
        <div className="text-xs px-2 py-1 rounded" style={{ background: 'hsl(38 90% 54% / 0.12)', color: 'hsl(38 90% 62%)' }}>
          ⚗️ AI מדומה — לא מתבצעות קריאות אינטגרציה אמיתיות
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        מעבד פריט {progress.current} מתוך {progress.total}
        {progress.itemNumber !== '?' && ` (פריט #${progress.itemNumber})`}
        {progress.phase && <span className="text-xs mr-2 opacity-70">{progress.phase}</span>}
      </p>
      <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
        <div
          className="bg-primary h-2 rounded-full transition-all"
          style={{ width: `${Math.round((progress.current / Math.max(progress.total, 1)) * 100)}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground text-left">
        {Math.round((progress.current / Math.max(progress.total, 1)) * 100)}%
      </p>
    </div>
  );
}

// ── Real run summary ──────────────────────────────────────────────────────────

function RealSummaryView({ summary, onClose }) {
  const tokenLabel = (val) => val === null || val === undefined ? 'לא זמין מספק זה' : val;
  return (
    <div>
      <p className="text-sm font-semibold text-foreground mb-3">סיכום הרצה</p>
      <div className="space-y-1.5 text-xs mb-4">
        {summary.provider_name && (
          <SRow label="ספק AI" value={summary.provider_name} color="primary" />
        )}
        {summary.model_name && (
          <SRow label="מודל" value={summary.model_name} />
        )}
        <SRow label="פריטים שהוגנו (הכרעה מקצועית)" value={summary.preserved_final_decisions_count} color="green" />
        <SRow label="תשובות ריקות R1" value={summary.blank_rule_count} />
        <SRow label="הצעות קיימות — שימוש חוזר" value={summary.reused_proposal_count} />
        <SRow label="התאמות דוגמאות מאושרות" value={summary.approved_example_exact_match_count} color="teal" />
        <SRow label="התאמות מטמון מאושר" value={summary.approved_cache_match_count} color="teal" />
        <SRow label="פריטים שנשלחו ל-AI" value={summary.unresolved_sent_to_ai_count} color="primary" />
        <SRow label="קריאות AI שבוצעו" value={summary.ai_batch_call_count}
          color={summary.ai_batch_call_count <= 1 ? 'green' : 'amber'} bold />
        {(summary.input_tokens !== null && summary.input_tokens !== undefined) && (
          <SRow label="טוקנים נכנסים" value={tokenLabel(summary.input_tokens)} />
        )}
        {(summary.output_tokens !== null && summary.output_tokens !== undefined) && (
          <SRow label="טוקנים יוצאים" value={tokenLabel(summary.output_tokens)} />
        )}
        {(summary.total_tokens !== null && summary.total_tokens !== undefined) && (
          <SRow label="סך טוקנים" value={tokenLabel(summary.total_tokens)} />
        )}
        {(summary.estimated_cost !== null && summary.estimated_cost !== undefined) && (
          <SRow label="עלות משוערת" value={tokenLabel(summary.estimated_cost)} />
        )}
        {summary.schema_validation_error_count > 0 && (
          <SRow label="שגיאות אימות סכמה" value={summary.schema_validation_error_count} color="red" />
        )}
        {summary.provider_error_count > 0 && (
          <SRow label="שגיאות ספק" value={summary.provider_error_count} color="red" />
        )}
        {summary.ai_failed_count > 0 && <SRow label="שגיאות AI" value={summary.ai_failed_count} color="red" />}
        {summary.manual_required_count > 0 && <SRow label="דורשים השלמה ידנית" value={summary.manual_required_count} color="amber" />}
      </div>
      <Button size="sm" className="w-full" onClick={onClose}>סגור וצפה בתוצאות</Button>
    </div>
  );
}

// ── Mock run summary ──────────────────────────────────────────────────────────

function MockSummaryView({ summary, onClose }) {
  return (
    <div>
      {/* Prominent mock warning */}
      <div className="rounded-lg p-3 mb-4 flex items-start gap-2"
        style={{ background: 'hsl(38 90% 54% / 0.12)', border: '1px solid hsl(38 90% 54% / 0.35)' }}>
        <FlaskConical className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-bold text-amber-400">פלט בדיקה בלבד — לא הופק על ידי AI אמיתי</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            הצעות אלו נוצרו במצב בדיקה ואינן מיועדות לנתוני פיילוט רשמיים.
          </p>
        </div>
      </div>

      <p className="text-sm font-semibold text-foreground mb-2">סיכום הרצת AI מדומה</p>
      <div className="space-y-1.5 text-xs mb-4">
        <SRow label="הכרעות מקצועיות שמורות" value={summary.preserved_final_decisions_count} color="green" />
        <SRow label="תשובות ריקות R1" value={summary.blank_rule_count} />
        <SRow label="הצעות קיימות — שימוש חוזר" value={summary.reused_proposal_count} />
        <SRow label="דוגמאות מאושרות" value={summary.approved_example_exact_match_count} color="teal" />
        <SRow label="מטמון מאושר" value={summary.approved_cache_match_count} color="teal" />
        <SRow label="הצעות MockAI (לא AI אמיתי)" value={summary.mock_ai_count} color="amber" bold />
        <SRow label="קריאות AI אמיתיות" value={0} color="green" bold />
        <SRow label="נשמר בבסיס הנתונים" value={summary.is_persistent ? 'כן (מצב בדיקה)' : 'לא — תצוגה מקדימה בלבד'} color={summary.is_persistent ? 'amber' : 'green'} />
      </div>
      <Button size="sm" className="w-full" onClick={onClose}>סגור</Button>
    </div>
  );
}

// ── Shared row components ─────────────────────────────────────────────────────

function Row({ icon, label, value, highlight, bold }) {
  const colorMap = {
    green: 'hsl(150 60% 54%)',
    teal: 'hsl(175 65% 48%)',
    primary: 'hsl(var(--primary))',
    amber: 'hsl(38 90% 58%)',
  };
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex-shrink-0">{icon}</span>
      <span className="text-muted-foreground flex-1">{label}</span>
      <span className={bold ? 'font-bold tabular-nums' : 'font-medium tabular-nums'}
        style={highlight ? { color: colorMap[highlight] } : {}}>
        {value}
      </span>
    </div>
  );
}

function SRow({ label, value, color, bold }) {
  const colorMap = {
    green: 'hsl(150 60% 54%)', teal: 'hsl(175 65% 48%)',
    primary: 'hsl(var(--primary))', amber: 'hsl(38 90% 58%)', red: 'hsl(0 65% 62%)',
  };
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={bold ? 'font-bold tabular-nums' : 'font-medium tabular-nums'}
        style={color ? { color: colorMap[color] } : {}}>
        {value}
      </span>
    </div>
  );
}