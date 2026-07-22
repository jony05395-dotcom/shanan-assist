/**
 * MappingConfirmation – step shown between file drop and PreviewValidation.
 * Lets the evaluator inspect and adjust detected column mappings before
 * the data is passed on to the validation screen.
 */
import { useState, useEffect, useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Info, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { buildParsedRows, buildSequentialRows, inferColumns } from '@/lib/xlsxParser';

const NONE = '__none__';

function ConfidenceBadge({ level }) {
  const map = {
    high:   { label: 'גבוהה',  cls: 'bg-green-100 text-green-700 border-green-200' },
    medium: { label: 'בינונית', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
    low:    { label: 'נמוכה',  cls: 'bg-red-100 text-red-700 border-red-200' },
  };
  const { label, cls } = map[level] || map.low;
  return (
    <span className={`text-xs px-2 py-0.5 rounded border font-medium ${cls}`}>{label}</span>
  );
}

export default function MappingConfirmation({ detection, filename, onConfirm, onCancel }) {
  const { sheets } = detection;

  const [sheetIdx, setSheetIdx] = useState(detection.selectedSheetIdx ?? 0);
  const [headerRowIdx, setHeaderRowIdx] = useState(detection.headerRowIdx ?? 0);
  const [itemCol, setItemCol] = useState(detection.itemCol ?? NONE);
  const [responseCol, setResponseCol] = useState(detection.responseCol ?? NONE);
  const [obsCol, setObsCol] = useState(detection.obsCol ?? NONE);
  const [useSequential, setUseSequential] = useState(false);

  const currentSheet = sheets[sheetIdx] ?? sheets[0];
  const matrix = currentSheet?.matrix ?? [];

  // Re-detect columns when sheet or header row changes
  useEffect(() => {
    const row = matrix[headerRowIdx] ?? [];
    const cols = inferColumns(row);
    setItemCol(cols.itemCol ?? NONE);
    setResponseCol(cols.responseCol ?? NONE);
    setObsCol(cols.obsCol ?? NONE);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetIdx, headerRowIdx]);

  const headerRow = matrix[headerRowIdx] ?? [];
  const columnOptions = headerRow.filter(h => String(h).trim() !== '');

  // Build preview rows
  const previewRows = useMemo(() => {
    if (useSequential) {
      return buildSequentialRows(
        matrix, headerRowIdx,
        responseCol !== NONE ? responseCol : null,
        obsCol !== NONE ? obsCol : null,
      ).slice(0, 8);
    }
    return buildParsedRows(
      matrix, headerRowIdx,
      itemCol !== NONE ? itemCol : null,
      responseCol !== NONE ? responseCol : null,
      obsCol !== NONE ? obsCol : null,
      null,
    ).slice(0, 8);
  }, [matrix, headerRowIdx, itemCol, responseCol, obsCol, useSequential]);

  // Count total data rows for sequential warning
  const totalDataRows = useMemo(() => {
    return matrix.slice(headerRowIdx + 1).filter(r =>
      r.some(c => String(c ?? '').trim() !== '')
    ).length;
  }, [matrix, headerRowIdx]);

  const canUseSequential = !itemCol || itemCol === NONE;
  const sequentialExactly65 = canUseSequential && totalDataRows === 65;
  const sequentialMismatch = canUseSequential && totalDataRows !== 65;

  // Confidence
  const hasItem = itemCol && itemCol !== NONE;
  const hasResp = responseCol && responseCol !== NONE;
  const confidence = hasItem && hasResp ? 'high' : hasItem || hasResp ? 'medium' : 'low';

  const handleConfirm = () => {
    let parsedRows;
    if (useSequential) {
      parsedRows = buildSequentialRows(
        matrix, headerRowIdx,
        responseCol !== NONE ? responseCol : null,
        obsCol !== NONE ? obsCol : null,
      );
    } else {
      parsedRows = buildParsedRows(
        matrix, headerRowIdx,
        itemCol !== NONE ? itemCol : null,
        responseCol !== NONE ? responseCol : null,
        obsCol !== NONE ? obsCol : null,
        null,
      );
    }
    onConfirm({
      parsedRows,
      detectedColumns: {
        item: itemCol !== NONE ? itemCol : null,
        response: responseCol !== NONE ? responseCol : null,
        obs: obsCol !== NONE ? obsCol : null,
      },
      sheetName: currentSheet.sheetName,
      headerRowNumber: headerRowIdx + 1,
      sequential: useSequential,
    });
  };

  const canProceed = (hasItem && hasResp) || (useSequential && sequentialExactly65);

  return (
    <div className="bg-card border border-border rounded-xl p-5 mt-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-heading font-bold text-foreground">נדרש אישור מיפוי עמודות</h2>
        <ConfidenceBadge level={confidence} />
      </div>

      <div className="text-sm text-muted-foreground mb-4">
        <span className="font-medium text-foreground">{filename}</span>
        {' · '}גיליון: <span className="font-medium text-foreground">{currentSheet?.sheetName}</span>
        {' · '}שורת כותרת: <span className="font-medium text-foreground">{headerRowIdx + 1}</span>
      </div>

      {/* Sheet selector */}
      {sheets.length > 1 && (
        <div className="mb-4">
          <label className="block text-xs font-medium text-muted-foreground mb-1">גיליון</label>
          <Select
            value={String(sheetIdx)}
            onValueChange={v => { setSheetIdx(Number(v)); setHeaderRowIdx(0); }}
          >
            <SelectTrigger className="w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sheets.map((s, i) => (
                <SelectItem key={s.sheetName} value={String(i)}>
                  {s.sheetName} ({s.matrix.length} שורות)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Header row selector */}
      <div className="mb-4">
        <label className="block text-xs font-medium text-muted-foreground mb-1">שורת כותרת</label>
        <Select
          value={String(headerRowIdx)}
          onValueChange={v => setHeaderRowIdx(Number(v))}
        >
          <SelectTrigger className="w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {matrix.slice(0, 25).map((row, i) => (
              <SelectItem key={i} value={String(i)}>
                שורה {i + 1}: {row.filter(c => String(c).trim()).slice(0, 4).join(' | ')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Column mapping */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        {/* Item number col */}
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            עמודת מספר פריט <span className="text-red-500">*</span>
          </label>
          <Select value={itemCol ?? NONE} onValueChange={setItemCol}>
            <SelectTrigger>
              <SelectValue placeholder="בחר עמודה" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— ללא —</SelectItem>
              {columnOptions.map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Response col */}
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            עמודת תשובה <span className="text-red-500">*</span>
          </label>
          <Select value={responseCol ?? NONE} onValueChange={setResponseCol}>
            <SelectTrigger>
              <SelectValue placeholder="בחר עמודה" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— ללא —</SelectItem>
              {columnOptions.map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Observation col */}
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">עמודת הערה (אופציונלי)</label>
          <Select value={obsCol ?? NONE} onValueChange={setObsCol}>
            <SelectTrigger>
              <SelectValue placeholder="בחר עמודה" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>— ללא —</SelectItem>
              {columnOptions.map(c => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Sequential mapping option */}
      {canUseSequential && (
        <div className={`rounded-lg border px-4 py-3 mb-4 text-sm ${sequentialExactly65 ? 'bg-amber-50 border-amber-200' : 'bg-muted border-border'}`}>
          <div className="flex items-start gap-2">
            <AlertTriangle className={`w-4 h-4 flex-shrink-0 mt-0.5 ${sequentialExactly65 ? 'text-amber-600' : 'text-muted-foreground'}`} />
            <div className="flex-1">
              {sequentialExactly65 ? (
                <>
                  <p className="font-medium text-amber-800">לא נמצאה עמודת מספר פריט. המערכת מציעה מיפוי לפי סדר השורות.</p>
                  <p className="text-amber-700 text-xs mt-1">נמצאו {totalDataRows} שורות — תואם לדיוק ל-65 פריטים.</p>
                  <label className="flex items-center gap-2 mt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useSequential}
                      onChange={e => setUseSequential(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-amber-800 font-medium">אשר מיפוי לפי סדר שורות (1–65)</span>
                  </label>
                </>
              ) : (
                <p className="text-muted-foreground">לא נמצאה עמודת מספר פריט ומספר השורות ({totalDataRows}) אינו בדיוק 65 — לא ניתן להשתמש במיפוי אוטומטי.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview table */}
      {previewRows.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-medium text-muted-foreground mb-2">תצוגה מקדימה (8 שורות ראשונות)</p>
          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="w-full text-xs rtl-table">
              <thead>
                <tr className="bg-muted/50 border-b border-border">
                  <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-16">פריט</th>
                  <th className="px-3 py-2 text-right font-semibold text-muted-foreground">תשובה</th>
                  {obsCol && obsCol !== NONE && (
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-32">הערה</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {previewRows.map((row, i) => (
                  <tr key={i} className="hover:bg-muted/20">
                    <td className="px-3 py-1.5 font-mono">{row.raw_item_number || '—'}</td>
                    <td className="px-3 py-1.5">
                      {row.response_text
                        ? <span className="text-foreground">{row.response_text}</span>
                        : <span className="text-amber-600 italic">ריק</span>}
                    </td>
                    {obsCol && obsCol !== NONE && (
                      <td className="px-3 py-1.5 text-muted-foreground">{row.observation_note || ''}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-3 justify-between items-center pt-2 border-t border-border">
        <Button variant="outline" onClick={onCancel}>חזרה לבחירת קובץ</Button>
        <Button
          onClick={handleConfirm}
          disabled={!canProceed}
          className="gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          אישור מיפוי והמשך לבדיקה
        </Button>
      </div>

      {!canProceed && !useSequential && (
        <p className="text-xs text-red-600 mt-2 text-left">
          יש לבחור לפחות עמודת מספר פריט ועמודת תשובה כדי להמשיך.
        </p>
      )}
    </div>
  );
}