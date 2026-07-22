/**
 * PilotVersionSelector — shows all versioned snapshots and lets the user switch between them.
 * Frozen baselines are clearly marked and protected.
 */
import { Snowflake, Archive, RefreshCw } from 'lucide-react';

const SNAPSHOT_LABELS = {
  InitialBaseline: 'בסיס ראשוני',
  RefreshedComparison: 'השוואה מעודכנת',
};

const STATUS_COLORS = {
  Frozen: 'text-blue-700 bg-blue-50 border-blue-200',
  Active: 'text-green-700 bg-green-50 border-green-200',
  Superseded: 'text-muted-foreground bg-muted/50 border-border',
};

const STATUS_LABELS = {
  Frozen: 'קפוא',
  Active: 'פעיל',
  Superseded: 'מוחלף',
};

export default function PilotVersionSelector({ versions, selectedVersionId, onSelect }) {
  if (!versions || versions.length === 0) return null;

  return (
    <div className="border border-border rounded-lg overflow-hidden bg-card">
      <div className="px-4 py-2.5 bg-muted/30 border-b border-border flex items-center gap-2">
        <Archive className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">היסטוריית גרסאות פיילוט ({versions.length})</span>
      </div>
      <div className="divide-y divide-border">
        {versions.map((v) => {
          const isSelected = v.id === selectedVersionId;
          const isFrozen = v.status === 'Frozen';
          return (
            <button
              key={v.id}
              onClick={() => onSelect(v.id)}
              className={`w-full text-right px-4 py-3 flex items-center justify-between transition-colors text-xs ${
                isSelected ? 'bg-primary/5 border-r-2 border-primary' : 'hover:bg-muted/30'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isFrozen && <Snowflake className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />}
                {!isFrozen && v.status === 'Active' && <RefreshCw className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />}
                {!isFrozen && v.status === 'Superseded' && <Archive className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />}
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">
                    גרסה {v.pilot_version} — {SNAPSHOT_LABELS[v.snapshot_type] || v.snapshot_type || 'לא ידוע'}
                  </p>
                  <p className="text-muted-foreground text-[10px] mt-0.5">
                    {v.created_date ? new Date(v.created_date).toLocaleString('he-IL') : ''}
                    {isFrozen && v.frozen_at && ` | קפוא: ${new Date(v.frozen_at).toLocaleString('he-IL')}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0 mr-2">
                <span className="font-mono text-xs text-muted-foreground">
                  {v.comparable_items ?? '—'} ניתנים להשוואה
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${STATUS_COLORS[v.status] || 'bg-muted text-muted-foreground'}`}>
                  {STATUS_LABELS[v.status] || v.status}
                </span>
                {isFrozen && (
                  <span className="px-1.5 py-0.5 rounded border text-[10px] font-medium text-blue-700 bg-blue-50 border-blue-200">
                    🔒 בלתי-ניתן לשינוי
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}