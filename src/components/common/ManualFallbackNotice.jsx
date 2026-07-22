/**
 * Reusable notice shown when an AI / integration step fails or is unavailable.
 * Always offers a MANUAL continuation path; retry is optional and never the
 * only option. Displays only a sanitized, user-safe message — no technical
 * details, tokens, or stack traces.
 */
import { AlertTriangle, PencilLine, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function ManualFallbackNotice({
  message,
  manualLabel = 'המשך באופן ידני',
  onManual,
  onRetry,
  retrying = false,
}) {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
      <div className="flex items-start gap-2 mb-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-amber-900 leading-relaxed">
          {message || 'ניתוח המערכת אינו זמין כעת. כל העבודה שבוצעה נשמרה, וניתן להמשיך באופן ידני.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onManual && (
          <Button size="sm" onClick={onManual} className="gap-1.5">
            <PencilLine className="w-3.5 h-3.5" />
            {manualLabel}
          </Button>
        )}
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry} disabled={retrying} className="gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
            נסה שוב
          </Button>
        )}
      </div>
    </div>
  );
}