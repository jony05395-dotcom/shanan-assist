/**
 * Comparison Category Breakdown — per-category agreement stats.
 * Supports click-to-filter when onCategoryClick is provided.
 */
import { CATEGORY_LABELS } from '@/lib/categoryLabels';

export default function ComparisonCategoryBreakdown({ breakdown, onCategoryClick }) {
  if (!breakdown) return null;

  const categories = Object.entries(breakdown).map(([cat, data]) => ({
    cat: Number(cat),
    ...data,
  }));

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden mb-4">
      <div className="px-4 py-2.5 border-b border-border bg-muted/50">
        <h3 className="text-sm font-semibold text-foreground">פילוח לפי קטגוריה</h3>
        {onCategoryClick && (
          <p className="text-[10px] text-muted-foreground mt-0.5">לחץ על שורה לסינון הטבלה לפי קטגוריה</p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm rtl-table">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">קטגוריה</th>
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">פריטים</th>
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">התאמות ציון</th>
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">אי-התאמות</th>
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">התאמות פוקוס</th>
              <th className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">אי-התאמות פוקוס</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr
                key={c.cat}
                className={`border-b border-border ${onCategoryClick ? 'hover:bg-muted/20 cursor-pointer' : ''}`}
                onClick={() => onCategoryClick?.(c.cat)}
              >
                <td className="px-3 py-2 text-xs font-medium text-foreground">
                  {CATEGORY_LABELS[String(c.cat)] || `קטגוריה ${c.cat}`}
                </td>
                <td className="px-3 py-2 text-sm">{c.item_count}</td>
                <td className="px-3 py-2 text-sm text-green-600 font-medium">{c.score_matches}</td>
                <td className="px-3 py-2 text-sm text-red-600 font-medium">{c.score_mismatches}</td>
                <td className="px-3 py-2 text-sm text-green-600 font-medium">
                  {c.focus_matches !== null && c.focus_matches !== undefined ? c.focus_matches : '—'}
                </td>
                <td className="px-3 py-2 text-sm text-red-600 font-medium">
                  {c.focus_mismatches !== null && c.focus_mismatches !== undefined ? c.focus_mismatches : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}