/**
 * Summary metrics display for pilot evaluation — full breakdown required by RC patch.
 */
import { AlertCircle, Snowflake } from 'lucide-react';

const SNAPSHOT_LABELS = {
  InitialBaseline: 'בסיס ראשוני',
  RefreshedComparison: 'השוואה מעודכנת',
};

export default function PilotSummaryMetrics({ pilotEval }) {
  const categoryComp = JSON.parse(pilotEval.category_comparison_json || '{}');
  const isFrozen = pilotEval.status === 'Frozen';
  const comparable = pilotEval.comparable_items || 0;
  const exact = pilotEval.exact_score_agreements || 0;
  const disagreements = comparable - exact - (pilotEval.focus_code_comparable_items > 0
    ? (comparable - exact > 0 ? 0 : 0) // partial handled separately
    : 0);

  // Derive partial_agreement count from item-level data is not available directly,
  // so we compute: disagreement = comparable - exact - partial. We store it indirectly.
  // Use overridden_items as proxy for "had disagreements on score" until per-item breakdown is added.
  const notComparableNoProposal = pilotEval.not_comparable_no_proposal_count ?? 0;
  const notComparableTechFailure = pilotEval.not_comparable_technical_failure_count ?? 0;
  const pending = pilotEval.pending_review_items ?? 0;

  // Re-derive partial and disagreement from score agreement + accepted/overridden
  // exact_score_agreements = items where AI == human (comparable)
  // From comparable items: exact + partial + disagreement = comparable
  // We approximate partial from focus_code disagreements in comparable items
  const exactCount = exact;
  const nonExactCount = comparable - exactCount; // partial + disagreement

  const primaryMetrics = [
    {
      label: 'סך הכל פריטים כמותיים',
      value: pilotEval.total_items ?? '—',
      note: null,
      color: 'default',
    },
    {
      label: 'הכרעות מקצועיות סופיות',
      value: pilotEval.finalized_by_professional_count ?? '—',
      note: 'כולל ידני וAI מאושר',
      color: 'default',
    },
    {
      label: 'פריטים בני השוואה',
      value: comparable,
      note: 'AI + הכרעה מקצועית',
      color: 'primary',
    },
    {
      label: 'הסכמה מלאה בציון',
      value: comparable > 0 ? `${exactCount} (${pilotEval.score_agreement_percentage}%)` : '—',
      note: `מתוך ${comparable} פריטים בני השוואה`,
      color: 'green',
    },
    {
      label: 'הסכמה חלקית (פוקוס בלבד)',
      value: pilotEval.focus_code_comparable_items > 0
        ? `${pilotEval.focus_code_agreements ?? 0} / ${pilotEval.focus_code_comparable_items}`
        : '—',
      note: `${pilotEval.focus_code_agreement_percentage ?? 0}%`,
      color: 'orange',
    },
    {
      label: 'חוסר הסכמה',
      value: comparable > 0 ? nonExactCount : '—',
      note: comparable > 0 ? `${Math.round((nonExactCount / comparable) * 100)}%` : null,
      color: nonExactCount > 0 ? 'red' : 'default',
    },
    {
      label: 'לא ניתן להשוואה — אין הצעת מערכת',
      value: notComparableNoProposal,
      note: 'ציינון ידני בלבד',
      color: 'gray',
    },
    {
      label: 'לא ניתן להשוואה — כשל טכני',
      value: notComparableTechFailure,
      note: 'AI נכשל',
      color: 'gray',
    },
    {
      label: 'ממתינים להכרעה מקצועית',
      value: pending,
      note: pending > 0 ? 'טרם בוקרו' : null,
      color: pending > 0 ? 'amber' : 'default',
    },
  ];

  const colorMap = {
    default: 'bg-card border-border',
    primary: 'bg-primary/5 border-primary/30',
    green: 'bg-green-50 border-green-200',
    orange: 'bg-orange-50 border-orange-200',
    red: 'bg-red-50 border-red-200',
    amber: 'bg-amber-50 border-amber-200',
    gray: 'bg-muted/30 border-border',
  };

  const textColorMap = {
    default: 'text-foreground',
    primary: 'text-primary',
    green: 'text-green-700',
    orange: 'text-orange-700',
    red: 'text-red-700',
    amber: 'text-amber-700',
    gray: 'text-muted-foreground',
  };

  return (
    <div className="space-y-5">
      {/* Frozen baseline notice */}
      {isFrozen && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-800 flex items-start gap-2">
          <Snowflake className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
          <div>
            <p className="font-semibold">
              גרסה זו היא בסיס ראשוני קפוא — {SNAPSHOT_LABELS[pilotEval.snapshot_type] || ''}
            </p>
            <p className="text-xs mt-0.5 text-blue-700">
              תמונת מצב זו נקבעה לפני שיפורי ביקורת מקצועית ולא ניתן לשנותה.
              {pilotEval.frozen_at && ` קפאה ב-${new Date(pilotEval.frozen_at).toLocaleString('he-IL')}.`}
            </p>
          </div>
        </div>
      )}

      {/* Research disclaimer */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-800 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
        <p>מדדי ההסכמה מתארים את ביצועי המערכת בפיילוט הנוכחי בלבד. אחוזי ההסכמה מחושבים מתוך פריטים בני-השוואה בלבד (AI + הכרעה מקצועית).</p>
      </div>

      {/* Primary metrics grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {primaryMetrics.map((m, i) => (
          <div key={i} className={`border rounded-lg px-3 py-2.5 ${colorMap[m.color]}`}>
            <p className="text-xs text-muted-foreground mb-1 leading-snug">{m.label}</p>
            <p className={`text-lg font-semibold ${textColorMap[m.color]}`}>{m.value}</p>
            {m.note && <p className="text-[10px] text-muted-foreground mt-0.5">{m.note}</p>}
          </div>
        ))}
      </div>

      {/* AI confidence errors */}
      <div className="bg-card border border-border rounded-lg p-4">
        <h3 className="text-sm font-semibold text-foreground mb-3">שגיאות AI לפי רמת ביטחון (מתוך פריטים בני השוואה)</h3>
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'ביטחון גבוה', value: pilotEval.ai_high_confidence_errors ?? 0 },
            { label: 'ביטחון בינוני', value: pilotEval.ai_medium_confidence_errors ?? 0 },
            { label: 'ביטחון נמוך', value: pilotEval.ai_low_confidence_errors ?? 0 },
          ].map((m, i) => (
            <div key={i} className={`rounded px-3 py-2 text-center ${m.value > 0 ? 'bg-red-50 border border-red-200' : 'bg-muted'}`}>
              <p className="text-xs text-muted-foreground mb-1">{m.label}</p>
              <p className="text-lg font-semibold text-foreground">{m.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Category comparison */}
      {Object.keys(categoryComp).length > 0 && (
        <div className="bg-card border border-border rounded-lg p-4">
          <h3 className="text-sm font-semibold text-foreground mb-3">השוואה לפי קטגוריה (פריטים בני השוואה)</h3>
          <div className="space-y-2">
            {Object.entries(categoryComp).map(([catNum, cat]) => (
              <div key={catNum} className="flex items-center justify-between px-3 py-2 border border-border rounded text-xs">
                <span className="font-medium text-foreground">קטגוריה {catNum}</span>
                <div className="flex items-center gap-4">
                  <span className="text-muted-foreground">
                    AI חיוביות: <span className="font-semibold text-foreground">{cat.ai_positive_count}</span>
                  </span>
                  <span className="text-muted-foreground">
                    סופיות: <span className="font-semibold text-foreground">{cat.human_final_positive_count}</span>
                  </span>
                  <span className={`font-semibold ${cat.absolute_difference === 0 ? 'text-green-600' : 'text-amber-600'}`}>
                    ±{cat.absolute_difference}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}