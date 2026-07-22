/**
 * Approved-source / traceability panel (read-only).
 * Shows the approved quantitative profile + approved thematic findings +
 * protocol observations that the report draws from. Lets the professional
 * see exactly which approved material backs the report.
 */
import { useState } from 'react';
import { ChevronDown, ChevronUp, BarChart3, ListChecks, Eye } from 'lucide-react';

function ScoreBox({ label, value }) {
  return (
    <div className="bg-muted/30 rounded-md px-2.5 py-1.5 text-center">
      <p className="text-base font-bold text-foreground">{value ?? '—'}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}

export default function ApprovedSourcePanel({ quantSnapshot, approvedFindings = [], observations = [] }) {
  const [open, setOpen] = useState(true);

  return (
    <div className="bg-card border border-border rounded-lg">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 text-right"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Eye className="w-4 h-4 text-primary" />
          מקור מאושר (לקריאה בלבד)
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4">
          {/* Quantitative */}
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-2">
              <BarChart3 className="w-3.5 h-3.5" /> פרופיל כמותי
            </p>
            {quantSnapshot ? (
              <div className="grid grid-cols-3 gap-2">
                <ScoreBox label="ציון סופי" value={quantSnapshot.final_score} />
                <ScoreBox label="חיובי" value={quantSnapshot.total_positive} />
                <ScoreBox label="שלילי" value={quantSnapshot.total_negative} />
              </div>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                טרם חושב פרופיל כמותי מאושר.
              </p>
            )}
          </div>

          {/* Thematic findings */}
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-2">
              <ListChecks className="w-3.5 h-3.5" /> ממצאים תמטיים מאושרים ({approvedFindings.length})
            </p>
            {approvedFindings.length === 0 ? (
              <p className="text-xs text-muted-foreground">אין ממצאים תמטיים מאושרים עדיין.</p>
            ) : (
              <ul className="space-y-2">
                {approvedFindings.map(f => (
                  <li key={f.id} className="bg-muted/20 rounded-md px-3 py-2">
                    <p className="text-sm font-medium text-foreground">
                      {f.final_theme_text || f.theme_text || f.theme_name}
                    </p>
                    {(f.final_observation_text || f.observation_text) && (
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {f.final_observation_text || f.observation_text}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Protocol observations */}
          {observations.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground mb-2">
                תצפיות פרוטוקול ({observations.length})
              </p>
              <ul className="space-y-1.5">
                {observations.map(o => (
                  <li key={o.id} className="text-xs text-foreground bg-muted/20 rounded px-2.5 py-1.5">
                    {o.observation_text || o.interpretation || '—'}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}