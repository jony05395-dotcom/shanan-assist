/* Premium dark-mode status chips */

const STATUS_MAP = {
  Draft:             { label: 'טיוטה',        color: 'hsl(38 90% 58%)',  bg: 'hsl(38 90% 54% / 0.12)',  border: 'hsl(38 90% 54% / 0.3)'  },
  ResponsesComplete: { label: 'תשובות הוזנו', color: 'hsl(200 70% 62%)', bg: 'hsl(200 70% 52% / 0.12)', border: 'hsl(200 70% 52% / 0.3)' },
  ReadyForAnalysis:  { label: 'מוכן לניתוח',  color: 'hsl(150 60% 54%)', bg: 'hsl(150 60% 42% / 0.12)', border: 'hsl(150 60% 42% / 0.3)' },
};

const SOURCE_MAP = {
  Manual: { label: 'ידנית', color: 'hsl(215 14% 70%)', bg: 'hsl(215 14% 60% / 0.1)', border: 'hsl(215 14% 60% / 0.25)' },
  Excel:  { label: 'Excel', color: 'hsl(150 60% 54%)', bg: 'hsl(150 60% 42% / 0.1)', border: 'hsl(150 60% 42% / 0.25)' },
  CSV:    { label: 'CSV',   color: 'hsl(262 60% 68%)', bg: 'hsl(262 60% 62% / 0.1)', border: 'hsl(262 60% 62% / 0.25)' },
};

const BASE = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border';
const FALLBACK = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border text-muted-foreground bg-muted/20 border-border';

export function StatusBadge({ status }) {
  const s = STATUS_MAP[status];
  if (s) {
    return (
      <span
        className={BASE}
        style={{ color: s.color, background: s.bg, borderColor: s.border }}
      >
        {s.label}
      </span>
    );
  }
  return <span className={FALLBACK}>{status}</span>;
}

export function SourceBadge({ source }) {
  const s = SOURCE_MAP[source];
  if (s) {
    return (
      <span
        className={BASE}
        style={{ color: s.color, background: s.bg, borderColor: s.border }}
      >
        {s.label}
      </span>
    );
  }
  return <span className={FALLBACK}>{source}</span>;
}