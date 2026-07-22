import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Save, Loader2, ArrowLeft, Search, AlertTriangle, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/components/ui/select';
import PrivacyBanner from '@/components/PrivacyBanner';
import WorkflowStepper from '@/components/WorkflowStepper';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';

const TOTAL_ITEMS = 65;

export default function ManualEntry() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState(null);
  const [testItems, setTestItems] = useState([]);
  const [testItemsEmpty, setTestItemsEmpty] = useState(false);
  const [responses, setResponses] = useState({});
  const [observations, setObservations] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState(null); // null | 'success' | 'error'
  const [saveError, setSaveError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  // existingResponseMap: { item_number -> Response record } for upsert
  const [existingResponseMap, setExistingResponseMap] = useState({});
  const [dirty, setDirty] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);

  useEffect(() => {
    const load = async () => {
      const [aList, items, existing] = await Promise.all([
        base44.entities.Assessment.filter({ id }),
        base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'display_order', 65),
        base44.entities.Response.filter({ assessment_id: id }),
      ]);
      if (aList.length > 0) setAssessment(aList[0]);
      const sortedItems = [...items].sort((a, b) =>
        (Number(a.display_order) || Number(a.item_number)) - (Number(b.display_order) || Number(b.item_number))
      );
      setTestItems(sortedItems);
      setTestItemsEmpty(items.length === 0);

      // Build maps from existing saved responses
      const resMap = {};
      const obsMap = {};
      const existMap = {};
      existing.forEach(r => {
        const key = r.item_number;
        resMap[key] = r.response_text || '';
        obsMap[key] = r.observation_note || '';
        existMap[key] = r; // full record for upsert
      });
      setResponses(resMap);
      setObservations(obsMap);
      setExistingResponseMap(existMap);
    };
    load();
  }, [id]);

  const categories = useMemo(() => {
    const cats = new Set(testItems.map(i => i.category_name).filter(Boolean));
    return Array.from(cats).sort();
  }, [testItems]);

  const filteredItems = useMemo(() => {
    let items = [...testItems]; // already sorted numerically on load
    if (categoryFilter !== 'all') {
      items = items.filter(i => i.category_name === categoryFilter);
    }
    if (searchTerm) {
      const term = searchTerm.trim();
      const num = parseInt(term);
      if (!isNaN(num)) {
        items = items.filter(i => i.item_number === num);
      } else {
        items = items.filter(i =>
          i.sentence_stem?.includes(term) ||
          (responses[i.item_number] || '').includes(term)
        );
      }
    }
    return items;
  }, [testItems, categoryFilter, searchTerm, responses]);

  const filledCount = Object.values(responses).filter(v => v && v.trim()).length;
  const progress = Math.round((filledCount / TOTAL_ITEMS) * 100);

  const handleSave = async (mode = 'draft') => {
    // mode: 'draft' = save and stay, 'scoring' = save and navigate to scoring
    setSaving(true);
    setSaveStatus(null);
    setSaveError('');

    try {
      const itemMap = {};
      testItems.forEach(i => { itemMap[i.item_number] = i; });

      const allKeys = new Set([
        ...Object.keys(responses).map(Number),
        ...Object.keys(observations).map(Number),
      ]);

      const newExistMap = { ...existingResponseMap };

      for (const itemNum of allKeys) {
        const text = responses[itemNum] || '';
        const obs = observations[itemNum] || '';
        const hasData = text.trim() !== '' || obs.trim() !== '';
        if (!hasData) continue;

        const testItem = itemMap[itemNum];
        const existing = existingResponseMap[itemNum];

        const payload = {
          assessment_id: id,
          item_id: testItem?.id || null,
          item_number: itemNum,
          response_text: text,
          is_blank: text.trim() === '',
          observation_note: obs || null,
        };

        if (existing) {
          await base44.entities.Response.update(existing.id, {
            response_text: text !== '' ? text : (existing.response_text || ''),
            is_blank: (text !== '' ? text : (existing.response_text || '')).trim() === '',
            observation_note: obs !== '' ? obs : (existing.observation_note || null),
          });
          newExistMap[itemNum] = { ...existing, ...payload };
        } else {
          const created = await base44.entities.Response.create(payload);
          newExistMap[itemNum] = created;
        }
      }

      setExistingResponseMap(newExistMap);

      const newStatus = mode === 'scoring' ? 'ReadyForAnalysis' : 'Draft';
      await base44.entities.Assessment.update(id, {
        source_type: 'Manual',
        status: newStatus,
      });

      setSaving(false);
      setDirty(false);

      if (mode === 'scoring') {
        navigate(`/assessments/${id}/scoring`);
      } else {
        setSaveStatus('success');
        setTimeout(() => setSaveStatus(null), 4000);
      }
    } catch (err) {
      setSaving(false);
      setSaveStatus('error');
      setSaveError(err?.message || 'שגיאה לא ידועה');
    }
  };

  const handleBack = (target) => {
    if (dirty) {
      setPendingNavigation(() => target);
      setShowUnsavedDialog(true);
    } else {
      target();
    }
  };

  if (testItemsEmpty) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-2 mb-6">
          <button onClick={() => navigate(`/assessments/${id}/intake`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <h1 className="text-2xl font-heading font-bold text-foreground">הזנה ידנית</h1>
        </div>
        <WorkflowStepper assessmentId={id} currentStep={1} completedSteps={[]} />
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-5 py-5">
          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-800 mb-1">טבלת הפריטים ריקה</p>
            <p className="text-sm text-amber-700">
              יש לייבא את 65 פריטי המבחן לפני שניתן לבצע הזנה. פנה למנהל המערכת לייבוא הפריטים.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <button onClick={() => handleBack(() => navigate(`/assessments/${id}/intake`))} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <div>
            <h1 className="text-2xl font-heading font-bold text-foreground">הזנה ידנית</h1>
            {assessment && <p className="text-sm text-muted-foreground font-mono mt-0.5">קוד נבדק: {assessment.subject_code}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{filledCount}</span> / {TOTAL_ITEMS}
          </div>
          <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      <WorkflowStepper assessmentId={id} currentStep={1} completedSteps={[]} />

      <PrivacyBanner />

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="חפש לפי מספר פריט או טקסט..."
            className="pr-9 text-sm"
          />
        </div>
        {categories.length > 0 && (
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="כל הקטגוריות" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הקטגוריות</SelectItem>
              {categories.map(cat => (
                <SelectItem key={cat} value={cat}>{cat}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Items Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden mb-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-14">פריט</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-52">תחילית המשפט</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs">תשובה</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-44">הערת תצפית</th>
                <th className="px-3 py-2.5 text-right font-semibold text-muted-foreground text-xs w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredItems.map(item => {
                const resp = responses[item.item_number] || '';
                const obs = observations[item.item_number] || '';
                const isFilled = resp.trim().length > 0;
                return (
                  <tr key={item.id} className={`${isFilled ? '' : 'bg-muted/10'} hover:bg-muted/20 transition-colors`}>
                    <td className="px-3 py-2 font-mono text-sm font-medium text-muted-foreground">
                      {item.item_number}
                    </td>
                    <td className="px-3 py-2 text-sm text-foreground leading-snug">
                      {item.sentence_stem}
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        value={resp}
                        onChange={e => { setDirty(true); setResponses(prev => ({ ...prev, [item.item_number]: e.target.value })); }}
                        placeholder="תשובת הנבדק..."
                        className="h-7 text-sm py-0 min-w-48"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        value={obs}
                        onChange={e => { setDirty(true); setObservations(prev => ({ ...prev, [item.item_number]: e.target.value })); }}
                        placeholder="הערה..."
                        className="h-7 text-sm py-0"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {isFilled && <CheckCircle2 className="w-4 h-4 text-green-500" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Save feedback */}
      {saveStatus === 'success' && (
        <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-md px-4 py-2.5 mb-3">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          הטיוטה נשמרה בהצלחה
        </div>
      )}
      {saveStatus === 'error' && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-4 py-2.5 mb-3">
          <XCircle className="w-4 h-4 flex-shrink-0" />
          שגיאה בשמירה: {saveError}
        </div>
      )}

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
        <div className="flex flex-wrap gap-3 justify-between items-center max-w-4xl mx-auto">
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
              onClick={() => handleSave('draft')}
              disabled={saving}
              className="gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              שמור כטיוטה
            </Button>
            <Button
              onClick={() => handleSave('scoring')}
              disabled={saving}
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