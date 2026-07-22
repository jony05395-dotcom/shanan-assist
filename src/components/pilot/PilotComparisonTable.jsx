/**
 * Pilot comparison table for single assessment
 * Reads normalized PilotItemComparison records and persists per-item edits.
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Pencil } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import PilotItemEditDialog from '@/components/pilot/PilotItemEditDialog';

const AGREEMENT_COLORS = {
  ExactAgreement: 'bg-green-50 border-green-200',
  PartialAgreement: 'bg-orange-50 border-orange-200',
  Disagreement: 'bg-red-50 border-red-200',
  TechnicalFailure: 'bg-gray-50 border-gray-200',
  PendingReview: 'bg-blue-50 border-blue-200',
  NotComparable: 'bg-gray-50 border-gray-200',
};

const AGREEMENT_LABELS = {
  ExactAgreement: 'הסכמה מלאה',
  PartialAgreement: 'הסכמה חלקית',
  Disagreement: 'חוסר הסכמה',
  TechnicalFailure: 'כשל טכני',
  PendingReview: 'ממתין לבקרה',
  NotComparable: 'לא ניתן להשוואה',
};

const AGREEMENT_BADGE = {
  ExactAgreement: 'bg-green-100 text-green-700',
  PartialAgreement: 'bg-orange-100 text-orange-700',
  Disagreement: 'bg-red-100 text-red-700',
  PendingReview: 'bg-blue-100 text-blue-700',
};

export default function PilotComparisonTable({ items, onRefresh, readOnly = false }) {
  const [filterAgreement, setFilterAgreement] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [editItem, setEditItem] = useState(null);

  const filtered = items.filter(ic =>
    filterAgreement === 'all' || ic.agreement_status === filterAgreement
  );

  return (
    <div className="space-y-3">
      {/* Filter */}
      <div className="flex items-center gap-2">
        <Select value={filterAgreement} onValueChange={setFilterAgreement}>
          <SelectTrigger className="h-8 text-xs w-40">
            <SelectValue placeholder="סנן לפי הסכמה" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">כל הפריטים</SelectItem>
            <SelectItem value="ExactAgreement">הסכמה מלאה</SelectItem>
            <SelectItem value="PartialAgreement">הסכמה חלקית</SelectItem>
            <SelectItem value="Disagreement">חוסר הסכמה</SelectItem>
            <SelectItem value="PendingReview">ממתין לבקרה</SelectItem>
            <SelectItem value="TechnicalFailure">כשל טכני</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{filtered.length} פריטים</span>
      </div>

      {/* Table */}
      <div className="border border-border rounded-lg overflow-hidden bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-xs rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-10">פריט</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground min-w-32">תחילית</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground min-w-32">תשובה</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-14">קט׳</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-12">AI</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-10">בטחון</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-10">סופי</th>
                <th className="px-3 py-2 text-right font-semibold text-muted-foreground w-16">הסכמה</th>
                <th className="px-3 py-2 w-16"></th>
              </tr>
            </thead>
            {filtered.map(item => (
              <tbody key={item.id || item.item_number}>
                {/* Main row */}
                <tr className={`border-b border-border ${AGREEMENT_COLORS[item.agreement_status] || ''}`}>
                  <td className="px-3 py-2 font-mono font-bold text-primary">#{item.item_number}</td>
                  <td className="px-3 py-2 text-right leading-snug">{item.sentence_stem || '—'}</td>
                  <td className="px-3 py-2 text-right leading-snug">{item.response_text || '—'}</td>
                  <td className="px-3 py-2 text-center">{item.category_number}</td>
                  <td className="px-3 py-2 text-center font-mono font-bold">
                    {item.ai_score || (item.agreement_status === 'TechnicalFailure' ? '✗' : '—')}
                  </td>
                  <td className="px-3 py-2 text-center text-muted-foreground text-[10px]">
                    {item.ai_confidence ? item.ai_confidence.charAt(0) : '—'}
                  </td>
                  <td className="px-3 py-2 text-center font-mono font-bold">
                    {item.human_final_score || '—'}
                  </td>
                  <td className="px-3 py-2 text-xs text-center">
                    <span className={`inline-block px-2 py-1 rounded ${AGREEMENT_BADGE[item.agreement_status] || 'bg-gray-100 text-gray-600'}`}>
                      {AGREEMENT_LABELS[item.agreement_status] || item.agreement_status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {!readOnly && (
                        <button onClick={() => setEditItem(item)} className="text-muted-foreground hover:text-foreground" title="עריכה">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button onClick={() => setExpanded(prev => ({ ...prev, [item.item_number]: !prev[item.item_number] }))} className="text-muted-foreground hover:text-foreground">
                        {expanded[item.item_number] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </td>
                </tr>

                {/* Expanded details */}
                {expanded[item.item_number] && (
                  <tr className="border-b border-border bg-muted/5">
                    <td colSpan={9} className="px-4 py-3">
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <p className="text-muted-foreground mb-1">הסבר AI:</p>
                            <p className="bg-card border border-border rounded px-2 py-1.5">{item.ai_explanation || '—'}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground mb-1">גרסת פרומפט:</p>
                            <p className="font-mono text-muted-foreground">{item.ai_prompt_version || '—'}</p>
                          </div>
                        </div>

                        {item.error_category && (
                          <div>
                            <p className="text-muted-foreground mb-1">קטגוריית שגיאה:</p>
                            <p className="font-medium">{item.error_category}</p>
                          </div>
                        )}

                        {item.evaluator_comment && (
                          <div>
                            <p className="text-muted-foreground mb-1">הערת מעריך:</p>
                            <p className="bg-card border border-border rounded px-2 py-1.5">{item.evaluator_comment}</p>
                          </div>
                        )}

                        {item.review_status === 'Overridden' && (
                          <div className="bg-blue-50 border border-blue-200 rounded px-2 py-1.5 text-blue-700 text-xs">
                            סוקר שינה את ניקוד ה-AI מ-{item.ai_score} ל-{item.human_final_score}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            ))}
          </table>
        </div>
      </div>

      {editItem && (
        <PilotItemEditDialog
          item={editItem}
          open={!!editItem}
          onOpenChange={(o) => { if (!o) setEditItem(null); }}
          onSave={onRefresh}
        />
      )}
    </div>
  );
}