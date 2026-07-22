import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2, ChevronDown, ChevronUp, Stethoscope } from 'lucide-react';
import { Button } from '@/components/ui/button';

const SOURCE_LABELS = {
  AIApproved: 'AI אושר',
  ProfessionalOverride: 'עדכון מקצועי',
  HumanOnly: 'ציינון ידני',
  AIScoring: 'AI (לא אושר)',
  ScoringReview: 'בקרה',
};

const SOURCE_COLORS = {
  AIApproved: 'text-blue-400',
  ProfessionalOverride: 'text-amber-400',
  HumanOnly: 'text-purple-400',
  AIScoring: 'text-muted-foreground',
  ScoringReview: 'text-blue-400',
};

export default function QuantitativeScoreDisplay({ snapshot, loading, onRecalculate, isAdmin }) {
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const [showSourceData, setShowSourceData] = useState(false);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-primary ml-2" />
        <span className="text-sm text-muted-foreground">מחשב ציון כמותי...</span>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="border border-dashed border-border rounded-xl p-8 text-center" style={{ background: 'hsl(var(--surface-1))' }}>
        <p className="text-sm text-muted-foreground mb-3">טרם חושב ציון כמותי.</p>
        <Button size="sm" onClick={onRecalculate}>
          חשב ציון כמותי
        </Button>
      </div>
    );
  }

  // Handle error case (invariant failures, etc.)
  if (snapshot.error) {
    return (
      <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-4 text-sm">
        <p className="font-semibold text-red-400 mb-2 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4" />
          שגיאה בחישוב הכמותי
        </p>
        <ul className="list-disc pr-4 text-xs text-red-400/80 space-y-0.5">
          {Array.isArray(snapshot.details) && snapshot.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
        <Button size="sm" variant="outline" onClick={onRecalculate} className="mt-3">
          נסה שוב
        </Button>
      </div>
    );
  }

  const gaps = snapshot.gap_details ? JSON.parse(snapshot.gap_details) : [];
  const missing = snapshot.missing_item_numbers ? JSON.parse(snapshot.missing_item_numbers) : [];
  const unresolvedUS = snapshot.unresolved_us_item_numbers ? JSON.parse(snapshot.unresolved_us_item_numbers) : [];
  const sourceItems = snapshot.source_item_results ? JSON.parse(snapshot.source_item_results) : {};
  const normErrors = snapshot.normalization_errors ? JSON.parse(snapshot.normalization_errors) : [];
  const diagnostic = snapshot.diagnostic_data ? JSON.parse(snapshot.diagnostic_data) : null;

  const isProvisional = snapshot.calculation_status === 'Provisional';
  const isFinalized = snapshot.calculation_status === 'Finalized';

  // Build per-score item lists for breakdown transparency
  const r1Items = Object.entries(sourceItems).filter(([, v]) => v.score === 'R1').map(([k]) => k);
  const r2Items = Object.entries(sourceItems).filter(([, v]) => v.score === 'R2').map(([k]) => k);
  const r3Items = Object.entries(sourceItems).filter(([, v]) => v.score === 'R3').map(([k]) => k);
  const positiveByCategory = {};
  [1, 2, 3, 4].forEach(cat => {
    positiveByCategory[cat] = Object.entries(sourceItems)
      .filter(([, v]) => v.category === cat && v.score === 'Plus')
      .map(([k]) => k);
  });

  return (
    <div className="space-y-4">
      {/* Status banner */}
      <div className={`flex items-start gap-3 rounded-lg px-4 py-3 text-sm border ${
        isFinalized
          ? 'bg-green-500/5 border-green-500/20 text-green-400'
          : 'bg-amber-500/5 border-amber-500/20 text-amber-400'
      }`}>
        {isFinalized ? (
          <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
        ) : (
          <Clock className="w-4 h-4 mt-0.5 flex-shrink-0" />
        )}
        <div>
          {isFinalized && <p className="font-semibold">החישוב הושלם ואושר מקצועית</p>}
          {isProvisional && (
            <p className="font-semibold">חישוב זמני — הציון מחושב אך טרם הושלם האישור המקצועי של כל הפריטים.</p>
          )}
        </div>
      </div>

      {/* Missing items — prominent error display */}
      {missing.length > 0 && (
        <div className="bg-red-500/5 border border-red-500/20 rounded-lg px-4 py-3 text-xs text-red-400">
          <p className="font-semibold mb-1 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            לא ניתן להשלים את החישוב הכמותי. חסרות הכרעות מקצועיות סופיות בפריטים:
          </p>
          <p className="font-mono">{missing.join(', ')}</p>
        </div>
      )}

      {/* Score normalization errors */}
      {normErrors.length > 0 && (
        <div className="bg-red-500/5 border border-red-500/20 rounded-lg px-4 py-3 text-xs text-red-400">
          <p className="font-semibold mb-1">שגיאות נרמול ציון — יש לתקן לפני אישור הפרופיל:</p>
          {normErrors.map((e, i) => (
            <p key={i} className="font-mono">פריט {e.itemNum}: "{e.raw}" — {e.error}</p>
          ))}
        </div>
      )}

      {/* Category profile */}
      <div className="border border-border rounded-lg overflow-hidden">
        <div className="bg-muted/30 px-4 py-2.5 border-b border-border">
          <p className="text-sm font-semibold">פרופיל קטגוריות</p>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map(cat => (
            <div key={cat} className="border border-border rounded-lg p-3">
              <h4 className="font-semibold text-xs mb-2 text-foreground">
                קטגוריה {cat}: {getCategoryName(cat)}
              </h4>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">חיוביות:</span>
                  <span className="font-medium">{snapshot[`category_${cat}_positive`]}/10
                    {positiveByCategory[cat]?.length > 0 && (
                      <span className="font-mono text-muted-foreground text-[10px] mr-1">({positiveByCategory[cat].join(',')})</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">שליליות:</span>
                  <span className="font-medium">{snapshot[`category_${cat}_negative`]}/10</span>
                </div>
                {snapshot[`category_${cat}_r1`] > 0 && (
                  <div className="flex justify-between col-span-2">
                    <span className="text-muted-foreground">R1:</span>
                    <span className="font-medium">{snapshot[`category_${cat}_r1`]}</span>
                  </div>
                )}
                {snapshot[`category_${cat}_r2`] > 0 && (
                  <div className="flex justify-between col-span-2">
                    <span className="text-muted-foreground">R2:</span>
                    <span className="font-medium">{snapshot[`category_${cat}_r2`]}</span>
                  </div>
                )}
                {snapshot[`category_${cat}_r3`] > 0 && (
                  <div className="flex justify-between col-span-2">
                    <span className="text-muted-foreground">R3:</span>
                    <span className="font-medium">{snapshot[`category_${cat}_r3`]}</span>
                  </div>
                )}
                {snapshot[`category_${cat}_us`] > 0 && (
                  <div className="flex justify-between col-span-2">
                    <span className="text-muted-foreground">US:</span>
                    <span className="font-medium">{snapshot[`category_${cat}_us`]}</span>
                  </div>
                )}
                {(cat === 1 || cat === 2) && (
                  <>
                    {snapshot[`category_${cat}_p`] > 0 && (
                      <div className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">P:</span>
                        <span className="font-medium">{snapshot[`category_${cat}_p`]}</span>
                      </div>
                    )}
                    {snapshot[`category_${cat}_o`] > 0 && (
                      <div className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">O:</span>
                        <span className="font-medium">{snapshot[`category_${cat}_o`]}</span>
                      </div>
                    )}
                    {snapshot[`category_${cat}_s`] > 0 && (
                      <div className="flex justify-between text-[10px]">
                        <span className="text-muted-foreground">S:</span>
                        <span className="font-medium">{snapshot[`category_${cat}_s`]}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Score calculation breakdown */}
      <div className="border border-border rounded-lg overflow-hidden">
        <div className="bg-muted/30 px-4 py-2.5 border-b border-border">
          <p className="text-sm font-semibold">חישוב הציון הסופי</p>
        </div>
        <div className="p-4 space-y-2 text-sm font-mono bg-muted/10">
          <div className="flex justify-between">
            <span>סך הכל חיוביות:</span>
            <span className="font-semibold">{snapshot.total_positive}</span>
          </div>
          <div className="border-t border-border my-2" />
          <div className="flex justify-between text-base font-bold text-primary">
            <span>ציון בסיס:</span>
            <span>{snapshot.base_score}</span>
          </div>
          <div className="border-t border-border my-2" />
          <div className="flex justify-between">
            <span>
              הפחתה בגין R1 ({snapshot.total_r1}
              {r1Items.length > 0 && <span className="text-muted-foreground text-[10px]"> — פריטים {r1Items.join(',')}</span>}):
            </span>
            <span>−{snapshot.r1_deduction}</span>
          </div>
          <div className="flex justify-between">
            <span>
              הפחתה בגין R2 ({snapshot.total_r2}
              {r2Items.length > 0 && <span className="text-muted-foreground text-[10px]"> — פריטים {r2Items.join(',')}</span>}):
            </span>
            <span>−{snapshot.r2_deduction}</span>
          </div>
          {snapshot.gap_count > 0 && (
            <div className="flex justify-between">
              <span>הפחתה בגין פערים ({snapshot.gap_count}):</span>
              <span>−{snapshot.gap_deduction}</span>
            </div>
          )}
          {snapshot.pathology_deduction > 0 && (
            <div className="flex justify-between">
              <span>הפחתה בגין פתולוגיה:</span>
              <span>−{snapshot.pathology_deduction}</span>
            </div>
          )}
          {snapshot.total_deduction > 0 && (
            <>
              <div className="border-t border-border my-2" />
              <div className="flex justify-between text-muted-foreground">
                <span>סך הכל הפחתות:</span>
                <span>−{snapshot.total_deduction}</span>
              </div>
            </>
          )}
          <div className="border-t border-border my-2" />
          {snapshot.final_score !== null && snapshot.final_score !== undefined ? (
            <div className={`flex justify-between text-lg font-bold ${isFinalized ? 'text-green-400' : 'text-amber-400'}`}>
              <span>{isFinalized ? 'ציון סופי:' : 'ציון זמני:'}</span>
              <span>{snapshot.final_score}</span>
            </div>
          ) : (
            <div className="flex justify-between text-sm text-muted-foreground italic">
              <span>ציון סופי:</span>
              <span>לא זמין</span>
            </div>
          )}
          {/* Provisional reason — always show when provisional */}
          {isProvisional && diagnostic?.provisional_reason && (
            <div className="text-xs text-amber-400/80 mt-2 pt-2 border-t border-border">
              <span className="font-semibold">סיבת זמניות: </span>
              {diagnostic.provisional_reason}
            </div>
          )}
        </div>
      </div>

      {/* Gaps */}
      {gaps.length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="bg-muted/30 px-4 py-2.5 border-b border-border">
            <p className="text-sm font-semibold">פערים בין קטגוריות</p>
          </div>
          <div className="p-4 space-y-2 text-sm">
            {gaps.map((gap, idx) => (
              <div key={idx} className="flex justify-between items-center border-r-2 border-amber-400 pr-3 py-1">
                <span className="text-muted-foreground">
                  קטגוריה {gap.category_1} ({gap.positive_1}) ← → קטגוריה {gap.category_2} ({gap.positive_2})
                </span>
                <span className="font-mono font-bold text-amber-400">Δ {gap.difference}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pathology note */}
      {snapshot.pathology_deduction > 0 && (
        <div className="flex items-start gap-2 bg-red-500/5 border border-red-500/20 rounded px-3 py-2.5 text-xs text-red-400">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>זוהו פריטים עם דגל פתולוגיה. נדרשת בדיקה מקצועית.</span>
        </div>
      )}

      {/* R3 note */}
      {snapshot.total_r3 > 0 && (
        <div className="flex items-start gap-2 bg-blue-500/5 border border-blue-500/20 rounded px-3 py-2.5 text-xs text-blue-400">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>
            {snapshot.total_r3} פריט/ים סווגו כ-R3
            {r3Items.length > 0 && ` (פריטים ${r3Items.join(', ')})`}.
            ללא הפחתה נוסף מעבר לספירה בשליליות.
          </span>
        </div>
      )}

      {/* US note */}
      {unresolvedUS.length > 0 && (
        <div className="flex items-start gap-2 bg-amber-500/5 border border-amber-500/20 rounded px-3 py-2.5 text-xs text-amber-400">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>פריטים {unresolvedUS.join(', ')} סווגו US וטרם קיבלו הכרעה מקצועית סופית.</span>
        </div>
      )}

      {/* Admin: Diagnostic section — אבחון חישוב כמותי */}
      {isAdmin && diagnostic && (
        <div className="border border-border rounded-lg overflow-hidden">
          <button
            onClick={() => setShowDiagnostic(!showDiagnostic)}
            className="w-full flex items-center justify-between px-4 py-2.5 bg-muted/20 hover:bg-muted/40 transition-colors text-sm"
          >
            <span className="font-semibold text-muted-foreground flex items-center gap-1.5">
              <Stethoscope className="w-4 h-4" />
              אבחון חישוב כמותי
            </span>
            {showDiagnostic ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          {showDiagnostic && (
            <div className="p-4 space-y-3 text-xs font-mono">
              <DiagnosticRow label="סך פריטים כמותיים צפוי" value={diagnostic.quantitative_items_expected} />
              <DiagnosticRow label="פריטים כמותיים שנמצאו" value={diagnostic.quantitative_items_found} />
              <DiagnosticRow label="הכרעות סופיות שנמצאו" value={diagnostic.finalized_decisions_found} />
              <DiagnosticRow
                label="פריטים חסרי הכרעה"
                value={diagnostic.missing_items?.length > 0 ? diagnostic.missing_items.join(', ') : '—'}
                highlight={diagnostic.missing_items?.length > 0 ? 'amber' : null}
              />
              <DiagnosticRow
                label="ערכי ציון לא תקינים"
                value={diagnostic.invalid_score_items?.length > 0
                  ? diagnostic.invalid_score_items.map(e => `#${e.itemNum}: "${e.raw}"`).join(', ')
                  : '—'}
                highlight={diagnostic.invalid_score_items?.length > 0 ? 'red' : null}
              />
              <DiagnosticRow label="סך חיוביות" value={diagnostic.positive_count} />
              <DiagnosticRow label="ציון בסיס" value={diagnostic.base_score} />
              <div className="border-t border-border my-2" />
              <p className="font-semibold text-muted-foreground">הפחתות:</p>
              {diagnostic.deduction_list?.map((d, i) => (
                <div key={i} className="flex justify-between pr-4">
                  <span className="text-muted-foreground">{d.type} ({d.count})</span>
                  <span>−{d.deduction}</span>
                </div>
              ))}
              <div className="border-t border-border my-2" />
              <DiagnosticRow label="סך הפחתות" value={`−${diagnostic.total_deductions}`} />
              <DiagnosticRow label="ציון סופי" value={diagnostic.final_score} highlight="green" />
              <DiagnosticRow label="סטטוס חישוב" value={diagnostic.calculation_status} highlight={diagnostic.calculation_status === 'Finalized' ? 'green' : 'amber'} />
              {diagnostic.provisional_reason && (
                <div className="text-amber-400/80 pt-2 border-t border-border">
                  <span className="font-semibold">סיבה: </span>
                  {diagnostic.provisional_reason}
                </div>
              )}
              {/* Category mapping */}
              <div className="border-t border-border my-2" />
              <p className="font-semibold text-muted-foreground">מיפוי קטגוריות:</p>
              <div className="grid grid-cols-4 gap-1 text-[10px]">
                {diagnostic.category_mapping?.map(m => (
                  <div key={m.item_number} className="text-center bg-muted/20 rounded px-1 py-0.5">
                    <span className="text-primary font-bold">#{m.item_number}</span>
                    <span className="text-muted-foreground"> קט{m.category}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Admin: Source data section — מקור הנתונים לחישוב */}
      {isAdmin && Object.keys(sourceItems).length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden">
          <button
            onClick={() => setShowSourceData(!showSourceData)}
            className="w-full flex items-center justify-between px-4 py-2.5 bg-muted/20 hover:bg-muted/40 transition-colors text-sm"
          >
            <span className="font-semibold text-muted-foreground">מקור הנתונים לחישוב</span>
            {showSourceData ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          {showSourceData && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/20">
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">פריט</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">קטגוריה</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">ציון סופי</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">מקור</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">סופי</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">נכנס לחישוב</th>
                    <th className="px-3 py-2 text-right font-semibold text-muted-foreground">הערה</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(sourceItems)
                    .sort(([a], [b]) => Number(a) - Number(b))
                    .map(([itemNum, data]) => (
                      <tr key={itemNum} className={`border-b border-border ${!data.enteredCalculation ? 'bg-red-500/5' : ''}`}>
                        <td className="px-3 py-1.5 font-mono font-bold text-primary">#{itemNum}</td>
                        <td className="px-3 py-1.5 text-muted-foreground">{data.category}</td>
                        <td className="px-3 py-1.5 font-mono font-semibold">{data.score || '—'}</td>
                        <td className={`px-3 py-1.5 ${SOURCE_COLORS[data.source] || 'text-muted-foreground'}`}>
                          {SOURCE_LABELS[data.source] || data.source || '—'}
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          {data.isFinal
                            ? <span className="text-green-400">✓</span>
                            : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          {data.enteredCalculation
                            ? <span className="text-green-400">✓</span>
                            : <span className="text-destructive">✗</span>}
                        </td>
                        <td className="px-3 py-1.5 text-muted-foreground italic">
                          {data.exclusionReason || ''}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between">
        <Button size="sm" variant="outline" onClick={onRecalculate}>
          חשב מחדש
        </Button>
        <p className="text-xs text-muted-foreground">
          חושב: {new Date(snapshot.source_timestamp).toLocaleString('he-IL')}
        </p>
      </div>
    </div>
  );
}

function DiagnosticRow({ label, value, highlight }) {
  const colorClass = highlight === 'green' ? 'text-green-400 font-bold'
    : highlight === 'amber' ? 'text-amber-400 font-bold'
    : highlight === 'red' ? 'text-red-400 font-bold'
    : 'text-foreground';
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}:</span>
      <span className={colorClass}>{value}</span>
    </div>
  );
}

function getCategoryName(cat) {
  const names = {
    1: 'יחסים בינאישיים',
    2: 'תפיסת עצמי',
    3: 'התמודדות',
    4: 'מציאות ועתיד',
  };
  return names[cat] || '';
}