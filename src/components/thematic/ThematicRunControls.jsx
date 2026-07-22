/**
 * Controls for starting / retrying a thematic AI analysis run.
 * Displays entry condition status and progress.
 */
import { useState } from 'react';
import { Bot, Loader2, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function ThematicRunControls({
  canRun,
  blockReason,
  latestRun,
  running,
  progress,
  onStartRun,
}) {
  const runStatus = latestRun?.status;
  const hasFailed = runStatus === 'Failed';
  const hasRun = !!latestRun;

  return (
    <div className="bg-card border border-border rounded-lg p-4 mb-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <p className="text-sm text-foreground">{progress || 'מריץ ניתוח תמטי...'}</p>
            </>
          ) : hasFailed ? (
            <>
              <AlertTriangle className="w-4 h-4 text-destructive" />
              <p className="text-sm text-destructive">
                הניתוח התמטי לא הושלם בשל תקלה בשירות. הנתונים הקיימים נשמרו, וניתן לנסות שוב.
              </p>
            </>
          ) : hasRun && (runStatus === 'Completed' || runStatus === 'PartiallyCompleted') ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-green-600" />
              <p className="text-sm text-muted-foreground">
                ניתוח תמטי הושלם
                {latestRun.proposal_count != null ? ` — ${latestRun.proposal_count} הצעות` : ''}
              </p>
            </>
          ) : !canRun ? (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <p className="text-sm text-amber-800">{blockReason}</p>
            </>
          ) : (
            <>
              <Bot className="w-4 h-4 text-primary" />
              <p className="text-sm text-muted-foreground">
                כל תנאי הכניסה מתקיימים. ניתן להריץ ניתוח תמטי.
              </p>
            </>
          )}
        </div>

        <div className="flex gap-2">
          {canRun && !running && (
            <Button
              size="sm"
              onClick={onStartRun}
              className="gap-1.5"
              disabled={running}
            >
              {hasFailed ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  ניסיון חוזר לניתוח התמטי
                </>
              ) : hasRun ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  הרצה נוספת (גרסה חדשה)
                </>
              ) : (
                <>
                  <Bot className="w-3.5 h-3.5" />
                  הרצת ניתוח תמטי
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}