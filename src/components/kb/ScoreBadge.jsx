const SCORE_CONFIG = {
  Plus:  { label: '+',  cls: 'bg-green-100 text-green-800 border-green-300' },
  Minus: { label: '−',  cls: 'bg-red-100 text-red-800 border-red-300' },
  R1:    { label: 'R1', cls: 'bg-orange-100 text-orange-800 border-orange-300' },
  R2:    { label: 'R2', cls: 'bg-orange-100 text-orange-800 border-orange-300' },
  R3:    { label: 'R3', cls: 'bg-orange-100 text-orange-800 border-orange-300' },
  US:    { label: 'US', cls: 'bg-gray-100 text-gray-700 border-gray-300' },
};

const FOCUS_CONFIG = {
  P: { label: 'P', cls: 'bg-violet-100 text-violet-800 border-violet-200' },
  O: { label: 'O', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  S: { label: 'S', cls: 'bg-pink-100 text-pink-800 border-pink-200' },
  NotApplicable: null,
};

export function ScoreBadge({ score }) {
  const cfg = SCORE_CONFIG[score];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded border font-bold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function FocusBadge({ focus }) {
  const cfg = FOCUS_CONFIG[focus];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded border font-bold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}