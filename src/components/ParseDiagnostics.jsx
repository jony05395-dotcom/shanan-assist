/**
 * Shown when parsing fails — gives the evaluator useful diagnostic information
 * without exposing stack traces or raw file contents.
 */
import { AlertTriangle } from 'lucide-react';

export default function ParseDiagnostics({ filename, ext, sheets, error }) {
  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-4 mt-4 text-sm">
      <div className="flex items-start gap-2 mb-3">
        <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
        <p className="font-semibold text-red-800">שגיאה בקריאת הקובץ</p>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
        <dt className="font-medium text-red-700">קובץ</dt>
        <dd className="text-red-800 font-mono">{filename || '—'}</dd>

        <dt className="font-medium text-red-700">סוג</dt>
        <dd className="text-red-800 font-mono">{ext || '—'}</dd>

        {sheets && sheets.length > 0 && (
          <>
            <dt className="font-medium text-red-700">גיליונות שנמצאו</dt>
            <dd className="text-red-800">
              {sheets.map(s => `${s.sheetName} (${s.matrix?.length ?? 0} שורות)`).join(', ')}
            </dd>
          </>
        )}

        {error && (
          <>
            <dt className="font-medium text-red-700">שגיאה</dt>
            <dd className="text-red-800">{error}</dd>
          </>
        )}
      </dl>
    </div>
  );
}