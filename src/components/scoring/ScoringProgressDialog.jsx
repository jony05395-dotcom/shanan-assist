/**
 * Scoring Progress Dialog — Phase 2 UX Cleanup
 *
 * Clean, non-technical progress dialog shown during AI-assisted scoring.
 * Shows a friendly message + progress bar. On error, shows a friendly
 * message with expandable technical details for admins.
 */
import { useState } from 'react';
import { Loader2, AlertCircle, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';

export default function ScoringProgressDialog({
  open,
  running,
  progress,
  error,
  summary,
  isAdmin,
  onClose,
}) {
  const [showErrorDetails, setShowErrorDetails] = useState(false);

  if (!open) return null;

  const pct = progress
    ? Math.round((progress.current / Math.max(progress.total, 1)) * 100)
    : 0;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-md w-full p-6">
        {/* Running */}
        {running && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-primary flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-foreground">ציינון בעזרת AI</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  המערכת מציינת את הפריטים שנותרו. פעולה זו עשויה להימשך מספר רגעים.
                </p>
              </div>
            </div>

            {progress && (
              <>
                <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-primary h-2 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {progress.current} / {progress.total}
                    {progress.itemNumber && progress.itemNumber !== '?' && ` (פריט #${progress.itemNumber})`}
                  </span>
                  <span>{pct}%</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Error */}
        {!running && error && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">הציינון לא הושלם</p>
                <p className="text-xs text-muted-foreground mt-1">
                  לא ניתן היה לציינן חלק מהפריטים באופן אוטומטי. ניתן להשלים אותם ידנית או לנסות שנית.
                </p>
              </div>
            </div>

            {isAdmin && (
              <div>
                <button
                  onClick={() => setShowErrorDetails(!showErrorDetails)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  פרטי שגיאה
                  {showErrorDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {showErrorDetails && (
                  <pre className="mt-2 text-[11px] bg-muted rounded p-2.5 overflow-auto max-h-40 whitespace-pre-wrap break-all border border-border">
                    {error}
                  </pre>
                )}
              </div>
            )}

            <div className="flex justify-end">
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm rounded-lg border border-border bg-transparent text-foreground hover:bg-accent transition-colors"
              >
                סגור
              </button>
            </div>
          </div>
        )}

        {/* Success (brief, before parent closes) */}
        {!running && !error && summary && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
              <p className="text-sm font-semibold text-foreground">הציינון הושלם</p>
            </div>
            <button
              onClick={onClose}
              className="btn-primary-glow w-full py-2 text-sm"
            >
              צפה בתוצאות
            </button>
          </div>
        )}
      </div>
    </div>
  );
}