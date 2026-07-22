/**
 * Display all responses grouped by category
 */
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CATEGORY_LABELS } from '@/lib/categoryLabels';

const CATEGORIES = [
  { num: '1', name: CATEGORY_LABELS['1'] },
  { num: '2', name: CATEGORY_LABELS['2'] },
  { num: '3', name: CATEGORY_LABELS['3'] },
  { num: '4', name: CATEGORY_LABELS['4'] },
  { num: '5', name: CATEGORY_LABELS['5'] },
  { num: '6', name: CATEGORY_LABELS['6'] },
];

export default function ResponsesSection({ items, responses, reviews, scorings }) {
  const [filterCat, setFilterCat] = useState('all');

  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });
  const reviewMap = {};
  reviews.forEach(r => { reviewMap[r.item_number] = r; });
  const scoringMap = {};
  scorings.forEach(s => { scoringMap[s.item_number] = s; });

  const filtered = items.filter(ti => filterCat === 'all' || String(ti.category_number) === filterCat);

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="bg-muted/30 px-4 py-3 border-b border-border flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">תשובות לפי קטגוריה</h2>
        <Select value={filterCat} onValueChange={setFilterCat}>
          <SelectTrigger className="h-8 text-xs w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הקטגוריות</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c.num} value={c.num}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-muted-foreground">
          אין פריטים בקטגוריה זו
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filtered.map(item => {
            const resp = responseMap[item.item_number];
            const review = reviewMap[item.item_number];
            const scoring = scoringMap[item.item_number];

            return (
              <div key={item.id} className="px-4 py-3 hover:bg-muted/10 transition-colors">
                <div className="flex items-start gap-3 text-xs">
                  {/* Item number */}
                  <span className="font-mono font-bold text-primary flex-shrink-0">#{item.item_number}</span>

                  {/* Sentence stem */}
                  <div className="flex-1 min-w-0">
                    <p className="text-muted-foreground leading-snug">{item.sentence_stem}</p>
                  </div>

                  {/* Response */}
                  <div className="flex-1 min-w-0">
                    <p className="text-foreground leading-snug">{resp?.response_text || '(ריק)'}</p>
                  </div>

                  {/* Score & flags */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {review && (
                      <span className="font-mono font-semibold text-primary">{review.final_score}</span>
                    )}
                    {review?.final_focus_code && review.final_focus_code !== 'NotApplicable' && (
                      <span className="text-muted-foreground">{review.final_focus_code}</span>
                    )}
                    {scoring?.pathology_flag && (
                      <AlertTriangle className="w-3.5 h-3.5 text-destructive flex-shrink-0" title="דגל פתולוגיה" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}