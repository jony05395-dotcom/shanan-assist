/**
 * Report version history panel — read-only browsing of prior drafts.
 * Allows the Professional to view older versions and optionally create a new
 * draft from one of them (without overwriting the source).
 */
import { useState } from 'react';
import { History, Eye, ChevronDown, ChevronUp, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { REPORT_SECTIONS } from '@/lib/reportWorkflow';

const STATUS_LABELS = {
  Draft:       'טיוטה',
  UnderReview: 'בבדיקה',
  Approved:    'מאושר',
  ReadyForReview: 'מוכן לבדיקה',
  Finalized:   'סופי',
  Superseded:  'הוחלף',
};

const MODE_LABELS = {
  Manual:   'ידני',
  AIEdited: 'AI + עריכה',
  Mixed:    'משולב',
};

export default function ReportVersionHistory({ versions, onCreateDraft, onClose }) {
  const [expandedId, setExpandedId] = useState(null);
  const [creatingFrom, setCreatingFrom] = useState(null);

  if (!versions || versions.length === 0) return null;

  const handleCreateDraft = async (version) => {
    setCreatingFrom(version.id);
    await onCreateDraft(version);
    setCreatingFrom(null);
  };

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 bg-muted/20 border-b border-border">
        <History className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-semibold text-foreground">היסטוריית גרסאות</span>
        <span className="text-xs text-muted-foreground">({versions.length} גרסאות)</span>
        {onClose && (
          <button onClick={onClose} className="mr-auto text-muted-foreground hover:text-foreground text-xs">
            סגור
          </button>
        )}
      </div>

      <div className="divide-y divide-border">
        {versions.map((v) => {
          const isExpanded = expandedId === v.id;
          const isReadOnly = ['Finalized', 'Approved', 'Superseded'].includes(v.status);
          const canCreateDraft = isReadOnly;

          return (
            <div key={v.id} className="bg-card">
              {/* Summary row */}
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="font-mono text-xs font-bold text-primary">גרסה {v.version_number}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    v.status === 'Finalized' || v.status === 'Approved'
                      ? 'bg-green-100 text-green-700'
                      : v.status === 'Superseded'
                      ? 'bg-muted text-muted-foreground'
                      : 'bg-amber-100 text-amber-700'
                  }`}>
                    {STATUS_LABELS[v.status] || v.status}
                  </span>
                  {v.generation_mode && (
                    <span className="text-xs text-muted-foreground">
                      {MODE_LABELS[v.generation_mode] || v.generation_mode}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground shrink-0">
                  {v.finalized_at
                    ? `אושר: ${new Date(v.finalized_at).toLocaleDateString('he-IL')}`
                    : v.updated_date
                    ? `עודכן: ${new Date(v.updated_date).toLocaleDateString('he-IL')}`
                    : v.created_date
                    ? new Date(v.created_date).toLocaleDateString('he-IL')
                    : ''}
                </div>
                <div className="flex items-center gap-1">
                  {canCreateDraft && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1"
                      onClick={() => handleCreateDraft(v)}
                      disabled={!!creatingFrom}
                    >
                      {creatingFrom === v.id
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : <FileText className="w-3 h-3" />}
                      טיוטה חדשה
                    </Button>
                  )}
                  <button
                    className="text-muted-foreground hover:text-foreground p-1"
                    onClick={() => setExpandedId(isExpanded ? null : v.id)}
                    title="צפייה בגרסה"
                  >
                    {isExpanded
                      ? <ChevronUp className="w-4 h-4" />
                      : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Read-only content view */}
              {isExpanded && (
                <div className="px-4 pb-4 space-y-3 bg-muted/10">
                  {isReadOnly && (
                    <p className="text-xs text-muted-foreground italic">
                      גרסה זו נעולה לקריאה בלבד.
                    </p>
                  )}
                  {REPORT_SECTIONS.map(s => (
                    v[s.key] ? (
                      <div key={s.key}>
                        <p className="text-xs font-semibold text-muted-foreground mb-1">{s.label}</p>
                        <div className="bg-card border border-border rounded p-3 text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                          {v[s.key]}
                        </div>
                      </div>
                    ) : null
                  ))}
                  {!REPORT_SECTIONS.some(s => v[s.key]) && (
                    <p className="text-xs text-muted-foreground">(גרסה ריקה)</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}