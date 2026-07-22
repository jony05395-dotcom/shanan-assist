/**
 * Comparison Summary Cards — dashboard for the Human–AI comparison.
 */
import { CheckCircle2, XCircle, AlertCircle, AlertTriangle, Target, Percent, Flag } from 'lucide-react';

export default function ComparisonSummaryCards({ summary }) {
  if (!summary) return null;

  const cards = [
    { label: 'סך פריטים בני השוואה', value: summary.total, icon: Target, color: 'text-foreground' },
    { label: 'הסכמה מלאה', value: summary.fullAgreements ?? summary.scoreMatches, icon: CheckCircle2, color: 'text-green-600' },
    { label: 'אי-הסכמה בציון', value: summary.scoreMismatches, icon: XCircle, color: 'text-red-600' },
    { label: 'אי-הסכמה בפוקוס', value: summary.focusDisagreements ?? 0, icon: AlertTriangle, color: 'text-orange-600' },
    { label: 'התאמה חלקית', value: summary.partialMatches, icon: AlertCircle, color: 'text-amber-600' },
    { label: 'התאמות פוקוס (1–2)', value: summary.focusMatches, icon: CheckCircle2, color: 'text-green-600' },
    { label: 'אי-התאמות פוקוס', value: summary.focusMismatches, icon: XCircle, color: 'text-red-600' },
    { label: 'דורשי עיון', value: summary.needsReview, icon: Flag, color: 'text-purple-600' },
    { label: 'אחוז התאמה', value: `${summary.agreementPct}%`, icon: Percent, color: summary.agreementPct >= 70 ? 'text-green-600' : 'text-amber-600' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 mb-4">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div key={idx} className="bg-card border border-border rounded-lg px-3 py-2.5">
            <div className="flex items-center gap-1.5 mb-1">
              <Icon className="w-3.5 h-3.5 text-muted-foreground" />
              <p className="text-[10px] text-muted-foreground">{card.label}</p>
            </div>
            <p className={`text-lg font-bold ${card.color}`}>{card.value}</p>
          </div>
        );
      })}
    </div>
  );
}