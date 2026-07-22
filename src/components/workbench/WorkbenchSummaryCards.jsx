/**
 * Scoring triage filter bar for the Professional Workbench.
 * Shows 5 grouped categories with dark-theme subtle styling.
 * NeedsReview + RequiresDecision are grouped as "דרוש עיון והכרעה".
 */
import { CheckCircle2, AlertTriangle, XCircle, Edit3, ClipboardList } from 'lucide-react';

const cardDefs = [
  { key: 'all',             label: 'כל הפריטים',        Icon: ClipboardList,  color: 'text-foreground',   bg: 'bg-card',         border: 'border-border' },
  { key: 'needs_attention', label: 'דרוש עיון והכרעה', Icon: AlertTriangle,  color: 'text-amber-400',    bg: 'bg-amber-500/5',  border: 'border-amber-500/20' },
  { key: 'failed',          label: 'כשל טכני',          Icon: XCircle,        color: 'text-red-400',      bg: 'bg-red-500/5',    border: 'border-red-500/20' },
  { key: 'approved',        label: 'אושרו',              Icon: CheckCircle2,  color: 'text-green-400',    bg: 'bg-green-500/5',  border: 'border-green-500/20' },
  { key: 'manual',          label: 'הושלמו ידנית',       Icon: Edit3,          color: 'text-purple-400',   bg: 'bg-purple-500/5', border: 'border-purple-500/20' },
];

export default function WorkbenchSummaryCards({ counts, totalItems, activeFilter, onFilter }) {
  const getCount = (key) => {
    if (key === 'all') return totalItems ?? 0;
    if (key === 'needs_attention') return (counts?.needsReview ?? 0) + (counts?.requiresDecision ?? 0);
    if (key === 'manual') return counts?.overridden ?? 0;
    return counts?.[key] ?? 0;
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cardDefs.map(({ key, label, Icon, color, bg, border }) => {
        const isActive = activeFilter === key;
        return (
          <button
            key={key}
            onClick={() => onFilter?.(key === activeFilter ? 'all' : key)}
            className={`${bg} ${border} ${isActive ? 'ring-1 ring-primary/50 ' : ''}border rounded-lg p-3 text-right hover:opacity-90 transition-opacity`}
          >
            <Icon className={`w-4 h-4 ${color} mb-1`} />
            <p className={`text-2xl font-bold ${color}`}>{getCount(key)}</p>
            <p className={`text-xs ${color} opacity-80 mt-0.5 leading-tight`}>{label}</p>
          </button>
        );
      })}
    </div>
  );
}