import { useState, useEffect } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import {
  CheckCircle2, XCircle, AlertTriangle, Info, Loader2, ArrowLeft,
  Edit2, Check, X, Save, ArrowRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import WorkflowStepper from '@/components/WorkflowStepper';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';

const TOTAL_ITEMS = 65;

function ValidationIcon({ type }) {
  if (type === 'ok') return <CheckCircle2 className="w-4 h-4 text-green-600" />;
  if (type === 'blank') return <span className="text-xs text-amber-600 font-medium">ריק</span>;
  if (type === 'error') return <XCircle className="w-4 h-4 text-red-600" />;
  if (type === 'warning') return <AlertTriangle className="w-4 h-4 text-amber-500" />;
  return null;
}

export default function PreviewValidation() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state;

  const [assessment, setAssessment] = useState(null);
  const [testItems, setTestItems] = useState([]);
  const [rows, setRows] = useState([]);
  const [originalRows, setOriginalRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);

  useEffect(() => {
    const load = async () => {
      const [aList, items] = await Promise.all([
        base44.entities.Assessment.filter({ id }),
        base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 65)
      ]);
      if (aList.length > 0) setAssessment(aList[0]);
      const sortedItems = [...items].sort((a, b) =>
        (Number(a.display_order) || Number(a.item_number)) - (Number(b.display_order) || Number(b.item_number))
      );
      setTestItems(sortedItems);
    };
    load();
  }, [id]);

  useEffect(() => {
    if (!state?.parsedRows) return;
    const mapped = state.parsedRows.map(r => ({ ...r }));
    setRows(mapped);
    setOriginalRows(mapped.map(r => ({ ...r })));
  }, [state]);

  if (!state?.parsedRows) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <p className="text-muted-foreground">לא נמצאו נתונים לתצוגה מקדימה.</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate(`/assessments/${id}/upload`)}>
          חזור להעלאה
        </Button>
      </div>
    );
  }

  // Validate rows
  const getValidatedRows = () => {
    const seen = new Set();
    return rows.map((row, idx) => {
      const issues = [];
      const raw = row.raw_item_number;
      const numStr = String(raw || '').trim();
      const num = Number(numStr);

      let status = 'ok';

      if (!numStr || numStr === '') {
        issues.push({ type: 'error', msg: 'חסר מספר פריט' });
        status = 'error';
      } else if (!Number.isInteger(num)) {
        issues.push({ type: 'error', msg: 'מספר פריט אינו שלם' });
        status = 'error';
      } else if (num < 1 || num > TOTAL_ITEMS) {
        issues.push({ type: 'error', msg: `מספר פריט מחוץ לטווח (1-${TOTAL_ITEMS})` });
        status = 'error';
      } else if (seen.has(num)) {
        issues.push({ type: 'error', msg: 'כפילות — מספר פריט זה כבר הופיע' });
        status = 'error';
      } else {
        seen.add(num);
        if (!row.response_text || row.response_text.trim() === '') {
          status = 'blank';
        }
      }

      return { ...row, resolvedItemNumber: Number.isInteger(num) ? num : null, status, issues, idx };
    });
  };

  const validatedRows = getValidatedRows();

  // Summary
  const blockingErrors = validatedRows.filter(r => r.status === 'error');
  const blankRows = validatedRows.filter(r => r.status === 'blank');
  const okRows = validatedRows.filter(r => r.status === 'ok');

  // Find missing items
  const foundNumbers = new Set(validatedRows.filter(r => r.resolvedItemNumber).map(r => r.resolvedItemNumber));
  const missingItems = [];
  for (let i = 1; i <= TOTAL_ITEMS; i++) {
    if (!foundNumbers.has(i)) missingItems.push(i);
  }

  // Check for >65 rows
  const tooManyRows = rows.length > TOTAL_ITEMS;
  const hasBlockingErrors = blockingErrors.length > 0 || tooManyRows;

  // TestItems map
  const itemsMap = {};
  testItems.forEach(item => { itemsMap[item.item_number] = item; });
  const testItemsEmpty = testItems.length === 0;

  const startEdit = (idx, currentText) => {
    setEditingIdx(idx);
    setEditValue(currentText);
  };

  const commitEdit = (idx) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, response_text: editValue } : r));
    setEditingIdx(null);
    setDirty(true);
  };

  const persistResponses = async (finalStatus) => {
    const toSave = validatedRows.filter(r => r.resolvedItemNumber);

    for (const row of toSave) {
      const testItem = itemsMap[row.resolvedItemNumber];
      await base44.entities.Response.create({
        assessment_id: id,
        item_id: testItem?.id || null,
        item_number: row.resolvedItemNumber,
        response_text: row.response_text || '',
        is_blank: !row.response_text || row.response_text.trim() === '',
        response_time_seconds: row.response_time_seconds ? Number(row.response_time_seconds) : null,
        observation_note: row.observation_note || null,
        import_row_number: row.row_index || null,
      });
    }

    await base44.entities.Assessment.update(id, {
      status: finalStatus,
      source_type: state.sourceType,
      original_filename: state.filename,
    });
  };

  // "המשך לציינון" — save responses, mark ReadyForAnalysis, navigate to scoring
  const handleContinueToScoring = async () => {
    if (hasBlockingErrors) return;
    setSaving(true);
    try {
      await persistResponses('ReadyForAnalysis');
      setSaving(false);
      setDirty(false);
      navigate(`/assessments/${id}/scoring`);
    } catch (err) {
      setSaving(false);
    }
  };

  // "שמור כטיוטה" — save responses, keep editable, stay on page
  const handleSaveDraft = async () => {
    if (hasBlockingErrors) return;
    setSaving(true);
    try {
      await persistResponses('ResponsesComplete');
      setSaving(false);
      setDirty(false);
      setOriginalRows(rows.map(r => ({ ...r })));
      setDraftSaved(true);
      setTimeout(() => setDraftSaved(false), 4000);
    } catch (err) {
      setSaving(false);
    }
  };

  // Back navigation with unsaved-changes guard
  const handleBack = (target) => {
    if (dirty) {
      setPendingNavigation(target);
      setShowUnsavedDialog(true);
    } else {
      target();
    }
  };

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => handleBack(() => navigate(`/assessments/${id}/intake`))}
          className="text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">סקירת תשובות לפני ציינון</h1>
          {assessment && <p className="text-sm text-muted-foreground font-mono mt-0.5">קוד נבדק: {assessment.subject_code}</p>}
        </div>
      </div>

      <WorkflowStepper assessmentId={id} currentStep={1} completedSteps={[]} />

      {/* TestItems Warning */}
      {testItemsEmpty && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-amber-700">
            <strong>שים לב:</strong> טבלת הפריטים ריקה. לא ניתן לציג את תחיליות המשפטים. ניתן לשמור את התשובות, אך המיפוי לפריטים יתבצע בעתיד לאחר ייבוא הפריטים.
          </p>
        </div>
      )}

      {/* Auto-detected note */}
      {state.autoDetected && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-4 py-2.5 mb-4 text-sm text-green-700">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>העמודות זוהו אוטומטית.</span>
        </div>
      )}

      {/* Detected Columns */}
      {state.detectedColumns && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-4 text-sm text-blue-700">
          <p className="font-medium mb-1">עמודות שזוהו בקובץ "{state.filename}":</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {state.sheetName && <span>גיליון: <code className="font-mono">{state.sheetName}</code></span>}
            {state.headerRowNumber && <span>שורת כותרת: <code className="font-mono">{state.headerRowNumber}</code></span>}
            <span>מספר פריט: <code className="font-mono">{state.detectedColumns.item || '—'}</code></span>
            <span>תשובה: <code className="font-mono">{state.detectedColumns.response || '—'}</code></span>
            {state.detectedColumns.obs && <span>הערה: <code className="font-mono">{state.detectedColumns.obs}</code></span>}
            {state.sequential && <span className="text-amber-700 font-medium">מיפוי לפי סדר שורות</span>}
          </div>
          {state.ignoredColumns?.length > 0 && (
            <p className="mt-2 text-xs text-blue-600">עמודות שהתעלמנו מהן: {state.ignoredColumns.join(', ')}</p>
          )}
        </div>
      )}

      {/* Status Summary */}
      <div className="flex flex-wrap items-center gap-4 mb-4 text-sm">
        <span className="text-foreground">
          נקלטו <span className="font-bold">{rows.length}</span> תשובות מתוך 65
        </span>
        <span className="text-amber-600">
          נמצאו <span className="font-bold">{blankRows.length + missingItems.length}</span> תשובות ריקות או חסרות
        </span>
        {state.sourceType && (
          <span className="text-muted-foreground">
            מקור: {state.sourceType === 'Manual' ? 'הזנה ידנית' : state.sourceType}
          </span>
        )}
      </div>

      {/* Draft saved confirmation */}
      {draftSaved && (
        <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-md px-4 py-2.5 mb-4">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          הטיוטה נשמרה בהצלחה. ניתן להמשיך בעריכה או לעבור לציינון.
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {[
          { label: 'פריטים שזוהו', value: rows.length, color: 'text-foreground' },
          { label: 'תשובות מלאות', value: okRows.length, color: 'text-green-700' },
          { label: 'תשובות ריקות', value: blankRows.length, color: 'text-amber-600' },
          { label: 'פריטים חסרים', value: missingItems.length, color: missingItems.length > 0 ? 'text-amber-600' : 'text-muted-foreground' },
          { label: 'שגיאות חוסמות', value: blockingErrors.length + (tooManyRows ? 1 : 0), color: blockingErrors.length > 0 || tooManyRows ? 'text-red-600' : 'text-muted-foreground' },
          { label: 'פריטי מבחן', value: testItemsEmpty ? '—' : testItems.length, color: testItemsEmpty ? 'text-amber-600' : 'text-muted-foreground' },
        ].map(({ label, value, color }) => (
          <div key={label} className="bg-card border border-border rounded-lg p-3 text-center">
            <p className={`text-2xl font-bold ${color}`}>{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Blocking errors banner */}
      {(hasBlockingErrors) && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-300 rounded-lg px-4 py-3 mb-4">
          <XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-red-700">
            <p className="font-medium">יש {blockingErrors.length + (tooManyRows ? 1 : 0)} שגיאות חוסמות שיש לתקן לפני השמירה.</p>
            {tooManyRows && <p>· הקובץ מכיל {rows.length} שורות — מותר עד {TOTAL_ITEMS}.</p>}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-16">פריט</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-48">תחילית המשפט</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs">תשובה</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-24">סטטוס</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-12">עריכה</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {validatedRows.map((row) => {
                const testItem = row.resolvedItemNumber ? itemsMap[row.resolvedItemNumber] : null;
                const bgClass = row.status === 'error' ? 'bg-red-50/60' : row.status === 'blank' ? 'bg-amber-50/40' : '';
                return (
                  <tr key={row.idx} className={`${bgClass} hover:bg-muted/20 transition-colors`}>
                    <td className="px-3 py-2 font-mono text-sm font-medium">
                      {row.raw_item_number || <span className="text-red-500">—</span>}
                    </td>
                    <td className="px-3 py-2 text-sm text-muted-foreground">
                      {testItem ? testItem.sentence_stem : (testItemsEmpty ? <span className="text-xs text-amber-600">—</span> : <span className="text-xs text-muted-foreground/60">לא נמצא</span>)}
                    </td>
                    <td className="px-3 py-2">
                      {editingIdx === row.idx ? (
                        <div className="flex items-center gap-1">
                          <Input
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            className="h-7 text-sm py-0"
                            autoFocus
                          />
                          <button onClick={() => commitEdit(row.idx)} className="text-green-600 hover:text-green-700">
                            <Check className="w-4 h-4" />
                          </button>
                          <button onClick={() => setEditingIdx(null)} className="text-muted-foreground hover:text-foreground">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className={row.status === 'blank' ? 'text-amber-600 italic text-xs' : 'text-foreground text-sm'}>
                          {row.response_text && row.response_text.trim() ? row.response_text : 'ריק'}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {row.status === 'error' ? (
                        <div className="flex items-start gap-1.5">
                          <XCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                          <span className="text-xs text-red-600">{row.issues[0]?.msg}</span>
                        </div>
                      ) : row.status === 'blank' ? (
                        <span className="text-xs text-amber-600 font-medium">ריק</span>
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-green-600" />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editingIdx !== row.idx && (
                        <button
                          onClick={() => startEdit(row.idx, row.response_text || '')}
                          className="text-muted-foreground hover:text-primary transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Missing items */}
      {missingItems.length > 0 && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 text-sm text-amber-700">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">פריטים חסרים (לא חוסמים):</p>
            <p className="text-xs mt-1">{missingItems.join(', ')}</p>
          </div>
        </div>
      )}

      {/* Top action buttons (mirror of sticky bar) */}
      <div className="flex flex-wrap gap-3 justify-end items-center mb-4">
        <Button
          variant="outline"
          onClick={() => handleBack(() => navigate(`/assessments/${id}/upload`))}
          className="gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 rotate-180" />
          חזרה לעריכה
        </Button>
        <Button
          variant="outline"
          onClick={handleSaveDraft}
          disabled={hasBlockingErrors || saving}
          className="gap-1.5"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          שמור כטיוטה
        </Button>
        <Button
          onClick={handleContinueToScoring}
          disabled={hasBlockingErrors || saving}
          className="gap-2 min-w-40"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          המשך לציינון
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Unsaved changes dialog */}
      <AlertDialog open={showUnsavedDialog} onOpenChange={setShowUnsavedDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>שינויים שלא נשמרו</AlertDialogTitle>
            <AlertDialogDescription>
              יש שינויים שלא נשמרו. האם לצאת ללא שמירה?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogCancel onClick={() => setShowUnsavedDialog(false)}>
              המשך בעריכה
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              setShowUnsavedDialog(false);
              if (pendingNavigation) pendingNavigation();
            }}>
              צא ללא שמירה
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Sticky bottom action bar */}
      <div className="sticky bottom-0 z-10 -mx-4 px-4 py-3 bg-background/95 backdrop-blur border-t border-border mt-6">
        <div className="flex flex-wrap gap-3 justify-between items-center max-w-5xl mx-auto">
          <Button
            variant="ghost"
            onClick={() => handleBack(() => navigate(`/assessments/${id}/intake`))}
            className="gap-1.5 text-muted-foreground"
          >
            <ArrowLeft className="w-4 h-4 rotate-180" />
            חזרה לשלב הקודם
          </Button>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleSaveDraft}
              disabled={hasBlockingErrors || saving}
              className="gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              שמור כטיוטה
            </Button>
            <Button
              onClick={handleContinueToScoring}
              disabled={hasBlockingErrors || saving}
              className="gap-2 min-w-40"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              המשך לציינון
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}