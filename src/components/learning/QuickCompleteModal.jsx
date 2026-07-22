/**
 * Quick Complete Modal — focused completion of missing category 1–4 scores.
 * Allows rapid scoring of missing quantitative items without leaving the lock flow.
 */
import { useState, useMemo } from 'react';
import { X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SCORE_OPTIONS, FOCUS_CODE_OPTIONS } from '@/lib/learningProtocolScoring';

export default function QuickCompleteModal({
  open,
  onClose,
  missingItems,
  testItems,
  decisionsByItem,
  onComplete,
}) {
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Build list of missing items with their test item data
  const itemsToComplete = useMemo(() => {
    if (!open) return [];
    return missingItems
      .map((itemNum) => {
        const ti = testItems.find((t) => t.item_number === itemNum);
        if (!ti) return null;
        const cat = Number(ti.category_number);
        // Only cat 1–4 should be here
        if (cat < 1 || cat > 4) return null;
        return {
          item_number: itemNum,
          category_number: cat,
          sentence_stem: ti.sentence_stem || '',
          existing: drafts[itemNum] || {},
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.item_number - b.item_number);
  }, [open, missingItems, testItems, drafts]);

  if (!open) return null;

  const updateDraft = (itemNum, field, value) => {
    setDrafts((prev) => ({
      ...prev,
      [itemNum]: { ...prev[itemNum], [field]: value },
    }));
  };

  const isItemReady = (item) => {
    const d = drafts[item.item_number];
    if (!d || !d.learner_score) return false;
    // Focus code required for cat 1–2 with +/-
    if (item.category_number === 1 || item.category_number === 2) {
      const isRegular = d.learner_score === 'Plus' || d.learner_score === 'Minus';
      if (isRegular && !d.learner_focus_code) return false;
    }
    return true;
  };

  const completedCount = itemsToComplete.filter(isItemReady).length;
  const allReady = completedCount === itemsToComplete.length;

  const handleComplete = async () => {
    setSaving(true);
    setError(null);
    try {
      const results = [];
      for (const item of itemsToComplete) {
        if (!isItemReady(item)) continue;
        const d = drafts[item.item_number];
        results.push({
          item_number: item.item_number,
          category_number: item.category_number,
          learner_score: d.learner_score,
          learner_focus_code: d.learner_focus_code || null,
          learner_special_review_flag: d.learner_special_review_flag || false,
          learner_reasoning: d.learner_reasoning || '',
        });
      }
      await onComplete(results);
      setDrafts({});
      onClose();
    } catch (err) {
      setError(err.message || 'שגיאה בשמירת הציונים');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground">השלמת ציינון כמותי חסר</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {completedCount} / {itemsToComplete.length} פריטים מוכנים
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-800 mb-3">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {itemsToComplete.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">אין פריטים חסרים להשלמה.</p>
          ) : (
            <div className="space-y-3">
              {itemsToComplete.map((item) => {
                const d = drafts[item.item_number] || {};
                const cat = item.category_number;
                const needsFocus = (cat === 1 || cat === 2) && (d.learner_score === 'Plus' || d.learner_score === 'Minus');
                return (
                  <div key={item.item_number} className="border border-border rounded-lg p-3">
                    <div className="flex items-start gap-2 mb-2">
                      <span className="font-mono text-sm font-bold text-primary min-w-[3rem]">
                        פריט {item.item_number}
                      </span>
                      <span className="text-[10px] text-muted-foreground bg-muted/40 px-1.5 py-0.5 rounded">
                        קט׳ {cat}
                      </span>
                      {item.sentence_stem && (
                        <span className="text-xs text-muted-foreground line-clamp-1 flex-1">
                          {item.sentence_stem}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {SCORE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => updateDraft(item.item_number, 'learner_score', opt.value)}
                          className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                            d.learner_score === opt.value
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-card text-foreground border-border hover:bg-muted/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {needsFocus && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">קוד פוקוס:</span>
                        {FOCUS_CODE_OPTIONS.filter((o) => o.value !== 'NotApplicable').map((opt) => (
                          <button
                            key={opt.value}
                            onClick={() => updateDraft(item.item_number, 'learner_focus_code', opt.value)}
                            className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                              d.learner_focus_code === opt.value
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-card text-foreground border-border hover:bg-muted/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-border">
          <p className="text-xs text-muted-foreground">
            {allReady
              ? 'כל הפריטים מוכנים — ניתן לשמור ולנעול.'
              : `${itemsToComplete.length - completedCount} פריטים עדיין חסרים`}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
              ביטול
            </Button>
            <Button
              size="sm"
              onClick={handleComplete}
              disabled={saving || !allReady || itemsToComplete.length === 0}
              className="gap-1.5"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              שמור וסגור
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}