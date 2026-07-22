/**
 * Shared score/focus/confidence display badges for the scoring review screen.
 */
const SCORE_STYLES = {
  Plus:  'bg-green-100 text-green-800 border-green-200',
  Minus: 'bg-red-100 text-red-800 border-red-200',
  R1:    'bg-amber-100 text-amber-800 border-amber-200',
  R2:    'bg-amber-100 text-amber-800 border-amber-200',
  R3:    'bg-amber-100 text-amber-800 border-amber-200',
  US:    'bg-purple-100 text-purple-800 border-purple-200',
};
const SCORE_LABELS = { Plus: '+', Minus: '−', R1: 'R1', R2: 'R2', R3: 'R3', US: 'US' };

export function ScoreLabel({ score }) {
  if (!score) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-bold ${SCORE_STYLES[score] || 'bg-muted text-muted-foreground'}`}>
      {SCORE_LABELS[score] || score}
    </span>
  );
}

const FOCUS_STYLES = {
  P: 'bg-blue-100 text-blue-800 border-blue-200',
  O: 'bg-teal-100 text-teal-800 border-teal-200',
  S: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  NotApplicable: 'bg-muted/60 text-muted-foreground border-border',
};
// Display labels: prevents O from looking like zero
const FOCUS_LABELS = { P: 'P (אדם)', O: 'O (אובייקט)', S: 'S (עצמי)' };

export function FocusLabel({ focus }) {
  if (!focus || focus === 'NotApplicable') return null;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold ${FOCUS_STYLES[focus] || 'bg-muted'}`}>
      {FOCUS_LABELS[focus] || focus}
    </span>
  );
}

const CONF_STYLES = {
  High:   'text-green-700',
  Medium: 'text-amber-600',
  Low:    'text-red-600',
};
const CONF_LABELS = { High: 'גבוה', Medium: 'בינוני', Low: 'נמוך' };

export function ConfidenceLabel({ confidence }) {
  if (!confidence) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={`text-xs font-medium ${CONF_STYLES[confidence] || ''}`}>
      {CONF_LABELS[confidence] || confidence}
    </span>
  );
}

const STATUS_STYLES = {
  Pending:    'text-muted-foreground',
  Accepted:   'text-green-400',
  Overridden: 'text-amber-400',
};
const STATUS_LABELS = { Pending: 'ממתין', Accepted: 'אושר', Overridden: 'עודכן' };

export function ReviewStatusLabel({ status }) {
  if (!status) return null;
  return (
    <span className={`text-xs font-medium ${STATUS_STYLES[status] || 'text-muted-foreground'}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}